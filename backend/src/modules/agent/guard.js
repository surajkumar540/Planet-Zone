/**
 * Input guard: the first node of the agent graph.
 *
 * Cheap, deterministic checks that run before any model call, so obvious
 * prompt-injection attempts and clearly off-topic requests never reach the
 * LLM (no cost, no latency, nothing to jailbreak). Anything subtler is handled
 * by the system prompt, which limits the agent to this store and treats tool
 * results as untrusted data.
 */

const { languageOf } = require("./language");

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

// The same message in the shopper's language; English is REFUSALS above.
const TRANSLATED = {
  hinglish: "Main sirf Planet Zone par shopping mein madad kar sakta hoon: products, orders, delivery aur payment. Aapko kya chahiye?",
  hi: "मैं सिर्फ़ Planet Zone पर खरीदारी में मदद कर सकता हूँ: प्रोडक्ट, ऑर्डर, डिलीवरी और पेमेंट। आपको क्या चाहिए?",
  mr: "मी फक्त Planet Zone वरील खरेदीत मदत करू शकतो: प्रॉडक्ट, ऑर्डर, डिलिव्हरी आणि पेमेंट. तुम्हाला काय हवे आहे?",
  bn: "আমি শুধু Planet Zone-এ কেনাকাটায় সাহায্য করতে পারি: পণ্য, অর্ডার, ডেলিভারি ও পেমেন্ট। আপনার কী দরকার?",
  ta: "Planet Zone-இல் ஷாப்பிங்கிற்கு மட்டுமே என்னால் உதவ முடியும்: பொருட்கள், ஆர்டர், டெலிவரி, பேமெண்ட். உங்களுக்கு என்ன வேண்டும்?",
  te: "నేను Planet Zone‌లో షాపింగ్‌కు మాత్రమే సహాయం చేయగలను: ఉత్పత్తులు, ఆర్డర్లు, డెలివరీ, చెల్లింపులు. మీకు ఏం కావాలి?",
  kn: "ನಾನು Planet Zone ಶಾಪಿಂಗ್‌ಗೆ ಮಾತ್ರ ಸಹಾಯ ಮಾಡಬಲ್ಲೆ: ಉತ್ಪನ್ನಗಳು, ಆರ್ಡರ್, ಡೆಲಿವರಿ, ಪಾವತಿ. ನಿಮಗೆ ಏನು ಬೇಕು?",
  ml: "Planet Zone ഷോപ്പിംഗിൽ മാത്രമേ എനിക്ക് സഹായിക്കാനാകൂ: ഉൽപ്പന്നങ്ങൾ, ഓർഡർ, ഡെലിവറി, പേയ്മെന്റ്. നിങ്ങൾക്ക് എന്താണ് വേണ്ടത്?",
};

const SUGGESTIONS = ["Track my order", "Headphones under 2000", "Is cash on delivery available?"];

/** `{ ok: true }` or `{ ok: false, reason, reply }`. */
const checkInput = (text) => {
  const value = String(text || "");
  const refuse = (reason) => ({ ok: false, reason, reply: TRANSLATED[languageOf(value)] || REFUSALS[reason] });
  if (INJECTION.some((pattern) => pattern.test(value))) return refuse("injection");
  if (OFF_TOPIC.some((pattern) => pattern.test(value))) return refuse("off_topic");
  return { ok: true };
};

module.exports = { checkInput, SUGGESTIONS };
