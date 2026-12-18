import axios from "./axios";
import { getToken } from "../utils/functions";

/**
 * The agentic shopping assistant (LangGraph on our API). The server decides
 * whether the AI agent or the rule-based assistant answers; every reply says
 * which (`engine`: "agent" | "rules"). Identity comes from the bearer token.
 */

const baseURL = import.meta.env.VITE_PUBLIC_URL || "";

/** Provider, model and whether the agent is switched on (no secrets). */
export const getAgentStatus = () => axios.get("/api/agent/status").then((response) => response.data);

/** One message, answered in full. `cart` is toOrderCart(bag): ids and quantities only. */
export const chatWithAgent = ({ message, threadId, cart }) =>
  axios.post("/api/agent/chat", { message, cart, ...(threadId ? { threadId } : {}) }, { timeout: 60000 }).then((response) => response.data);

/** Confirm (`approve: true`) or refuse a pending action such as cancelling an order. */
export const resumeAgent = ({ threadId, approve }) =>
  axios.post("/api/agent/resume", { threadId, approve }, { timeout: 60000 }).then((response) => response.data);

/**
 * Same as chatWithAgent, but the reply arrives as server-sent events:
 * `onToken(text)` while it is written, `onTool(name)` when a lookup starts.
 * Resolves with the final payload (the `data` /agent/chat would return).
 */
export const streamAgent = async ({ message, threadId, cart, onToken, onTool, signal }) => {
  const token = getToken();
  const response = await fetch(`${baseURL}/api/agent/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ message, cart, ...(threadId ? { threadId } : {}) }),
    signal,
  });
  if (!response.ok || !response.body) {
    let detail = "";
    try {
      detail = (await response.json())?.message || "";
    } catch {
      // not JSON
    }
    const error = new Error(detail || `The assistant is unavailable (${response.status})`);
    error.status = response.status;
    throw error;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result = null;

  const handle = (block) => {
    const event = block.match(/^event: (.+)$/m)?.[1];
    const raw = block.match(/^data: (.*)$/m)?.[1];
    if (!event || raw == null) return;
    const data = JSON.parse(raw);
    if (event === "token") onToken?.(data.text);
    else if (event === "tool") onTool?.(data.name);
    else if (event === "done") result = data;
    else if (event === "error") throw Object.assign(new Error(data.message), { status: 503 });
  };

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index;
    while ((index = buffer.indexOf("\n\n")) >= 0) {
      handle(buffer.slice(0, index));
      buffer = buffer.slice(index + 2);
    }
  }
  if (buffer.trim()) handle(buffer);
  if (!result) throw new Error("The reply was cut off");
  return result;
};
