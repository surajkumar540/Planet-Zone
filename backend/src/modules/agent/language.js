/**
 * The shopper's language, for text the server writes itself (refusals, the
 * cancel confirmation) and to tell the model which language to answer in.
 * Guessed from the script, or for Hinglish from common Hindi words.
 */

const SCRIPTS = [
  ["bn", /[\u0980-\u09FF]/],
  ["ta", /[\u0B80-\u0BFF]/],
  ["te", /[\u0C00-\u0C7F]/],
  ["kn", /[\u0C80-\u0CFF]/],
  ["ml", /[\u0D00-\u0D7F]/],
];
const MARATHI = /(आहे|मला|दाखवा|काय|करा|माझ)/;
// Hindi words in English letters that aren't also English words.
const HINGLISH =
  /\b(hai|hain|kya|kaise|kyun|mujhe|mera|meri|mere|apna|apne|apni|aap|tum|karo|kro|kardo|krdo|kijiye|kar (do|de|dijiye)|batao|bata|dikhao|dikha|likho|likh|sunao|chahiye|nahi|nahin|accha|acha|wala|wali|ke|ka|ki|bhool|sabhi|saare|aur|koi|ek)\b/i;

const NAMES = { hinglish: "Hinglish (Hindi written in English letters)", hi: "Hindi", mr: "Marathi", bn: "Bengali", ta: "Tamil", te: "Telugu", kn: "Kannada", ml: "Malayalam" };

const languageOf = (value) => {
  const text = String(value || "");
  const script = SCRIPTS.find(([, pattern]) => pattern.test(text));
  if (script) return script[0];
  if (/[\u0900-\u097F]/.test(text)) return MARATHI.test(text) ? "mr" : "hi";
  return HINGLISH.test(text) ? "hinglish" : "en";
};

/** The cancel confirmation and its two outcomes. `n` = order number, `d` = items, total, payment. */
const CANCEL = {
  en: { ask: (n, d) => `Cancel order ${n} (${d})?`, cancelled: (n) => `Done: order ${n} is cancelled.`, kept: (n) => `Order ${n} was not cancelled.` },
  hinglish: { ask: (n, d) => `Order ${n} cancel karna hai? (${d})`, cancelled: (n) => `Ho gaya: order ${n} cancel ho gaya hai.`, kept: (n) => `Order ${n} cancel nahi kiya gaya.` },
  hi: { ask: (n, d) => `क्या ऑर्डर ${n} कैंसल करना है? (${d})`, cancelled: (n) => `हो गया: ऑर्डर ${n} कैंसल कर दिया गया है।`, kept: (n) => `ऑर्डर ${n} कैंसल नहीं किया गया।` },
  mr: { ask: (n, d) => `ऑर्डर ${n} रद्द करायची आहे का? (${d})`, cancelled: (n) => `झाले: ऑर्डर ${n} रद्द केली आहे.`, kept: (n) => `ऑर्डर ${n} रद्द केलेली नाही.` },
  bn: { ask: (n, d) => `অর্ডার ${n} বাতিল করবেন? (${d})`, cancelled: (n) => `হয়ে গেছে: অর্ডার ${n} বাতিল করা হয়েছে।`, kept: (n) => `অর্ডার ${n} বাতিল করা হয়নি।` },
  ta: { ask: (n, d) => `ஆர்டர் ${n}-ஐ ரத்து செய்யவா? (${d})`, cancelled: (n) => `ஆர்டர் ${n} ரத்து செய்யப்பட்டது.`, kept: (n) => `ஆர்டர் ${n} ரத்து செய்யப்படவில்லை.` },
  te: { ask: (n, d) => `ఆర్డర్ ${n} రద్దు చేయాలా? (${d})`, cancelled: (n) => `ఆర్డర్ ${n} రద్దు చేయబడింది.`, kept: (n) => `ఆర్డర్ ${n} రద్దు చేయలేదు.` },
  kn: { ask: (n, d) => `ಆರ್ಡರ್ ${n} ರದ್ದು ಮಾಡಬೇಕೇ? (${d})`, cancelled: (n) => `ಆರ್ಡರ್ ${n} ರದ್ದು ಮಾಡಲಾಗಿದೆ.`, kept: (n) => `ಆರ್ಡರ್ ${n} ರದ್ದು ಮಾಡಿಲ್ಲ.` },
  ml: { ask: (n, d) => `ഓർഡർ ${n} റദ്ദാക്കണോ? (${d})`, cancelled: (n) => `ഓർഡർ ${n} റദ്ദാക്കി.`, kept: (n) => `ഓർഡർ ${n} റദ്ദാക്കിയിട്ടില്ല.` },
};

/** The last thing the shopper said in a conversation. */
const lastShopperText = (messages = []) => String([...messages].reverse().find((message) => message._getType?.() === "human")?.content || "");

module.exports = { languageOf, lastShopperText, NAMES, CANCEL };
