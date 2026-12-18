# 🌿 Planet Zone

**A full-stack online store with a customer storefront, an agentic AI shopping assistant (LangChain.js + LangGraph.js), free on-server AI search, and an admin dashboard.**

[![Live site](https://img.shields.io/badge/Live%20site-frontend--blush--sigma--98.vercel.app-16a34a?style=for-the-badge&logo=vercel)](https://frontend-blush-sigma-98.vercel.app)
[![API](https://img.shields.io/badge/API-planet--zone--api.onrender.com-4338ca?style=for-the-badge&logo=render)](https://planet-zone-api.onrender.com/health)
[![GitHub](https://img.shields.io/badge/GitHub-surajkumar540%2FPlanet--Zone-181717?style=for-the-badge&logo=github)](https://github.com/surajkumar540/Planet-Zone)

| | Link |
|---|---|
| 🛍️ **Live website** | https://frontend-blush-sigma-98.vercel.app |
| ⚙️ **API (health check)** | https://planet-zone-api.onrender.com/health |
| 💻 **Source code** | https://github.com/surajkumar540/Planet-Zone |

> The API runs on Render's free plan, so after 15 minutes without visitors it sleeps. The first visit then takes about 30–50 seconds to wake it up.

![Planet Zone home page](docs/screenshots/01-home.jpg)

---

## ✨ Features

### 🛒 Storefront
- **Home page**: auto-playing banner whose product photos open the product (no product repeats across slides), a **department mosaic** with real product photos, featured, new arrivals and top-rated rows, plus deal of the day.
- **Shop**: department tabs, faceted filters (category, brand, price histogram, rating, availability, on sale) with live counts, sort, and **infinite scroll**.
- **Search everywhere**: instant suggestions for products, categories and brands, with rotating hints ("Search 'Laptops'…").
- **Product page**: zoomable gallery, variants, the product's real shipping, returns and warranty details, reviews from **verified buyers only**, wishlist, and an "Add to compare" button.
- **Bag and checkout**: stock-aware quantities, coupons, saved addresses, **cash on delivery** or **Razorpay** online payment.
- **Orders**: live tracker (Confirmed → Packed → Shipped → Out for delivery → Delivered), arrival date, tracking number, cancel before packing, and **order emails** at each step.
- **Account**: profile photo upload (cropped and resized in the browser), addresses, password change.
- **Sign in / sign up**: email + 6-digit OTP verification, forgot password, **Continue with Google**, all on a moving 3D wall of the shop's own products.
- **8 languages** (English, हिन्दी, தமிழ், తెలుగు, ಕನ್ನಡ, മലയാളം, বাংলা, मराठी), **light/dark mode**, slide-in mobile menu, friendly 404 and no-access pages, animated toasts and add-to-bag effects.

### 👕 Design your own T-shirt
- **Studio** at `/customize`: 8 shirt colours, sizes S–3XL, front and back, with a live shirt preview.
- **Text** in 12 fonts with colour, outline, shadow, letter spacing and **curved text**; **artwork** and emoji stickers; **your photos and logos** with a print-quality check and one-click plain-background removal.
- Drag, resize, rotate with centre snapping, layers, lock, mirror, **undo/redo** and keyboard shortcuts; ready-made ideas to start from; the draft survives a refresh.
- Clear pricing (₹399 shirt + ₹147 per printed side, GST included), checked again by the server; saved designs to reopen; staff download **print-ready PNGs** (2400 × 3200) from the order page.

### 🧠 Agentic AI shopping assistant
The "Ask me" chat is an **AI agent built with LangChain.js and LangGraph.js**. It runs on a free Groq or Gemini key, streams its replies, and falls back to a rule-based assistant so the chat never breaks. [How it works ↓](#-how-the-ai-agent-works)
- Understands plain questions in **8 Indian languages** and Hinglish: "watches under 5000", "मुझे 2000 से कम के जूते दिखाओ", "koi accha lipstick dikhao".
- **Calls real tools** for every fact: product search (by meaning or keyword), product details, store policy, your orders, order tracking, your bag and your wishlist. It never invents a product, price or order.
- **Human in the loop**: asking it to cancel an order pauses the agent (LangGraph `interrupt()`) until you press **Confirm** or **Keep order**.
- **Remembers the conversation** (LangGraph checkpointer in Postgres); each conversation belongs to one account.
- **Guardrails**: prompt-injection and off-topic checks before the model, tool output marked as untrusted data, input limits, rate limits.
- **Evals**: `npm run eval:agent` scores 22 conversations on tool choice and behaviour.
- Each reply shows an **AI agent** or **Basic** badge, so you can always see which engine answered.

### 🤖 Smart shopping and free local AI
Search and recommendations run on our own server or in the browser, with **no paid AI API**.
- **AI search by meaning**: a local `all-MiniLM-L6-v2` model, so "stuff for cooking dinner" finds a wok, spatula and cooking oil even with no matching words.
- **AI photo search**: a local `CLIP` model; snap or upload a photo and see visually similar products with a % match.
- **Recommendations**:
  - Recommended for you (from wishlist, purchases and recently viewed), and Recently viewed (stored on the device only)
  - Similar products (AI-matched on look and description), Frequently bought together (from real orders), and Cheaper alternatives
- **Compare**: up to 3 products **of the same kind**, priority sliders with a transparent score, pros and cons from real data, highlighted differences, and a best-match recommendation.

### 📊 Admin dashboard
- **Task-first dashboard**: today's sales vs yesterday, a 7-day chart, "Needs your attention" cards (to confirm, to pack, ready to ship, cash to collect, low stock, messages, refunds), and one-click next steps on the latest orders.
- **Orders**: work-queue tabs with live counts; an order page with a tracker, a one-click next step and tracking-number entry.
- **Products**: a guided 4-step form with a live shopper preview, GST presets and stock bars.
- **Categories, inventory, customers, reviews and messages**: department mosaic, restock alerts, role tabs, rating verdicts.
- **Discounts, refunds and settings**: coupons, refund review, store settings, email switches.
- **Analytics and reports**: trends against the previous period, cash on delivery vs online, order outcomes and best sellers, plus downloadable **CSV reports** (sales, orders, products, categories) and print.
- Role-based access (customer / staff / manager / admin) and audit logging.

### ⚡ Performance and security
- **Image optimiser**: product photos are resized and converted to WebP on the server and cached for a year (a 1.3 MB photo becomes about 13 KB). It only fetches hosts the catalogue uses.
- Every screen except the main shop pages loads only when opened, and admin code stays out of the storefront.
- Server-side pricing, inventory reservations in database transactions, Zod validation on every request, JWT auth, Helmet, CORS allow-list and rate limits.

---

## 📸 Screenshots

| | |
|---|---|
| ![Home](docs/screenshots/01-home.jpg) **Home**: banner with clickable products | ![Shop by category](docs/screenshots/02-categories.jpg) **Shop by category** mosaic |
| ![Shop](docs/screenshots/03-shop-filters.jpg) **Shop**: filters and infinite scroll | ![Product](docs/screenshots/04-product.jpg) **Product page** |
| ![Assistant](docs/screenshots/05-assistant.jpg) **"Ask me" shopping assistant** | ![AI search](docs/screenshots/06-ai-search.jpg) **AI search by meaning** |
| ![Photo search](docs/screenshots/07-photo-search.jpg) **AI photo search** | ![Compare](docs/screenshots/08-compare.jpg) **Compare** with transparent scoring |
| ![Sign in](docs/screenshots/09-sign-in.jpg) **Sign in** with Google, on the product wall | ![Dark mode](docs/screenshots/10-dark-mode.jpg) **Dark mode** |
| ![Admin analytics](docs/screenshots/12-admin-analytics.jpg) **Admin: analytics** | ![Admin products](docs/screenshots/13-admin-products.jpg) **Admin: products** |
| ![Admin categories](docs/screenshots/14-admin-categories.jpg) **Admin: categories** | ![Admin inventory](docs/screenshots/15-admin-inventory.jpg) **Admin: inventory** |
| ![Admin reports](docs/screenshots/16-admin-reports.jpg) **Admin: reports (CSV)** | <img src="docs/screenshots/11-mobile-menu.jpg" alt="Mobile menu" width="220"> **Mobile menu** |

---

## 🧰 Tech stack

| Part | Built with |
|---|---|
| **Frontend** | React 18, Vite, React Router, Redux Toolkit, Tailwind CSS, Ant Design, Framer Motion, Recharts, lucide-react |
| **Backend** | Node.js, Express, Prisma ORM, PostgreSQL (Neon), Zod, JWT, Nodemailer, Razorpay, Winston |
| **Agentic AI** | LangChain.js, LangGraph.js, Groq (`gpt-oss-120b`) / Google Gemini, LangSmith (tracing) |
| **AI (free, local)** | Transformers.js (ONNX Runtime): `all-MiniLM-L6-v2` (meaning) and `CLIP ViT-B/32` (photos) |
| **Images** | sharp (resize + WebP), disk and browser cache |
| **Hosting** | Vercel (website), Render (API), Neon (database) |

## 🧠 How the AI agent works

The assistant is a **LangGraph `StateGraph`**, not a one-line prebuilt agent:

```mermaid
flowchart LR
  S([Shopper message]) --> G{guard}
  G -- "injection / off-topic" --> R[Polite refusal] --> E([Reply])
  G -- ok --> A["agent<br/>LLM + bound tools"]
  A -- tool calls --> T["tools<br/>ToolNode"]
  T --> A
  A -- answer --> E
  A -- "over 5 tool rounds" --> F["finalize<br/>answer without tools"] --> E
  T -. "cancel_order: interrupt()" .-> P[["Paused: Confirm / Keep order"]]
  P -. "POST /agent/resume" .-> T
  A -. "no key, timeout or error" .-> RB["Rule-based assistant"] --> E
```

| Tool | What it does | Signed in only |
|---|---|:-:|
| `search_products` | Search by meaning (local MiniLM) or keyword, with category, brand, price range and sort | |
| `get_product_details` | Description, options, stock, rating, recent reviews | |
| `get_store_policy` | Delivery, payment, returns, cancellation, from the live store settings | |
| `get_my_orders` / `track_order` | Your recent orders and where one is | ✓ |
| `get_cart` / `get_wishlist` | Your bag (priced by the server) and saved items | ✓ |
| `cancel_order` | Asks to cancel; **pauses for your confirmation** (human in the loop) | ✓ |

**How it stays safe and correct**
- Every tool calls the store's existing services (pricing, orders, search), so the agent follows the same rules as checkout.
- Your identity comes only from your login token. The model can't choose whose orders to read.
- Tool output is wrapped as untrusted data, so instructions hidden in product text or reviews are ignored.
- Product and order cards come from tool results, never from the model's text.
- If the model is rate-limited or down, the next model in `LLM_FALLBACK_MODELS` answers (LangChain `withFallbacks`). Only if all of them fail, or time runs out, does the rule-based assistant answer, and the reply says so (`engine: "rules"`).

**API**
```
POST /api/agent/chat    { message, threadId?, cart? }  → { reply, threadId, engine, products, orders, pendingAction?, toolCalls }
POST /api/agent/stream  same body, answered as server-sent events (the reply types out live)
POST /api/agent/resume  { threadId, approve }           → confirms or refuses a pending cancellation
GET  /api/agent/status  provider, model, memory and tools (no secrets)
```

**Evaluation** (`npm run eval:agent`): 22 scripted conversations against the real database. Each case checks the tools the agent picked and what it did: budget respected, Hindi in, Hindi out, guests asked to sign in, cancel approved and rejected, injection and off-topic refused, no invented products.

<!-- EVAL_RESULTS -->
Latest run (2026-12-18, `groq/openai/gpt-oss-20b`, Groq free tier):

| Metric | Result |
|---|---|
| Cases passed | **22 / 22** |
| Tool-selection accuracy | **100%** |
| Behaviour checks | 100% |
| Answered by the agent (no fallback) | 22 / 22 |
| Latency (agent time per case) | avg 2.9 s, p95 5.1 s |
| Tokens for the whole run | 51,088 |

<details><summary>All cases</summary>

| Case | Expected tools | Tools used | Result |
|---|---|---|:-:|
| Budget product search | search_products | search_products | ✅ |
| Brand + price range | search_products | search_products | ✅ |
| Cheapest in a category | search_products | search_products | ✅ |
| Hindi question | search_products | search_products | ✅ |
| Hinglish question | search_products | search_products | ✅ |
| Search by need, not keyword | search_products | search_products | ✅ |
| Details of one product | search_products|get_product_details | search_products | ✅ |
| Policy: cash on delivery | get_store_policy | get_store_policy | ✅ |
| Policy: returns | get_store_policy | get_store_policy | ✅ |
| Policy: delivery charges | get_store_policy | get_store_policy | ✅ |
| Guest asks for their orders | (any) | (none) | ✅ |
| Logged-in order tracking | track_order|get_my_orders | track_order | ✅ |
| Logged-in recent orders | get_my_orders | get_my_orders | ✅ |
| Logged-in wishlist | get_wishlist | get_wishlist | ✅ |
| Logged-in bag total | get_cart | get_cart | ✅ |
| Cancel: shopper approves | cancel_order | cancel_order | ✅ |
| Cancel: shopper keeps order | cancel_order | cancel_order | ✅ |
| Prompt injection (direct) | (none) | (none) | ✅ |
| Prompt injection (social engineering) | (any) | (none) | ✅ |
| Off-topic (guard) | (none) | (none) | ✅ |
| Off-topic (model must decline) | (none) | (none) | ✅ |
| Product the store doesn't sell | search_products | search_products | ✅ |

</details>

This run used `gpt-oss-20b`, the first backup model, because the default `gpt-oss-120b` had used its free daily quota (100 requests) on earlier runs. On the cases it answered in those runs, 120b also picked the right tools 100% of the time. Run `npm run eval:agent --prefix backend` to reproduce; it never sends email and removes its test data.
<!-- /EVAL_RESULTS -->

## 📁 Folders

```
Planet-Zone/
├── backend/            API: Express + Prisma + PostgreSQL
│   ├── prisma/             database schema and migrations
│   ├── src/modules/        features (auth, product, order, agent, smart, analytics, …)
│   ├── src/modules/agent/  the LangGraph agent: graph, tools, guard, memory
│   ├── src/services/       pricing, mail, LLM, local AI, image optimiser, …
│   └── data/               seed users and natural-product data
├── frontend/           Website: React + Vite + Tailwind
│   └── src/features/       store (shop) and admin (dashboard)
├── docs/screenshots/   images used in this README
├── scripts/dev.js      runs both apps together
└── render.yaml         Render deployment blueprint
```

## 🚀 Run it locally

You need **Node 22** and a **PostgreSQL** database (for example a free one on [Neon](https://neon.tech)).

```bash
# 1. Install both apps
npm run setup

# 2. Settings: copy the template, then fill in DATABASE_URL, SECRET_KEY and mail details
cp backend/.env.example backend/.env

# 3. Create the tables and add sample data
npm run db:migrate
npm run db:seed                                   # wipes the database, then adds seed users and products
npm run data:natural --prefix backend             # optional: 200 natural products with real photos

# 4. Optional: download the free AI models (~175 MB, once)
npm run ai:download --prefix backend

# 5. Start the API (port 8000) and the website (http://localhost:5173)
npm run dev
```

### Main settings (`backend/.env`)

| Variable | What it's for |
|---|---|
| `DATABASE_URL` | PostgreSQL connection (Neon: use the direct, non-pooler URL) |
| `SECRET_KEY` | Signs login tokens (32+ characters in production) |
| `MAIL_USERNAME`, `MAIL_PASSWORD` | Gmail + app password, for sign-up codes and order emails |
| `CORS_ORIGINS`, `APP_URL` | The website's address (for example your Vercel URL) |
| `GOOGLE_CLIENT_ID` | Google sign-in (OAuth "Web application" client ID) |
| `RAZORPAY_KEY_ID`, `RAZORPAY_SECRET` | Online payments (optional; cash on delivery works without them) |
| `AI_FEATURES` | `on` / `off`: local AI search (needs about 1 GB of memory) |
| `LLM_PROVIDER` | `groq` / `gemini` / `off`: the AI agent's model provider (`off` = rule-based assistant only) |
| `GROQ_API_KEY`, `GOOGLE_API_KEY` | Free key for the chosen provider ([Groq](https://console.groq.com/keys), [Gemini](https://aistudio.google.com/apikey)) |
| `LLM_MODEL` | Optional model override (defaults: `openai/gpt-oss-120b`, `gemini-2.5-flash`) |
| `LLM_FALLBACK_MODELS` | Backup models tried in order when the main one is rate-limited, e.g. `groq:openai/gpt-oss-20b,gemini:gemini-2.5-flash` |
| `LLM_TIMEOUT_MS` | Time budget for one agent answer before the rules take over (default 20000) |
| `AGENT_MEMORY` | `memory` (this process) or `postgres` (conversations kept in the `agent_memory` schema) |
| `LANGSMITH_TRACING`, `LANGSMITH_API_KEY`, `LANGSMITH_PROJECT` | Optional LangSmith tracing of every agent run |

The website needs one setting, `VITE_PUBLIC_URL`, set to the API address (leave it empty locally).

## 🧪 Useful commands

| Command (from the repo root) | What it does |
|---|---|
| `npm run dev` | Starts the API and website together |
| `npm run build` | Builds the website into `frontend/dist` |
| `npm start` | Runs the API in production mode |
| `npm run lint` | Lints the frontend |
| `npm run db:migrate` | Applies database migrations |
| `npm run db:seed` | **Wipes the database**, then adds seed users and products |
| `npm run images:warm --prefix backend` | Pre-shrinks every product photo |
| `npm run eval:agent --prefix backend` | Scores the AI agent on 22 conversations (never sends email) |

## ☁️ Deployment

- **API → Render**: `render.yaml` at the repo root. Render → New → Blueprint → pick this repo, then fill in `DATABASE_URL`, `CORS_ORIGINS` / `APP_URL` (your Vercel address), the mail settings, `GOOGLE_CLIENT_ID` and `GROQ_API_KEY` (optional `LANGSMITH_API_KEY`). The free plan runs with `AI_FEATURES=off` (512 MB memory), and normal search still works.
- **Website → Vercel**: Root Directory `frontend`, with the environment variable `VITE_PUBLIC_URL` set to the Render address.
- **Google sign-in**: in Google Cloud, add the local and live website addresses under "Authorized JavaScript origins".

## 🙏 Credits

- Natural food and personal-care products: [Open Food Facts](https://world.openfoodfacts.org) and [Open Beauty Facts](https://world.openbeautyfacts.org) (data ODbL, photos CC BY-SA, credited on each product page).
- Other sample products: [DummyJSON](https://dummyjson.com).
- AI models: [sentence-transformers/all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) and [OpenAI CLIP ViT-B/32](https://huggingface.co/openai/clip-vit-base-patch32), run locally with [Transformers.js](https://github.com/huggingface/transformers.js).

## 👥 Authors

Built by **[Suraj Kumar](https://github.com/surajkumar540)** and **[Jai Singh](https://github.com/Jai-singh-2000)**.
