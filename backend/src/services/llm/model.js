const { BaseCallbackHandler } = require("@langchain/core/callbacks/base");
const env = require("../../config/env");
const logger = require("../../core/logger");

/**
 * Chat model factory for the agent. One builder per provider; everything else
 * in the app asks `getChatModel()` / `getFallbackModels()` and never imports a
 * provider package.
 *
 * Both providers have a free tier: Groq (GPT-OSS 120B, very fast) and Google
 * Gemini (Flash). Free tiers are small (Groq: 100 requests a day and 8,000
 * tokens a minute per model), so LLM_FALLBACK_MODELS can list more models to
 * try, in order, when the main one is rate-limited or down; each model has its
 * own quota. Only after all of them fail does the rule-based assistant answer.
 * Keys are read from the validated env only.
 */

const DEFAULT_MODELS = {
  // Llama 3.3 70B was retired on Groq; GPT-OSS 120B is its strongest tool-calling model.
  groq: "openai/gpt-oss-120b",
  gemini: "gemini-2.5-flash",
};

// LangSmith reads its settings straight from process.env. Only switch tracing
// on when a key is present, so a half-configured env never breaks requests.
const tracingOn = env.LANGSMITH_TRACING === "true" && Boolean(env.LANGSMITH_API_KEY);
process.env.LANGSMITH_TRACING = tracingOn ? "true" : "false";
process.env.LANGCHAIN_TRACING_V2 = process.env.LANGSMITH_TRACING;
if (tracingOn) process.env.LANGSMITH_PROJECT = env.LANGSMITH_PROJECT;

const BUILDERS = {
  groq: (model) => {
    if (!env.GROQ_API_KEY) return null;
    const { ChatGroq } = require("@langchain/groq");
    return new ChatGroq({
      apiKey: env.GROQ_API_KEY,
      model,
      temperature: 0.2,
      maxRetries: 1,
      timeout: env.LLM_TIMEOUT_MS,
      // GPT-OSS is a reasoning model. Picking a tool for a shopping question
      // needs little thought, and low effort cuts tokens and latency (free
      // tiers limit tokens per minute). Other models don't take this option.
      ...(model.startsWith("openai/gpt-oss") ? { reasoningEffort: "low" } : {}),
    });
  },
  gemini: (model) => {
    if (!env.GOOGLE_API_KEY) return null;
    const { ChatGoogleGenerativeAI } = require("@langchain/google-genai");
    return new ChatGoogleGenerativeAI({ apiKey: env.GOOGLE_API_KEY, model, temperature: 0.2, maxRetries: 1 });
  },
};

const build = (provider, model) => {
  const builder = BUILDERS[provider];
  return builder ? builder(model || DEFAULT_MODELS[provider]) : null;
};

const modelName = () => env.LLM_MODEL || DEFAULT_MODELS[env.LLM_PROVIDER] || "";

let primary; // undefined = not built yet, null = unavailable
let fallbacks;

/** The configured chat model, or null when the agent is off or has no key. */
const getChatModel = () => {
  if (primary !== undefined) return primary;
  primary = env.LLM_PROVIDER === "off" ? null : build(env.LLM_PROVIDER, env.LLM_MODEL);
  if (env.LLM_PROVIDER !== "off" && !primary) {
    logger.warn(`LLM_PROVIDER=${env.LLM_PROVIDER} but its API key is missing; the assistant will use rules`);
  }
  if (primary) {
    const backups = fallbackNames();
    logger.info(
      `Agent model: ${env.LLM_PROVIDER}/${modelName()}${backups.length ? `, then ${backups.join(", ")}` : ""}${tracingOn ? " (LangSmith tracing on)" : ""}`
    );
  }
  return primary;
};

/** "groq:openai/gpt-oss-20b,gemini:gemini-2.5-flash" → [{ provider, model }]. */
const parseFallbacks = () =>
  env.LLM_FALLBACK_MODELS.split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [provider, ...rest] = entry.split(":");
      return { provider: provider.trim(), model: rest.join(":").trim() };
    });

/** Backup models to try in order (entries without a key are skipped). */
const getFallbackModels = () => {
  if (fallbacks) return fallbacks;
  fallbacks = parseFallbacks()
    .map(({ provider, model }) => {
      const built = build(provider, model);
      if (!built) logger.warn(`LLM_FALLBACK_MODELS: skipping ${provider}:${model} (unknown provider or missing key)`);
      return built;
    })
    .filter(Boolean);
  return fallbacks;
};

const fallbackNames = () => parseFallbacks().map(({ provider, model }) => `${provider}/${model || DEFAULT_MODELS[provider]}`);

/**
 * The primary model with the backups chained behind it (LangChain
 * withFallbacks). `prepare` adapts every model the same way first, e.g.
 * binding the tools.
 */
const withFallbacks = (prepare = (model) => model) => {
  const main = prepare(getChatModel());
  const backups = getFallbackModels().map(prepare);
  return backups.length ? main.withFallbacks(backups) : main;
};

const llmStatus = () => ({
  provider: env.LLM_PROVIDER,
  model: getChatModel() ? modelName() : null,
  fallbacks: getChatModel() ? fallbackNames() : [],
  ready: Boolean(getChatModel()),
  tracing: tracingOn,
});

/** Token counts from whichever field the provider filled. */
const usageOf = (output) => {
  const message = output?.generations?.[0]?.[0]?.message;
  const meta = message?.usage_metadata;
  if (meta) return { input: meta.input_tokens || 0, output: meta.output_tokens || 0 };
  // Streamed Groq replies carry their counts in the response metadata instead.
  const streamed = message?.response_metadata?.usage || message?.response_metadata?.x_groq?.usage;
  if (streamed) return { input: streamed.input_tokens ?? streamed.prompt_tokens ?? 0, output: streamed.output_tokens ?? streamed.completion_tokens ?? 0 };
  const legacy = output?.llmOutput?.tokenUsage || output?.llmOutput?.usage;
  if (legacy) return { input: legacy.promptTokens || legacy.prompt_tokens || 0, output: legacy.completionTokens || legacy.completion_tokens || 0 };
  return { input: 0, output: 0 };
};

/** Which model actually answered (a fallback may have stepped in). */
const answeredBy = (output) => {
  const message = output?.generations?.[0]?.[0]?.message;
  return message?.response_metadata?.model_name || message?.response_metadata?.model || output?.llmOutput?.model_name || modelName();
};

/**
 * Per-request callback: logs every model call (tokens, latency, model)
 * through Winston and keeps running totals the API and the eval report.
 */
class UsageTracker extends BaseCallbackHandler {
  constructor(label = "agent") {
    super();
    this.name = "usage_tracker";
    this.label = label;
    this.starts = new Map();
    this.calls = 0;
    this.inputTokens = 0;
    this.outputTokens = 0;
    this.llmMs = 0;
    this.models = new Set();
  }

  handleChatModelStart(_llm, _messages, runId) {
    this.starts.set(runId, Date.now());
  }

  handleLLMStart(_llm, _prompts, runId) {
    this.starts.set(runId, Date.now());
  }

  handleLLMEnd(output, runId) {
    const ms = Date.now() - (this.starts.get(runId) || Date.now());
    this.starts.delete(runId);
    const usage = usageOf(output);
    const model = answeredBy(output);
    this.calls += 1;
    this.inputTokens += usage.input;
    this.outputTokens += usage.output;
    this.llmMs += ms;
    this.models.add(model);
    logger.info(`LLM call ${this.label}: ${model}, ${ms} ms, ${usage.input} in / ${usage.output} out tokens`);
  }

  handleLLMError(error, runId) {
    this.starts.delete(runId);
    logger.warn(`LLM call ${this.label} failed: ${error?.message || error}`);
  }

  summary() {
    return {
      calls: this.calls,
      inputTokens: this.inputTokens,
      outputTokens: this.outputTokens,
      totalTokens: this.inputTokens + this.outputTokens,
      llmMs: this.llmMs,
      models: [...this.models],
    };
  }
}

module.exports = { getChatModel, getFallbackModels, withFallbacks, llmStatus, UsageTracker, DEFAULT_MODELS };
