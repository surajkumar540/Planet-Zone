/**
 * Word handling for keyword search, shared by the rules assistant and the
 * agent's search tool. Keyword search is all there is when AI_FEATURES=off.
 */

// Words that say nothing about the product: English, Hinglish and Hindi filler.
const STOPWORDS = new Set(
  ("a an the i im i'm me my we us our you your it its is are am be was do does did can could would will shall " +
    "show find get give want need looking look for search some any of in on at with and or to from by about " +
    "have has had sell sells available availability please pls plz tell there here this that these those " +
    "what which who how much many like buy something thing things item items product products stock in-stock " +
    "under below above over less more than within upto up between around price priced cost costs rs inr rupee rupees budget " +
    "cheap cheapest best top rated good nice new latest deal deals sale offer offers discount " +
    "men mens man male women womens woman ladies female sku brand category catalogue catalog store shop " +
    "hai hain h hoga hogi honge ho tha thi the to toh ye yeh wo woh ki ka ke ko koi kya kyu kyun kaise mein se par pe " +
    "bhi na nahi nahin haan aur ya mujhe mera meri mere hame humko chahiye chaiye dikhao dikha dikhado batao bata " +
    "wala wali wale ek kuch sa si accha acha achha andar kam niche tak liye milega milegi karo kro do de dijiye sakta sakte " +
    "है हैं ये यह वो वह तो की का के को कोई क्या में से पर भी ना नहीं और या मुझे चाहिए दिखाओ बताओ वाला वाली एक कुछ होगा होगी")
    .split(/\s+/)
);

/** Lower case, punctuation to spaces: "Highland Soap Co." → "highland soap co". */
const normalise = (text) =>
  String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();

const singular = (word) => {
  if (word.length > 4 && /(ches|shes|sses|xes)$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && /[^s]s$/.test(word)) return word.slice(0, -1);
  return word;
};

/** The words worth searching for, singular and without repeats. */
const termsOf = (text) => [
  ...new Set(
    normalise(text)
      .split(" ")
      // Budgets and pack sizes ("2000", "2k") aren't product words.
      .filter((word) => word.length > 1 && !STOPWORDS.has(word) && !/^(\d{3,}|\d+k)$/.test(word))
      .map(singular)
  ),
].slice(0, 30);

/** SKU-shaped tokens ("NAT-88000808", "BEA-CHI-LIP-004"). */
const skusIn = (text) => (String(text || "").match(/\b[a-z0-9]+(?:-[a-z0-9]+)+\b/gi) || []).filter((token) => /\d/.test(token)).map((token) => token.toUpperCase());

/**
 * True when `word` starts a word of `text` (already normalised). Short words
 * must match whole, so "lip" finds "Lip Balm" but not "Lipstick" or "Slipper".
 */
const hasWord = (text, word) => {
  const padded = ` ${text} `;
  if (word.length >= 4) return padded.includes(` ${word}`);
  return [word, `${word}s`, `${word}es`].some((form) => padded.includes(` ${form} `));
};

module.exports = { STOPWORDS, normalise, termsOf, skusIn, hasWord };
