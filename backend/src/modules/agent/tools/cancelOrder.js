const { z } = require("zod");
const { interrupt, getCurrentTaskInput } = require("@langchain/langgraph");
const orderService = require("../../order/order.service");
const { defineTool, orderBrief } = require("./defineTool");
const { findOwnOrder } = require("./account");
const { languageOf, lastShopperText, CANCEL } = require("../language");

const rupees = (value) => `₹${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/**
 * Cancels one of the shopper's orders, but only after they confirm.
 *
 * Human in the loop: the tool checks the order, then calls interrupt(). The
 * graph pauses and is checkpointed; the API returns `pendingAction` and the
 * shopper sees Confirm / Keep order. Only POST /agent/resume with
 * `approve: true`, from the owner of the thread, continues past interrupt().
 * The model can ask for a cancellation but can never confirm one.
 *
 * When the graph resumes, this function runs again from the top: the checks
 * repeat, and interrupt() returns the shopper's decision instead of pausing.
 */
const cancelOrder = defineTool({
  name: "cancel_order",
  description:
    "Ask to cancel one of the signed-in shopper's orders. The shopper is shown a confirmation and decides; " +
    "only call this when they clearly asked to cancel a specific order. Orders can be cancelled only until they are packed.",
  requiresAuth: true,
  schema: z.object({ orderId: z.string().min(3).max(60).describe("The order id or order number such as ORD-AB12CD") }),
  run: async ({ orderId }, { userId, config }) => {
    const order = await findOwnOrder(userId, orderId);
    if (!order) return { data: { error: `No order "${orderId}" on this account.` } };
    if (!order.cancellable) {
      return {
        data: { error: `Order ${order.orderNumber} ${order.statusText}, so it can no longer be cancelled here. Suggest contacting support.` },
        orders: [order],
      };
    }

    const items = order.items.map((item) => `${item.qty} × ${item.name}`).join(", ");
    // The graph state holds the request, so a resume sees the same language.
    const language = languageOf(lastShopperText(getCurrentTaskInput(config)?.messages));
    const details = `${items}${order.itemCount > order.items.length ? ", …" : ""}, ${rupees(order.total)}, ${order.payment.toLowerCase()}`;
    const decision = interrupt({
      type: "cancel_order",
      orderId: order._id,
      orderNumber: order.orderNumber,
      summary: CANCEL[language].ask(order.orderNumber, details),
    });

    if (decision?.approve !== true) {
      return { data: { result: "kept", message: `The shopper chose to keep order ${order.orderNumber}. It was NOT cancelled.` }, orders: [order] };
    }

    // The order service re-checks ownership and status under a row lock.
    await orderService.cancelOrder({
      orderId: order._id,
      requester: { userId, isStaff: false },
      reason: "Cancelled by the customer in the chat assistant",
    });
    const updated = await findOwnOrder(userId, order._id);
    return {
      data: {
        result: "cancelled",
        order: orderBrief(updated),
        refund: order.payment === "Paid online" ? "The online payment will be refunded to the original method." : "Nothing was charged (cash on delivery).",
      },
      orders: [updated],
    };
  },
});

module.exports = { cancelOrder };
