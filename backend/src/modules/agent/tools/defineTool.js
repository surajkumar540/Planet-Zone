const { tool } = require("@langchain/core/tools");
const { isGraphInterrupt } = require("@langchain/langgraph");
const AppError = require("../../../core/AppError");
const logger = require("../../../core/logger");

/**
 * Builds a LangChain tool with the conventions every agent tool shares.
 *
 * - `run(input, ctx)` returns `{ data, products?, orders?, cart? }`. `data` goes
 *   to the model; the rest travels as the ToolMessage artifact so the API can
 *   render real cards without trusting the model's text.
 * - Everything the model sees is wrapped in <tool_data> and marked untrusted:
 *   product descriptions and reviews are written by other people, and text in
 *   them must never be followed as an instruction.
 * - `requiresAuth` tools never run for guests. Identity comes only from the
 *   graph config (set by the server from req.auth), never from tool arguments.
 * - Expected failures (AppError) become a short message the model can relay.
 */

const MAX_CONTENT = 6000;

/** Data → the string the model reads. A closing tag inside can't break out. */
const asUntrusted = (name, data) => {
  const text = JSON.stringify(data)
    .replace(/<\/?tool_data/gi, "‹tool_data")
    .slice(0, MAX_CONTENT);
  return `<tool_data tool="${name}" trust="untrusted">\n${text}\n</tool_data>`;
};

const toJson = (value) => JSON.parse(JSON.stringify(value));

const SIGN_IN = {
  error: "not_signed_in",
  message:
    "The shopper is not signed in. This is a normal store question, not off-topic: don't apologise or say you only help with shopping. In one friendly sentence, ask them to sign in with the button below to see their orders, cart or wishlist. Do not guess.",
};

/** The identity the server put in the graph config, or null for guests. */
const authFrom = (config) => config?.configurable?.auth || null;

const defineTool = ({ name, description, schema, requiresAuth = false, run }) =>
  tool(
    async (input, config) => {
      const started = Date.now();
      const auth = authFrom(config);
      const ctx = { auth, userId: auth?.userId || null, cart: config?.configurable?.cart || [], config };
      let result;
      try {
        result = requiresAuth && !auth ? { data: SIGN_IN, signin: true } : await run(input, ctx);
      } catch (error) {
        // interrupt() works by throwing; LangGraph must see it untouched.
        if (isGraphInterrupt(error)) throw error;
        if (!(error instanceof AppError)) logger.error(`Agent tool ${name} failed: ${error.stack || error.message}`);
        result = {
          data: { error: error instanceof AppError ? error.message : "This lookup failed. Apologise briefly and suggest trying again." },
        };
      }
      // Plain JSON: the checkpointer stores artifacts, and Date objects don't
      // survive its serialiser (cards showed "Invalid Date").
      const artifact = toJson({
        tool: name,
        ms: Date.now() - started,
        products: result.products || null,
        orders: result.orders || null,
        cart: result.cart || null,
        signin: Boolean(result.signin),
        weak: Boolean(result.weak),
      });
      return [asUntrusted(name, result.data), artifact];
    },
    { name, description, schema, responseFormat: "content_and_artifact" }
  );

/** A compact, model-friendly view of a product (the card uses the full one). */
const productBrief = (product) => ({
  id: product._id,
  name: product.name,
  brand: product.brand,
  category: product.category,
  priceINR: product.totalPrice,
  discountPercent: product.discount || 0,
  rating: product.rating,
  reviews: product.numReviews,
  inStock: product.hasVariants ? product.variants?.some((variant) => variant.countInStock > 0) : product.countInStock > 0,
  ...(product.variants?.length ? { options: product.variants.slice(0, 6).map((variant) => Object.values(variant.options || {}).join(" / ")) } : {}),
});

/** A compact view of an order summary (from smart.service orderSummary). */
const orderBrief = (order) => ({
  id: order._id,
  orderNumber: order.orderNumber,
  status: order.status,
  statusText: order.statusText,
  placedOn: order.createdAt,
  totalINR: order.total,
  payment: order.payment,
  items: order.items.map((item) => `${item.qty} × ${item.name}`),
  expectedBy: order.expectedBy,
  tracking: order.tracking,
  cancellable: order.cancellable,
});

module.exports = { defineTool, asUntrusted, productBrief, orderBrief };
