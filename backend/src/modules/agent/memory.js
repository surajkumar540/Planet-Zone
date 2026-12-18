const { MemorySaver } = require("@langchain/langgraph");
const env = require("../../config/env");
const logger = require("../../core/logger");

/**
 * Conversation memory for the agent, plus who owns each thread.
 *
 * - AGENT_MEMORY=memory: LangGraph's MemorySaver, in this process only (lost
 *   on restart; capped so it can't grow without bound).
 * - AGENT_MEMORY=postgres: PostgresSaver on DATABASE_URL in its own schema
 *   `agent_memory`. It creates its own tables there; Prisma's tables in
 *   `public` are never touched, and Prisma never sees these.
 *
 * Ownership: thread ids are random UUIDs made by the server. A thread started
 * by a signed-in shopper belongs to `user:<id>`, and only that user can read
 * or resume it. A guest thread belongs to `guest` and holds no private data
 * (account tools refuse guests), so possessing its id is enough.
 */

const SCHEMA = "agent_memory";
const MEMORY_CAP = 2000;
const IDLE_DAYS = 30;

let state = null; // { saver, getOwner, setOwner, close }

const memoryBackend = () => {
  const saver = new MemorySaver();
  const owners = new Map(); // insertion order = age, for eviction
  return {
    saver,
    getOwner: async (threadId) => owners.get(threadId) || null,
    setOwner: async (threadId, owner) => {
      owners.delete(threadId);
      owners.set(threadId, owner);
      while (owners.size > MEMORY_CAP) {
        const [oldest] = owners.keys();
        owners.delete(oldest);
        await saver.deleteThread(oldest);
      }
    },
    close: async () => {},
  };
};

const postgresBackend = async () => {
  const { Pool } = require("pg");
  const { PostgresSaver } = require("@langchain/langgraph-checkpoint-postgres");
  // sslmode in the URL is replaced by an explicit, fully verified TLS setting
  // (what pg does today anyway, minus its deprecation warning).
  const url = new URL(env.DATABASE_URL);
  const wantsTls = ["require", "prefer", "verify-ca", "verify-full"].includes(url.searchParams.get("sslmode"));
  url.searchParams.delete("sslmode");
  const pool = new Pool({
    connectionString: url.toString(),
    ssl: wantsTls ? { rejectUnauthorized: true } : undefined,
    max: 4,
    idleTimeoutMillis: 30000,
  });
  pool.on("error", (error) => logger.warn(`Agent memory pool error: ${error.message}`));

  const saver = new PostgresSaver(pool, undefined, { schema: SCHEMA });
  await saver.setup(); // creates the schema and checkpoint tables if needed
  await pool.query(`CREATE TABLE IF NOT EXISTS ${SCHEMA}.agent_threads (
    thread_id uuid PRIMARY KEY,
    owner text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`);

  // Forget conversations nobody has touched for a month.
  const stale = await pool.query(
    `DELETE FROM ${SCHEMA}.agent_threads WHERE updated_at < now() - make_interval(days => $1) RETURNING thread_id`,
    [IDLE_DAYS]
  );
  for (const row of stale.rows) await saver.deleteThread(row.thread_id);
  if (stale.rowCount) logger.info(`Agent memory: removed ${stale.rowCount} idle conversations`);

  return {
    saver,
    getOwner: async (threadId) =>
      (await pool.query(`SELECT owner FROM ${SCHEMA}.agent_threads WHERE thread_id = $1::uuid`, [threadId])).rows[0]?.owner || null,
    setOwner: async (threadId, owner) => {
      await pool.query(
        `INSERT INTO ${SCHEMA}.agent_threads (thread_id, owner) VALUES ($1::uuid, $2)
         ON CONFLICT (thread_id) DO UPDATE SET updated_at = now()`,
        [threadId, owner]
      );
    },
    close: () => pool.end(),
  };
};

let starting = null;

/** The memory backend, created on first use (Postgres setup runs once). */
const getMemory = () => {
  if (state) return Promise.resolve(state);
  if (!starting) {
    starting = (env.AGENT_MEMORY === "postgres" ? postgresBackend() : Promise.resolve(memoryBackend()))
      .then((backend) => {
        state = backend;
        logger.info(`Agent memory: ${env.AGENT_MEMORY}`);
        return state;
      })
      .catch((error) => {
        // Postgres unavailable: keep chatting with in-process memory.
        logger.error(`Agent memory (postgres) failed to start, using in-memory: ${error.message}`);
        state = memoryBackend();
        return state;
      });
  }
  return starting;
};

const ownerKey = (auth) => (auth?.userId ? `user:${auth.userId}` : "guest");

const closeMemory = async () => {
  if (state) await state.close();
};

module.exports = { getMemory, ownerKey, closeMemory };
