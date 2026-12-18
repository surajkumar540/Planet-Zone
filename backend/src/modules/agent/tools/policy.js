const { z } = require("zod");
const smart = require("../../smart/smart.service");
const { defineTool } = require("./defineTool");

// Same answers as the rule-based FAQ (live settings and shipping rules), so
// the two assistants can never disagree about store policy.
const TOPICS = {
  delivery: ["shipping"],
  payment: ["payment", "cod"],
  returns: ["returns"],
  cancellation: ["cancel"],
  tracking: ["track"],
  contact: ["contact"],
  minimum_order: ["minimum"],
};

const getStorePolicy = defineTool({
  name: "get_store_policy",
  description:
    "Planet Zone's live store policy for one topic: delivery (charges, zones, days), payment (methods, cash on delivery), " +
    "returns, cancellation, tracking, contact or minimum_order. Always use this instead of guessing a policy.",
  schema: z.object({
    topic: z.enum(["delivery", "payment", "returns", "cancellation", "tracking", "contact", "minimum_order"]),
  }),
  run: async ({ topic }) => {
    const answers = await Promise.all(TOPICS[topic].map((key) => smart.answerFaq(key)));
    return {
      data: {
        topic,
        policy: answers.filter(Boolean).map((answer) => answer.answer),
        source: answers[0]?.source || "Store settings",
        link: answers.find((answer) => answer?.link)?.link || null,
      },
    };
  },
});

module.exports = { getStorePolicy };
