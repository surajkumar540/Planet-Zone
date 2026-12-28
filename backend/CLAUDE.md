# Planet-Zone backend

REST API for Planet, a general-merchandise e-commerce store priced in INR. It serves the storefront and the admin dashboard in `../frontend`.

Stack: Node, Express 4, PostgreSQL via Prisma 6, Zod 4, JWT, Razorpay, Nodemailer, Winston. CommonJS.

## Commands

Run these from `backend/`, which has its own `package.json`, `node_modules` and `.env`. (From the repo root, `npm run dev` starts backend and frontend together.)

```bash
npm install                # also runs prisma generate
npm run dev                # nodemon src/server.js
npm start                  # node src/server.js

npm run db:migrate         # apply pending migrations (prisma migrate deploy)
npm run db:migrate:dev     # after editing schema.prisma: create and apply a migration
npm run db:studio          # browse the data in Prisma Studio

npm run data:import        # DESTRUCTIVE: empties every table, then seeds users and products
npm run data:destroy       # DESTRUCTIVE: empties every table
npm run data:sample        # adds ~100 sample products with photos
npm run ai:download        # downloads the free AI models and indexes the catalogue
npm run data:natural       # imports data/natural-products.json (real products from Open Food/Beauty Facts)
npm run data:natural:fetch # rebuilds that file (slow: rate-limited public APIs)
npm run images:warm        # pre-shrinks every product photo (API must be running)
npm run data:custom-tee    # sets up the custom T-shirt product (safe to re-run)
npm run eval:agent         # ~20 agent conversations scored on tools and behaviour (needs an LLM key)
```

There are no backend tests or lint config. To check a change, run the server and call the endpoint. `GET /health` reports database connectivity (it sits outside `/api`).

The seeder refuses to run only when `NODE_ENV=production`. It does not look at `DATABASE_URL`, so confirm which database that points to before running either data script.

## Configuration

Every env var must be declared in the Zod schema in `src/config/env.js`, and the process exits at boot if validation fails. Read config through that module, not `process.env`. Settings live in `backend/.env` (template: `.env.example`); a `.env` at the repo root is still read as a fallback.

- `DATABASE_URL` is required. On Neon, use the direct URL (host without `-pooler`), because migrations can't run through the pooler.
- `PORT` defaults to 4000 in code, but the frontend proxy defaults to 8000. `.env.example` sets 8000, so keep it set.
- Without `MAIL_USERNAME` and `MAIL_PASSWORD`, mail is skipped with a warning. OTPs are stored hashed and never logged, so **local signup and password reset cannot be completed without SMTP**. Seeded accounts are already verified.
- Without the `RAZORPAY_*` keys, online payment endpoints return an error. Cash on delivery still works.
- Rate limiters only run in production.
- The AI agent needs `LLM_PROVIDER` (`groq` | `gemini`) and that provider's key. With `off` or no key, `/agent/*` answers with the rule-based assistant. LangSmith tracing turns on only when `LANGSMITH_TRACING=true` and `LANGSMITH_API_KEY` is set.

## Layout

```
prisma/
  schema.prisma    all tables, with comments on why each is shaped as it is
  migrations/      generated SQL; commit these and never edit an applied one
src/
  server.js        boot and graceful shutdown
  app.js           middleware chain; mounts /api
  routes/index.js  registry of module routers
  db/client.js     the single Prisma client
  db/mappers.js    database row -> API JSON shape
  config/          validated env, connect/disconnect
  core/            AppError, ApiResponse, asyncHandler, BaseRepository, transaction, cache, logger
  middlewares/     auth, rbac, validate, rateLimit, errorHandler
  constants/       roles, order status + transitions, inventory, refund, otp, discount
  modules/<name>/  features (see below)
  services/        cross-module: pricing, payment, shipping, otp, audit, mail
  utils/           money, schemas (shared Zod + query helpers), slug
data/              seed users and products
```

Modules take one of two shapes:

- **Layered:** `*.routes` → `*.controller` → `*.service` → `*.repository`, plus `*.validation`. Used by `auth`, `user`, `product`, `order`, and partly by `category` and `review`.
- **Compact:** `*.routes` + `*.service`, or a single `*.module.js`. Used by `coupon`, `refund`, `inventory`, `analytics`, `attribute`, `settings`, `wishlist`, `address`, `contact`.

Follow the shape of the module you're editing. Use the layered shape for substantial new features.

## Conventions

**The API shape is a contract.** The app moved from MongoDB, and the frontend still reads the original JSON: `_id`, `User`, `pricing.grandTotal`, a nested `shippingAddress`. Tables use `id`, `userId` and flat columns. `db/mappers.js` translates between them.
- Return mapped objects from services, never raw rows. A raw row exposes `password` and returns money as `Decimal` objects.
- When you add a column, check whether its mapper needs updating.

**Routing and auth**
- Routers mount **without a path prefix**, so each route declares its full path after `/api`. Paths are inconsistent for compatibility with existing clients (`/createOrder`, `/order/:id`, `/admin/orders`); don't rename them.
- **Never use `router.use(authenticate)`**: it would also guard other modules' public routes. Attach guards per route. The usual pattern is `const staffOnly = [authenticate, requireStaff]`.
- Role order is `customer < staff < manager < admin`. Read identity from `req.auth` (`userId`, `role`, `isAdmin`), never from the request body. `req.userId` is a legacy alias.
- The role is stored in the JWT, so a role change takes effect only on the user's next login. `isAdmin` is derived from `role` and is not a column.

**Requests and responses**
- Validate with `validate({ params, query, body })`. It replaces those request segments with the parsed Zod output. IDs use `uuid` from `utils/schemas.js`.
- **Build update bodies with `patchSchema(schema)`, never `.partial()`.** In Zod 4, `.partial()` still applies `.default()` values, so omitted fields would be overwritten with defaults.
- The database doesn't trim or change case for you, as Mongoose did. Normalise in Zod or the service (coupon, warehouse and tax codes are uppercased; attribute codes are lowercased).
- Respond through `core/ApiResponse` (`ok`, `created`, `paginated`), which produces `{ status, message, data, meta }`. A few handlers add top-level keys the frontend reads, such as `token`, `isAdmin`, `orderId` and `KEY_ID`; keep them.
- Throw `AppError.badRequest()`, `.notFound()` and so on from services, and wrap async handlers in `asyncHandler`. Anything else thrown becomes a generic 500. `errorHandler` maps Prisma's unique, foreign key and not-found errors.
- List endpoints use `listQuery`, `searchFilter` and `parseSort` from `utils/schemas.js`. `parseSort` takes an allow-list; **add a field to it** to make it sortable, otherwise the sort silently falls back to the default.
- Hash passwords with `hashPassword` from `auth.service.js`. There is no model hook to do it for you.
- Record privileged actions with `audit.record({ req, action, entityType, entityId, changes })`.

**Data**
- Queried data gets real columns and tables. JSONB is only for values always read whole: order snapshots, settings sections, product attributes.
- IDs are UUIDs, except `Payment.id`, which is the Razorpay **order** id.
- Raw SQL must quote camelCase columns (`"onHand"`), use `${value}` placeholders, and cast IDs (`${id}::uuid`). Never interpolate client text; sort columns go through an allow-list.
- `LIKE` wildcards aren't escaped automatically, so use `searchFilter` or `escapeLike` for user search text.
- `ProductVariant.options` is `json`, not `jsonb`, because labels depend on key order. Cast to `::jsonb` to use JSON operators on it.
- Change the schema with `npm run db:migrate:dev`. Don't edit an applied migration. CHECK constraints are hand-written in the migration SQL.

**Transactions**
- Use `withTransaction`, and pass `tx` to everything inside it. A call made without `tx` runs outside the transaction and won't roll back.
- **In Postgres a failed SQL statement aborts the whole transaction**, so you can't catch a database error inside one and continue. Catching `AppError` is fine, because it's raised after a zero-row update, not by a failed statement.
- Use conditional writes rather than read-then-write when values can race: `updateMany` with a guard in `where`, or `UPDATE ... WHERE ... RETURNING`.

## Core flows

**Money.** The server prices everything. `services/pricing.service.js` rebuilds the cart from the catalogue, reading only identity and quantity from the client. `quoteOrder` backs both `/orders/quote` and `/createOrder`, so route any pricing change through it. Amounts are major units (rupees, `DECIMAL(12,2)`) via `utils/money.js`, except `Payment`, which holds paise. Tax comes from each product's or variant's `gst`.

**Orders.** Legal status changes are in `ORDER_STATUS_TRANSITIONS` in `constants/orderStatus.js`, enforced by `updateOrderStatus`, which locks the row. New orders start as `confirmed`. `createOrder` runs in one transaction: if reservation, order creation or coupon redemption fails, all of it rolls back.

**Stock.** `Inventory` (`onHand`, `reserved`, per product, variant and warehouse) is the source of truth, and `StockMovement` is the ledger. `Product.countInStock` and variant `countInStock` are a cached `onHand - reserved`.

| Order event | Inventory call | Effect |
|---|---|---|
| Placed | `reserve` | `reserved` up; fails if unreserved stock is short |
| Cancelled before dispatch | `release` | `reserved` down |
| Shipped | `fulfil` | `onHand` and `reserved` down |
| Returned | `adjustStock` | `onHand` up |

Change stock only through `inventory.service.js`. `reserve` and `release` do not sync the product cache, so displayed stock can run high until the next `fulfil` or `adjustStock`. The check in `pricing.service.js` reads that cache; the atomic check in `reserve` is what actually prevents overselling. Cart lines are reserved in sorted order so concurrent carts can't deadlock.

**Auth.** Signup creates an unverified user and emails a 6-digit OTP (10-minute expiry, 5 attempts, 5 sends). `/otpVerify` returns the token. Clients send `Authorization: Bearer <jwt>`; cookies aren't used for auth. Expired OTP rows are removed whenever a new code is issued, because Postgres has no TTL index.

**Order emails.** `services/orderNotifications.js` sends an order confirmation after `createOrder` commits, and an update on shipped, out_for_delivery, delivered, cancelled and refunded. Both run in the background (a mail failure is logged, never fails the order) and honour Settings → notifications `orderConfirmationEmail` / `orderStatusEmail`. Links use `APP_URL`.

**Smart features.** `modules/smart` (public, read-only, no external AI): `/smart/assistant` parses a question with rules (category synonyms, brands, budgets such as "under 2k", sort words) and searches the catalogue, or answers delivery/payment/order questions from live settings and shipping rules. FAQ answers must describe what checkout really does, since several Settings switches are not enforced. Recommendations: `/smart/similar/:id`, `/smart/alternatives/:id`, `/smart/bought-together/:id` (co-purchases in non-cancelled orders), `/smart/for-you` (wishlist, purchases and the browser-sent `seen` ids, which are never stored), `/smart/products?ids=`.

**Keyword search.** `smart.keywordSearch` (words in `smart/keywords.js`) is the one keyword search, used by the agent's `search_products` and the rules assistant, and the only search when `AI_FEATURES=off` (the free host). It matches SKU and full name first, then products containing every word (whole words; Hindi/Hinglish filler like "hai", "to", "ki" is ignored), then a whole category ("perfume"), then partial matches, else nothing. A category or brand the model guessed is dropped if it hides the match. A tool result may set `weak: true` (partial, over budget); its cards are shown only if no better search in the same turn found any. Eval cases `kw-*` cover this: `AI_FEATURES=off npm run eval:agent -- --only=kw-full-name,…`.

**Local AI.** `services/ai` runs free open-source models with Transformers.js (no API keys): `all-MiniLM-L6-v2` for search by meaning and `CLIP ViT-B/32` for search by photo. Models (~175 MB) download once into `backend/.cache/models` (`npm run ai:download` fetches them ahead of time); `productIndex.js` keeps text and photo vectors for every active product in memory and in `.cache/ai-index.json`, re-embedding only changed products (checked at most once a minute). `server.js` warms it up in the background; until it is ready, callers fall back to keyword search. `AI_FEATURES=off` disables it on small servers. Endpoints: `/smart/semantic`, `POST /smart/photo-search` (photo analysed in memory, never stored), `/smart/ai-status`; the assistant uses meaning search when no category or brand is recognised, and similar products blend in text and photo similarity. nodemon ignores `.cache`.

**AI agent.** `modules/agent` (layered: routes → controller → service, plus validation) is the "Ask me" chat's main engine, built with LangChain.js and LangGraph.js. `services/llm/model.js` builds the chat model (Groq default `openai/gpt-oss-120b`, Gemini default `gemini-2.5-flash`; `LLM_MODEL` overrides) and logs tokens, latency and the answering model per call through a callback. `LLM_FALLBACK_MODELS` (`provider:model,…`) chains backup models behind it with LangChain `withFallbacks`: free tiers are tiny (Groq: 100 requests a day and 8,000 tokens a minute, per model), so a rate-limited model hands over to the next before the rules take over.
- **Graph** (`graph.js`, a `StateGraph`): `guard` → `agent` ⇄ `tools` → END, with `finalize` after 5 tool rounds (answers without tools; `recursionLimit` 16 is the backstop). `guard.js` refuses prompt-injection and clearly off-topic messages with rules before any model call; the same check runs when the agent is off.
- **Tools** (`tools/`, registered in `tools/index.js`): `search_products`, `get_product_details`, `get_store_policy`, `get_my_orders`, `track_order`, `get_cart`, `get_wishlist`, `cancel_order`. Each is built with `defineTool()` and calls existing services (`smart.service` helpers, `product.service`, `priceCart`, `order.service.cancelOrder`): **never duplicate business logic in a tool**. A tool returns `{ data, products?, orders?, cart? }`: `data` goes to the model wrapped in `<tool_data trust="untrusted">`, and the rest travels as the ToolMessage artifact. The API builds cards only from artifacts, never from model text. To add a tool, write it with `defineTool` and add it to the registry.
- **Identity**: `optionalAuthenticate` → `req.auth` → graph `configurable.auth`. Tools read the user only from there, never from arguments. `requiresAuth` tools refuse guests. `get_cart` prices the browser's `toOrderCart` lines with `priceCart`.
- **Human in the loop**: `cancel_order` checks the order, then calls `interrupt()`. The API returns `pendingAction`, and only `POST /agent/resume { threadId, approve }` from the thread's owner continues. The tool re-runs from the top on resume, and `order.service.cancelOrder` re-checks under a row lock. Sending a new message while a confirmation is pending resumes it as "keep".
- **Memory** (`memory.js`): `AGENT_MEMORY=memory` is `MemorySaver` (capped at 2000 threads); `postgres` is `PostgresSaver` on `DATABASE_URL` in schema `agent_memory` (own tables plus `agent_threads` for ownership; idle threads are removed after 30 days). Prisma never sees that schema; don't add it to `schema.prisma`. Thread ids are server-made UUIDs owned by `user:<id>` or `guest`; a foreign or unknown id silently starts a new thread, and resume answers 404.
- **Fallback**: every fallback model failing, no model, a timeout (`LLM_TIMEOUT_MS` for the whole turn), a recursion limit or any model error → `smart.assistant` answers, with `engine: "rules"` and `fallbackReason`, and the thread is repaired (open tool calls closed) so the next turn works. Tool errors don't fall back: an `AppError` message goes to the model.
- **Endpoints**: `POST /agent/chat`, `POST /agent/stream` (SSE: `token`, `tool`, `done`, `error`; uses `graph.streamEvents`), `POST /agent/resume` (auth required), `GET /agent/status`. `agentLimiter` allows 30 messages per 5 minutes (production only); messages are capped at 500 characters.
- **Evals**: `npm run eval:agent` creates a throwaway customer (`.invalid` email) with three COD orders, runs ~22 cases, prints tool-selection accuracy, behaviour checks, latency and tokens, saves `.cache/eval-results.json`, and removes the test data. It blanks the SMTP settings for its own process, so **it never sends email**. Groq's free tier allows 10 requests and 8,000 tokens a minute on this model, so the run paces itself on both (`--rpm`, `--tpm`, `--delay`); a full run takes about 10 minutes. `--cleanup` removes test data left by a stopped run (every run also cleans up first).

**Images.** `GET /api/img?src=&w=` (`services/imageOptimizer.js`, mounted before the API rate limiter) resizes product photos to a fixed set of widths, converts to WebP with sharp, caches in `backend/.cache/images` and sends a one-year cache header. It only fetches https URLs from hosts that product images already use (read from the database), with a size limit and timeout; on failure it redirects to the original.

**Google sign-in.** `POST /auth/google` takes a Google Identity Services ID token, verifies it with `google-auth-library` against `GOOGLE_CLIENT_ID`, and returns the same shape as `/login`. Existing verified accounts sign in; an unverified pending signup for that email is verified and its password replaced; otherwise a verified customer is created. `GET /auth/google/config` exposes the client id (empty hides the button).

**Custom T-shirts.** `modules/design` backs the storefront studio. The product is one catalogue item (SKU `PZ-CUSTOM-TEE`, constants in `constants/customTee.js`) with a variant per colour and size (`TEE-<COLOR>-<SIZE>`), so stock works as usual. `POST /designs` saves a design (layers per side, JPEG mockups as data URLs; that route alone accepts 8 MB bodies, see `app.js`); designs are immutable, so an order always prints what was bought. A cart line carries `designId`: `pricing.service.js` checks the design belongs to the shopper and matches the variant colour, adds the stored print fee (₹140 + GST per printed side) and sets the line image to `GET /designs/:id/preview/front`. A custom-tee line without a design is rejected. Order items keep `designId` and a `customization` snapshot. Preview URLs use `PUBLIC_API_URL`, else Render's `RENDER_EXTERNAL_URL`, else localhost.

**Payment.** `/paymentInit` creates the Razorpay order and a `Payment` row. `/paymentSuccess` verifies the HMAC signature. `/createOrder` then checks that the verified payment matches the computed total. See the first known issue below.

## Known issues

Found by reading and testing the code on 2026-11-07 and not yet fixed. Remove an entry when it's fixed.

1. **Online checkout is fixed in code but untested with real Razorpay.** `Checkout.jsx` now sends the gateway order id (`gatewayOrder.id`) as `paymentId`, which is the key `getVerifiedPayment` uses. Run one sandbox payment with test keys, then remove this entry.
2. **Only the default warehouse can sell.** Checkout reserves stock from the default warehouse alone, so making a new or empty warehouse the default leaves every product out of stock, even though the old warehouse still holds the stock.
3. **Most settings aren't enforced.** `autoConfirmOrders`, `orderPrefix`, `allowCashOnDelivery`, `allowOnlinePayment`, `cancellationWindowHours`, `hideOutOfStockProducts`, `trackInventory` and `allowBackorders` are referenced only by the settings code. `TaxRate` records are likewise not used in pricing.
4. **Refunds don't move money.** `refund.service.js` updates records but never calls Razorpay.
6. **`/paymentInit` trusts the client's `amount`.** `createOrder` catches a mismatch, but only after the customer has paid.
7. **`AuditLog.actorEmail` is always empty**, because `req.auth` has no `email`.
