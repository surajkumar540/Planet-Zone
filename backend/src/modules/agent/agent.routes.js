const express = require("express");
const validate = require("../../middlewares/validate");
const { optionalAuthenticate, authenticate } = require("../../middlewares/auth");
const { agentLimiter } = require("../../middlewares/rateLimit");
const controller = require("./agent.controller");
const { chatSchema, resumeSchema } = require("./agent.validation");

/**
 * Agentic shopping assistant (LangGraph). Guests may chat; account tools work
 * only with a valid token. Falls back to the rule-based assistant by itself.
 *
 *   POST /agent/chat     { message, threadId?, cart? } → reply, cards, pendingAction
 *   POST /agent/stream   same body, answered as server-sent events
 *   POST /agent/resume   { threadId, approve }  confirm or refuse a pending cancel
 *   GET  /agent/status   provider, model, memory, tools (no secrets)
 */
const router = express.Router();

router.post("/agent/chat", agentLimiter, optionalAuthenticate, validate({ body: chatSchema }), controller.chat);
router.post("/agent/stream", agentLimiter, optionalAuthenticate, validate({ body: chatSchema }), controller.stream);
router.post("/agent/resume", agentLimiter, authenticate, validate({ body: resumeSchema }), controller.resume);
router.get("/agent/status", controller.status);

module.exports = router;
