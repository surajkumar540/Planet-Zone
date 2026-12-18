const path = require("path");
const dotenv = require("dotenv");
const { z } = require("zod");

// backend/.env is the home for settings; a .env at the repo root (the old
// location) still works as a fallback. Neither overrides real env vars.
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

/**
 * Every environment variable the application reads must be declared here.
 * The process refuses to boot with an invalid configuration rather than
 * failing later at an arbitrary request.
 */
const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().positive().default(4000),

  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  SECRET_KEY: z.string().min(1, "SECRET_KEY is required"),
  JWT_EXPIRES_IN: z.string().default("7d"),

  MAIL_HOST: z.string().default("smtp.gmail.com"),
  MAIL_PORT: z.coerce.number().int().positive().default(587),
  MAIL_USERNAME: z.string().optional(),
  MAIL_PASSWORD: z.string().optional(),
  MAIL_FROM: z.string().optional(),

  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_SECRET: z.string().optional(),

  // Comma separated list of allowed browser origins.
  CORS_ORIGINS: z.string().default("http://localhost:5173"),

  // Google sign-in (optional): the OAuth "Web application" client id from
  // Google Cloud Console. Leave empty to hide the Google button.
  GOOGLE_CLIENT_ID: z.string().trim().optional().default(""),

  // Local AI features (search by meaning, photo search). "off" skips loading
  // the models, e.g. on a very small server.
  AI_FEATURES: z.enum(["on", "off"]).default("on"),

  // Agentic shopping assistant (LangChain.js + LangGraph.js). "off" keeps the
  // rule-based assistant only. The agent falls back to the rules on a missing
  // key, a timeout or any model error.
  LLM_PROVIDER: z.enum(["groq", "gemini", "off"]).default("off"),
  GROQ_API_KEY: z.string().trim().optional().default(""),
  GOOGLE_API_KEY: z.string().trim().optional().default(""),
  // Empty picks the provider default (see services/llm/model.js).
  LLM_MODEL: z.string().trim().optional().default(""),
  // Backup models tried in order when the main one is rate-limited or down,
  // as "provider:model" pairs, e.g. "groq:openai/gpt-oss-20b,gemini:gemini-2.5-flash".
  // Each model has its own free-tier quota. Empty = no backups.
  LLM_FALLBACK_MODELS: z.string().trim().optional().default(""),
  // Budget for one whole agent turn (all model and tool calls).
  LLM_TIMEOUT_MS: z.coerce.number().int().min(2000).max(120000).default(20000),
  // Conversation memory: "postgres" keeps threads in DATABASE_URL (schema
  // agent_memory, outside Prisma's tables); "memory" keeps them in this process.
  AGENT_MEMORY: z.enum(["postgres", "memory"]).default("memory"),

  // LangSmith tracing (optional). Traces are sent only when this is "true"
  // and an API key is set.
  LANGSMITH_TRACING: z.enum(["true", "false"]).default("false"),
  LANGSMITH_API_KEY: z.string().trim().optional().default(""),
  LANGSMITH_PROJECT: z.string().trim().default("planet-zone"),
  LANGSMITH_ENDPOINT: z.string().url().optional(),

  // Public address of this API, for links to T-shirt design previews. Render
  // sets RENDER_EXTERNAL_URL itself; otherwise http://localhost:PORT is used.
  PUBLIC_API_URL: z.string().url().optional(),
  RENDER_EXTERNAL_URL: z.string().url().optional(),

  // Public address of the storefront, used for links in emails.
  APP_URL: z.string().url().default("http://localhost:5173"),

  LOG_LEVEL: z.enum(["error", "warn", "info", "http", "debug"]).default("info"),
});

const parsed = envSchema
  .superRefine((value, ctx) => {
    // A short signing key is tolerable while developing but never in production.
    if (value.NODE_ENV === "production" && value.SECRET_KEY.length < 32) {
      ctx.addIssue({
        code: "custom",
        path: ["SECRET_KEY"],
        message: "must be at least 32 characters in production",
      });
    }
  })
  .safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
    .join("\n");
  // Logger depends on env, so this one case writes directly to stderr.
  process.stderr.write(`Invalid environment configuration:\n${details}\n`);
  process.exit(1);
}

const env = {
  ...parsed.data,
  corsOrigins: parsed.data.CORS_ORIGINS.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  isProduction: parsed.data.NODE_ENV === "production",
  isTest: parsed.data.NODE_ENV === "test",
};

module.exports = env;
