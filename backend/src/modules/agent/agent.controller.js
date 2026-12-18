const asyncHandler = require("../../core/asyncHandler");
const { ok } = require("../../core/ApiResponse");
const logger = require("../../core/logger");
const service = require("./agent.service");

// Identity comes only from req.auth (optionalAuthenticate); never from the body.

const chat = asyncHandler(async (req, res) => {
  const { message, threadId, cart } = req.body;
  return ok(res, { data: await service.chat({ message, threadId, cart, auth: req.auth }) });
});

const resume = asyncHandler(async (req, res) => {
  const { threadId, approve } = req.body;
  return ok(res, { data: await service.resume({ threadId, approve, auth: req.auth }) });
});

const status = asyncHandler(async (req, res) => ok(res, { data: service.status() }));

/**
 * Server-sent events: `token` while the reply is written, `tool` when a tool
 * starts, then `done` with the same payload /agent/chat returns (or `error`).
 */
const stream = async (req, res) => {
  res.set({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();

  let closed = false;
  req.on("close", () => {
    closed = true;
  });
  const send = (event, data) => {
    if (!closed) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const { message, threadId, cart } = req.body;
    const result = await service.chat({ message, threadId, cart, auth: req.auth, onEvent: send });
    send("done", result);
  } catch (error) {
    logger.error(`Agent stream failed: ${error.stack || error.message}`);
    // Never send internals to the browser.
    send("error", { message: error.isOperational ? error.message : "The assistant is unavailable right now. Please try again." });
  }
  res.end();
};

module.exports = { chat, resume, status, stream };
