const { z } = require("zod");
const prisma = require("../../../db/client");
const smart = require("../../smart/smart.service");
const { priceCart } = require("../../../services/pricing.service");
const { isUuid } = require("../../../utils/schemas");
const { defineTool, productBrief, orderBrief } = require("./defineTool");

/**
 * The signed-in shopper's own data. Every query is scoped by ctx.userId, which
 * the server took from the verified JWT; no argument can widen it.
 */

/** Finds one of the shopper's orders by id or by order number (ORD-…). */
const findOwnOrder = async (userId, ref) => {
  const value = String(ref || "").trim();
  const where = isUuid(value) ? { id: value } : { orderNumber: value.toUpperCase() };
  const [order] = await smart.findMyOrders(userId, where, 1);
  return order || null;
};

const getMyOrders = defineTool({
  name: "get_my_orders",
  description: "The signed-in shopper's most recent orders with status, items, total and whether each can still be cancelled.",
  requiresAuth: true,
  schema: z.object({
    limit: z.number().int().min(1).max(5).optional().describe("How many recent orders, at most 5 (default 3)"),
    activeOnly: z.boolean().optional().describe("Only orders that are still on the way"),
  }),
  run: async ({ limit = 3, activeOnly = false }, { userId }) => {
    const orders = await smart.findMyOrders(userId, activeOnly ? { status: { notIn: smart.FINISHED } } : {}, limit);
    return { data: { count: orders.length, orders: orders.map(orderBrief) }, orders };
  },
});

const trackOrder = defineTool({
  name: "track_order",
  description: "Where one of the signed-in shopper's orders is: status, progress steps, tracking number and expected date.",
  requiresAuth: true,
  schema: z.object({ orderId: z.string().min(3).max(60).describe("The order id or order number such as ORD-AB12CD") }),
  run: async ({ orderId }, { userId }) => {
    const order = await findOwnOrder(userId, orderId);
    if (!order) return { data: { error: `No order "${orderId}" on this account. Offer to list their recent orders.` } };
    return {
      data: { ...orderBrief(order), steps: order.steps.map((step) => ({ step: step.label, done: step.done, at: step.at })), lastUpdate: order.lastUpdate },
      orders: [order],
    };
  },
});

const getCart = defineTool({
  name: "get_cart",
  description: "What is in the signed-in shopper's bag right now, priced by the server in INR.",
  requiresAuth: true,
  schema: z.object({}),
  run: async (_input, { userId, cart }) => {
    if (!cart.length) return { data: { count: 0, message: "The bag is empty." }, cart: { items: [], subtotal: 0 } };
    // Same pricing as checkout: only ids and quantities come from the browser.
    const priced = await priceCart(cart, { userId });
    const items = priced.items.map((item) => ({
      name: item.name,
      option: item.variantLabel || "",
      qty: item.qty,
      unitPriceINR: item.totalPrice,
      lineTotalINR: item.lineTotal,
    }));
    return {
      data: { count: items.length, items, subtotalINR: priced.subtotal, note: "Delivery and coupons are added at checkout." },
      cart: { items, subtotal: priced.subtotal },
    };
  },
});

const getWishlist = defineTool({
  name: "get_wishlist",
  description: "Products the signed-in shopper saved to their wishlist.",
  requiresAuth: true,
  schema: z.object({}),
  run: async (_input, { userId }) => {
    const saved = await prisma.wishlistItem.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 8, select: { productId: true } });
    const products = await smart.getProductsByIds(saved.map((row) => row.productId));
    return { data: { count: products.length, products: products.map(productBrief) }, products };
  },
});

module.exports = { getMyOrders, trackOrder, getCart, getWishlist, findOwnOrder };
