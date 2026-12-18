const { StateGraph, Annotation, MessagesAnnotation, START, END } = require("@langchain/langgraph");
const { ToolNode } = require("@langchain/langgraph/prebuilt");
const { AIMessage, HumanMessage, SystemMessage, ToolMessage } = require("@langchain/core/messages");

const { TOOLS } = require("./tools");
const { checkInput } = require("./guard");
const { systemPrompt, FINALIZE_PROMPT } = require("./prompt");

/**
 * The shopping agent as an explicit LangGraph state machine:
 *
 *   START → guard ─┬─ blocked ──────────────────────────────→ END
 *                  └─ ok → agent ⇄ tools   (≤ MAX_TOOL_ROUNDS)
 *                           ├─ no tool calls ─────────────────→ END
 *                           └─ over the limit → finalize ─────→ END
 *
 * - guard: rules for prompt injection / off-topic, before any model call.
 * - agent: the chat model with every registry tool bound.
 * - tools: LangGraph's ToolNode; cancel_order can pause here with interrupt().
 * - finalize: answers from what was gathered, with no tools bound.
 */

const MAX_TOOL_ROUNDS = 5;
// guard + 5 × (agent + tools) + agent + finalize = 13 steps; a little headroom.
const RECURSION_LIMIT = 16;
// Older turns are trimmed before each model call to keep prompts small.
const HISTORY_MESSAGES = 24;

const replace = (_, next) => next;

const AgentState = Annotation.Root({
  ...MessagesAnnotation.spec,
  iterations: Annotation({ reducer: replace, default: () => 0 }),
  blocked: Annotation({ reducer: replace, default: () => null }),
});

/** The last N messages, starting at a human turn so tool replies are never orphaned. */
const recentHistory = (messages) => {
  if (messages.length <= HISTORY_MESSAGES) return messages;
  const tail = messages.slice(-HISTORY_MESSAGES);
  const start = tail.findIndex((message) => message._getType() === "human");
  return start > 0 ? tail.slice(start) : tail;
};

const lastHuman = (messages) => [...messages].reverse().find((message) => message._getType() === "human");

const promptFor = (config) => {
  const { auth, firstName } = config?.configurable || {};
  const today = new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" });
  return new SystemMessage(systemPrompt({ signedIn: Boolean(auth), firstName, today }));
};

/**
 * `agentModel` has the tools bound; `finalModel` answers without tools. Both
 * may be fallback chains (services/llm/model.js withFallbacks).
 */
const buildGraph = ({ agentModel, finalModel, checkpointer }) => {
  const withTools = agentModel;

  const guard = (state) => {
    const verdict = checkInput(lastHuman(state.messages)?.content);
    if (verdict.ok) return { blocked: null, iterations: 0 };
    return { blocked: verdict.reason, iterations: 0, messages: [new AIMessage(verdict.reply)] };
  };

  const agent = async (state, config) => {
    const response = await withTools.invoke([promptFor(config), ...recentHistory(state.messages)], config);
    return { messages: [response], iterations: state.iterations + 1 };
  };

  // Out of lookups: close the open tool calls, then answer without tools.
  const finalize = async (state, config) => {
    const last = state.messages[state.messages.length - 1];
    const skipped = (last.tool_calls || []).map(
      (call) => new ToolMessage({ tool_call_id: call.id, name: call.name, content: "Skipped: lookup limit reached." })
    );
    const response = await finalModel.invoke(
      [promptFor(config), ...recentHistory([...state.messages, ...skipped]), new HumanMessage(`(Note from the app, not the shopper) ${FINALIZE_PROMPT}`)],
      config
    );
    return { messages: [...skipped, response] };
  };

  const afterAgent = (state) => {
    const last = state.messages[state.messages.length - 1];
    if (!last.tool_calls?.length) return END;
    return state.iterations <= MAX_TOOL_ROUNDS ? "tools" : "finalize";
  };

  return new StateGraph(AgentState)
    .addNode("guard", guard)
    .addNode("agent", agent)
    .addNode("tools", new ToolNode(TOOLS))
    .addNode("finalize", finalize)
    .addEdge(START, "guard")
    .addConditionalEdges("guard", (state) => (state.blocked ? END : "agent"), [END, "agent"])
    .addConditionalEdges("agent", afterAgent, ["tools", "finalize", END])
    .addEdge("tools", "agent")
    .addEdge("finalize", END)
    .compile({ checkpointer });
};

module.exports = { buildGraph, MAX_TOOL_ROUNDS, RECURSION_LIMIT };
