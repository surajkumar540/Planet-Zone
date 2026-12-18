const { BaseCallbackHandler } = require("@langchain/core/callbacks/base");
const env = require("../../config/env");
const logger = require("../../core/logger");

/**
 * Chat model factory for the agent. One builder per provider; everything else
 * in the app asks `getChatModel()` and never imports a provider package.
 *
 * Both providers have a free tier: Groq (GPT-OSS 120B, very fast) and Google
 * Gemini (Flash). Keys are read from the validated env only.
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
  groq: () => {
    if (!env.GROQ_API_KEY) return null;
    const { ChatGroq } = require("@langchain/groq");
    const model = env.LLM_MODEL || DEFAULT_MODELS.groq;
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
  gemini: () => {
    if (!env.GOOGLE_API_KEY) return null;
    const { ChatGoogleGenerativeAI } = require("@langchain/google-genai");
    return new ChatGoogleGenerativeAI({
      apiKey: env.GOOGLE_API_KEY,
      model: env.LLM_MODEL || DEFAULT_MODELS.gemini,
      temperature: 0.2,
      maxRetries: 1,
    });
  },
};

let cached; // undefined = not built yet, null = unavailable

/** The configured chat model, or null when the agent is off or has no key. */
const getChatModel = () => {
  if (cached !== undefined) return cached;
  const build = BUILDERS[env.LLM_PROVIDER];
  cached = build ? build() : null;
  if (env.LLM_PROVIDER !== "off" && !cached) {
    logger.warn(`LLM_PROVIDER=${env.LLM_PROVIDER} but its API key is missing; the assistant will use rules`);
  }
  if (cached) logger.info(`Agent model: ${env.LLM_PROVIDER}/${modelName()}${tracingOn ? " (LangSmith tracing on)" : ""}`);
  return cached;
};

const modelName = () => env.LLM_MODEL || DEFAULT_MODELS[env.LLM_PROVIDER] || "";

const llmStatus = () => ({
  provider: env.LLM_PROVIDER,
  model: getChatModel() ? modelName() : null,
  ready: Boolean(getChatModel()),
  tracing: tracingOn,
});

/** Token counts from whichever field the provider filled. */
const usageOf = (output) => {
  const message = output?.generations?.[0]?.[0]?.message;
  const meta = message?.usage_metadata;
  if (meta) return { input: meta.input_tokens || 0, output: meta.output_tokens || 0 };
  const legacy = output?.llmOutput?.tokenUsage || output?.llmOutput?.usage;
  if (legacy) return { input: legacy.promptTokens || legacy.prompt_tokens || 0, output: legacy.completionTokens || legacy.completion_tokens || 0 };
  return { input: 0, output: 0 };
};

/**
 * Per-request callback: logs every model call (tokens + latency) through
 * Winston and keeps running totals the API and the eval script report.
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
    this.calls += 1;
    this.inputTokens += usage.input;
    this.outputTokens += usage.output;
    this.llmMs += ms;
    logger.info(`LLM call ${this.label}: ${ms} ms, ${usage.input} in / ${usage.output} out tokens`, {
      provider: env.LLM_PROVIDER,
      model: modelName(),
    });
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
    };
  }
}

module.exports = { getChatModel, llmStatus, UsageTracker, DEFAULT_MODELS };
