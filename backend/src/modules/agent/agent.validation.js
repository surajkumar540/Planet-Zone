const { z } = require("zod");
const { uuid } = require("../../utils/schemas");

// Messages are capped well below what a model accepts: shoppers ask short
// questions, and long inputs are mostly attempts to bury instructions.
const MAX_MESSAGE = 500;

/**
 * Bag lines from the browser, in the same shape checkout sends (toOrderCart):
 * identity and quantity only. The server prices them.
 */
const cartLine = z.object({
  _id: uuid,
  variantSku: z.string().trim().max(80).optional(),
  variantId: z.string().trim().max(80).optional(),
  designId: uuid.optional(),
  qty: z.coerce.number().int().min(1).max(99),
});

const chatSchema = z.object({
  message: z.string().trim().min(1, "Type a question").max(MAX_MESSAGE, `Keep questions under ${MAX_MESSAGE} characters`),
  // A new chat may send null; treat it like no thread.
  threadId: uuid.nullish().transform((value) => value ?? undefined),
  cart: z.array(cartLine).max(30).optional().default([]),
});

const resumeSchema = z.object({
  threadId: uuid,
  approve: z.boolean(),
});

module.exports = { chatSchema, resumeSchema, MAX_MESSAGE };
