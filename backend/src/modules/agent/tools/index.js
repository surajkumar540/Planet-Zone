const { searchProducts, getProductDetails } = require("./catalog");
const { getStorePolicy } = require("./policy");
const { getMyOrders, trackOrder, getCart, getWishlist } = require("./account");
const { cancelOrder } = require("./cancelOrder");

/**
 * The agent's tool registry. To add a tool (for example a RAG lookup backed
 * by another service), build it with defineTool() and add it here: the graph
 * binds whatever this list holds, and the API reads cards from the artifacts
 * every tool returns.
 *
 * `hitl` marks tools that pause for the shopper's confirmation (interrupt()).
 */
const REGISTRY = [
  { tool: searchProducts },
  { tool: getProductDetails },
  { tool: getStorePolicy },
  { tool: getMyOrders },
  { tool: trackOrder },
  { tool: getCart },
  { tool: getWishlist },
  { tool: cancelOrder, hitl: true },
];

const TOOLS = REGISTRY.map((entry) => entry.tool);
const TOOL_NAMES = TOOLS.map((item) => item.name);

module.exports = { REGISTRY, TOOLS, TOOL_NAMES };
