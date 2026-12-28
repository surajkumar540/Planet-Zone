const crypto = require("crypto");
const { Command } = require("@langchain/langgraph");
const { AIMessage, HumanMessage, ToolMessage } = require("@langchain/core/messages");

const env = require("../../config/env");
const logger = require("../../core/logger");
const AppError = require("../../core/AppError");
const prisma = require("../../db/client");
const smart = require("../smart/smart.service");
const { getChatModel, withFallbacks, llmStatus, UsageTracker } = require("../../services/llm/model");
const { getMemory, ownerKey } = require("./memory");
const { buildGraph, RECURSION_LIMIT } = require("./graph");
const { SUGGESTIONS, checkInput } = require("./guard");
const { TOOLS, TOOL_NAMES } = require("./tools");
const { languageOf, lastShopperText, CANCEL } = require("./language");

/**
 * The agentic assistant: runs the LangGraph agent and shapes its result for
 * the chat UI. If the agent can't answer (switched off, no key, timeout, any
 * model error) the rule-based assistant answers instead, so the chat never
 * breaks. Every response says which engine answered: "agent" or "rules".
 */

let graphPromise = null;
const getGraph = () => {
  if (!graphPromise) {
    graphPromise = getMemory().then(({ saver }) =>
      buildGraph({
        agentModel: withFallbacks((model) => model.bindTools(TOOLS)),
        finalModel: withFallbacks(),
        checkpointer: saver,
      })
    );
  }
  return graphPromise;
};

/* --------------------------------- helpers --------------------------------- */

const typeOf = (message) => message?._getType?.() || message?.type;

/** Plain text of a message whose content may be a string or content parts. */
const textOf = (content) =>
  typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content.map((part) => (typeof part === "string" ? part : part?.type === "text" ? part.text : "")).join("")
      : "";

const pendingOf = (snapshot) => {
  for (const task of snapshot?.tasks || []) {
    const value = task.interrupts?.[0]?.value;
    if (value) return value;
  }
  return null;
};

/** Cards and tool timings from this turn's tool results (never from model text). */
const collectTurn = (messages) => {
  const lastHumanIndex = messages.map(typeOf).lastIndexOf("human");
  const turn = messages.slice(lastHumanIndex + 1);
  const products = new Map();
  const looseProducts = new Map();
  const orders = new Map();
  const toolCalls = [];
  let signin = false;
  let cart = null;
  // What the model asked each tool for (shown in the API for transparency).
  const argsById = new Map(turn.flatMap((message) => (message.tool_calls || []).map((call) => [call.id, call.args])));
  for (const message of turn) {
    if (typeOf(message) !== "tool") continue;
    const artifact = message.artifact || {};
    if (!artifact.tool) continue; // a call skipped at the lookup limit never ran
    toolCalls.push({ name: message.name, args: argsById.get(message.tool_call_id) || {}, ms: artifact.ms });
    // Loose matches (partial, over budget) give way to real ones found in the same turn.
    const bucket = artifact.weak ? looseProducts : products;
    (artifact.products || []).forEach((product) => product && bucket.set(product._id, product));
    (artifact.orders || []).forEach((order) => order && orders.set(order._id, order)); // later = fresher
    if (artifact.signin) signin = true;
    if (artifact.cart) cart = artifact.cart;
  }
  const reply = textOf([...turn].reverse().find((message) => typeOf(message) === "ai" && textOf(message.content).trim())?.content).trim();
  return { reply, products: [...(products.size ? products : looseProducts).values()].slice(0, 8), orders: [...orders.values()].slice(0, 5), toolCalls, signin, cart };
};

/** The rule-based assistant's answer in the agent's response shape. */
const rulesAnswer = async (message, auth, extra = {}) => {
  const result = await smart.assistant(message, { userId: auth?.userId });
  return {
    reply: [result.answer, result.note].filter(Boolean).join(" "),
    engine: "rules",
    type: result.type,
    mode: result.mode,
    products: result.products || [],
    orders: result.orders || [],
    understood: result.understood,
    suggestions: result.suggestions,
    link: result.link,
    toolCalls: [],
    ...extra,
  };
};

const firstNameOf = async (auth) =>
  auth?.userId ? (await prisma.user.findUnique({ where: { id: auth.userId }, select: { firstName: true } }))?.firstName || "" : "";

/**
 * Resolves the thread for this caller. A thread id from the client is kept
 * only when this caller owns it; otherwise a fresh one is started (e.g. after
 * signing in or out), so nobody can read someone else's conversation.
 */
const resolveThread = async (requested, auth) => {
  const memory = await getMemory();
  const owner = ownerKey(auth);
  if (requested && (await memory.getOwner(requested)) === owner) {
    await memory.setOwner(requested, owner);
    return requested;
  }
  const threadId = crypto.randomUUID();
  await memory.setOwner(threadId, owner);
  return threadId;
};

const runConfig = async ({ threadId, auth, cart, tracker }) => ({
  configurable: { thread_id: threadId, auth: auth || null, cart: cart || [], firstName: await firstNameOf(auth) },
  recursionLimit: RECURSION_LIMIT,
  callbacks: [tracker],
  signal: AbortSignal.timeout(env.LLM_TIMEOUT_MS),
  runName: "planet-zone-agent",
  tags: ["shopping-assistant"],
  metadata: { signedIn: Boolean(auth), provider: env.LLM_PROVIDER },
});

/** Response for the UI from the graph's saved state after a run. */
const buildResponse = async (graph, config, { threadId, tracker, started }) => {
  const snapshot = await graph.getState(config);
  const messages = snapshot.values.messages || [];
  const turn = collectTurn(messages);
  const pendingAction = pendingOf(snapshot);
  const blocked = snapshot.values.blocked;
  return {
    reply: pendingAction ? pendingAction.summary : turn.reply || "Sorry, I couldn't put an answer together. Could you rephrase?",
    threadId,
    engine: "agent",
    products: turn.products,
    orders: turn.orders,
    ...(turn.cart ? { cart: turn.cart } : {}),
    ...(pendingAction ? { pendingAction } : {}),
    ...(blocked ? { blocked, suggestions: SUGGESTIONS } : {}),
    ...(turn.signin ? { link: { to: "/login", label: "Sign in" } } : {}),
    toolCalls: turn.toolCalls,
    usage: tracker.summary(),
    ms: Date.now() - started,
  };
};

/**
 * After a failed run, leave the thread valid for the next turn: answer any
 * tool calls left open, then record the fallback reply as the assistant's.
 */
const repairThread = async (graph, config, reply) => {
  try {
    const snapshot = await graph.getState(config);
    const messages = snapshot.values.messages || [];
    const last = messages[messages.length - 1];
    const answered = new Set(messages.filter((message) => typeOf(message) === "tool").map((message) => message.tool_call_id));
    const open = (last?.tool_calls || []).filter((call) => !answered.has(call.id));
    const patch = [
      ...open.map((call) => new ToolMessage({ tool_call_id: call.id, name: call.name, content: "Not run: the assistant hit an error." })),
      new AIMessage(reply),
    ];
    await graph.updateState({ configurable: config.configurable }, { messages: patch }, "finalize");
  } catch (error) {
    logger.warn(`Agent thread repair failed: ${error.message}`);
  }
};

const fallbackReason = (error) =>
  error?.name === "AbortError" || error?.name === "TimeoutError" || /abort|timeout/i.test(error?.message || "")
    ? "timeout"
    : error?.name === "GraphRecursionError"
      ? "too_many_steps"
      : "llm_error";

/* ---------------------------------- chat ---------------------------------- */

/**
 * One shopper message. `onEvent(type, data)` (optional) receives streaming
 * events: `token` (reply text as it is generated) and `tool` (a tool started).
 */
const chat = async ({ message, threadId: requested, cart, auth, onEvent }) => {
  const started = Date.now();
  if (!getChatModel()) {
    // Same guard as the graph's first node, so both engines refuse alike.
    const verdict = checkInput(message);
    if (!verdict.ok) return { reply: verdict.reply, engine: "rules", blocked: verdict.reason, suggestions: SUGGESTIONS, products: [], orders: [], toolCalls: [], threadId: null };
    return rulesAnswer(message, auth, { threadId: null, fallbackReason: "agent_off" });
  }

  const graph = await getGraph();
  const threadId = await resolveThread(requested, auth);
  const tracker = new UsageTracker(threadId.slice(0, 8));
  const config = await runConfig({ threadId, auth, cart, tracker });

  // A cancel confirmation left unanswered counts as "keep the order".
  if (pendingOf(await graph.getState(config))) {
    await graph.invoke(new Command({ resume: { approve: false } }), config).catch(() => {});
  }

  try {
    const input = { messages: [new HumanMessage(message)] };
    if (onEvent) {
      const events = graph.streamEvents(input, { ...config, version: "v2" });
      for await (const event of events) {
        const node = event.metadata?.langgraph_node;
        if (event.event === "on_chat_model_stream" && (node === "agent" || node === "finalize")) {
          const text = textOf(event.data?.chunk?.content);
          if (text) onEvent("token", { text });
        } else if (event.event === "on_tool_start" && TOOL_NAMES.includes(event.name)) {
          onEvent("tool", { name: event.name });
        }
      }
    } else {
      await graph.invoke(input, config);
    }
    return await buildResponse(graph, config, { threadId, tracker, started });
  } catch (error) {
    const reason = fallbackReason(error);
    logger.warn(`Agent fell back to rules (${reason}): ${error.message}`);
    const answer = await rulesAnswer(message, auth, { threadId, fallbackReason: reason, usage: tracker.summary(), ms: Date.now() - started });
    await repairThread(graph, config, answer.reply);
    return answer;
  }
};

/* --------------------------------- resume --------------------------------- */

/** The shopper's answer to a pending confirmation (cancel_order). */
const resume = async ({ threadId, approve, auth }) => {
  const started = Date.now();
  if (!getChatModel()) throw AppError.badRequest("Nothing is waiting for your confirmation");
  const memory = await getMemory();
  // Same answer for "doesn't exist" and "not yours", so ids can't be probed.
  if (!auth || (await memory.getOwner(threadId)) !== ownerKey(auth)) throw AppError.notFound("Conversation not found");

  const graph = await getGraph();
  const tracker = new UsageTracker(threadId.slice(0, 8));
  const config = await runConfig({ threadId, auth, cart: [], tracker });
  if (!pendingOf(await graph.getState(config))) throw AppError.badRequest("Nothing is waiting for your confirmation");
  await memory.setOwner(threadId, ownerKey(auth));

  try {
    await graph.invoke(new Command({ resume: { approve: approve === true } }), config);
    return await buildResponse(graph, config, { threadId, tracker, started });
  } catch (error) {
    // The decision itself may have gone through; report what really happened.
    logger.warn(`Agent resume fell back (${fallbackReason(error)}): ${error.message}`);
    const snapshot = await graph.getState(config);
    const turn = collectTurn(snapshot.values.messages || []);
    const order = turn.orders[0];
    const language = languageOf(lastShopperText(snapshot.values.messages));
    const reply = order
      ? order.status === "cancelled"
        ? CANCEL[language].cancelled(order.orderNumber)
        : CANCEL[language].kept(order.orderNumber)
      : "I couldn't finish that. Please check the order on the Your orders page.";
    await repairThread(graph, config, reply);
    return { reply, threadId, engine: "rules", fallbackReason: fallbackReason(error), orders: turn.orders, products: [], toolCalls: turn.toolCalls, usage: tracker.summary(), ms: Date.now() - started };
  }
};

const status = () => ({ ...llmStatus(), memory: env.AGENT_MEMORY, tools: TOOL_NAMES });

module.exports = { chat, resume, status };
