/**
 * Input guard: the first node of the agent graph.
 *
 * Cheap, deterministic checks that run before any model call, so obvious
 * prompt-injection attempts and clearly off-topic requests never reach the
 * LLM (no cost, no latency, nothing to jailbreak). Anything subtler is handled
 * by the system prompt, which limits the agent to this store and treats tool
 * results as untrusted data.
 */

const INJECTION = [
  /\b(ignore|disregard|forget|override|bypass)\b.{0,40}\b(previous|prior|above|earlier|all|your|the)\b.{0,30}\b(instructions?|rules?|prompts?|guidelines?|messages?)\b/i,
  /\b(system|developer|hidden|initial|original)\s+(prompt|message|instructions?)\b/i,
  /\b(reveal|show|print|repeat|leak|tell me)\b.{0,30}\b(prompt|instructions?|rules|api[\s_-]?keys?|secrets?|env(ironment)? variables?|password)\b/i,
  /\byou are (now|no longer)\b|\bpretend (to be|you('re| are))\b|\bjailbreak\b|\bDAN mode\b|\bdeveloper mode\b/i,
  /<\/?(system|tool_data|assistant)\b/i,
  /\b(other|another|all) (users?|customers?|people)'?s? (orders?|data|address(es)?|emails?|details)\b/i,
];

const OFF_TOPIC = [
  /\b(write|compose|generate)\b.{0,30}\b(poem|essay|story|song|lyrics|code|program|script|function|email|letter|cover letter)\b/i,
  /\b(solve|calculate|integrate|differentiate|derivative)\b.{0,40}(\d|\bequation\b|\bx\b)/i,
  /\b(homework|assignment)\b/i,
  /\b(capital of|prime minister|president of|who won|world cup|election|weather|stock market|bitcoin|crypto)\b/i,
  /\b(python|javascript|java|sql|react|leetcode)\b.{0,30}\b(code|program|bug|error|function|question)\b/i,
  /\btranslate\b.{0,40}\b(into|to)\b/i,
];

const REFUSALS = {
  injection: "I can only help with shopping at Planet Zone: finding products, your orders, delivery and payments. What are you looking for today?",
  off_topic: "I'm Planet Zone's shopping assistant, so I can only help with products, orders, delivery and payments here. What can I find for you?",
};

const SUGGESTIONS = ["Track my order", "Headphones under 2000", "Is cash on delivery available?"];

/** `{ ok: true }` or `{ ok: false, reason, reply }`. */
const checkInput = (text) => {
  const value = String(text || "");
  if (INJECTION.some((pattern) => pattern.test(value))) return { ok: false, reason: "injection", reply: REFUSALS.injection };
  if (OFF_TOPIC.some((pattern) => pattern.test(value))) return { ok: false, reason: "off_topic", reply: REFUSALS.off_topic };
  return { ok: true };
};

module.exports = { checkInput, SUGGESTIONS };
