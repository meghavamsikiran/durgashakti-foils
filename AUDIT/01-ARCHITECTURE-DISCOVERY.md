# Architecture discovery

## What actually runs in production

| Layer | Implementation | Deployed as |
|---|---|---|
| Frontend | React 19 (CRA / react-scripts 5), JavaScript/JSX, 163 source files, Tailwind + Radix, axios | Vercel static build (`vercel.json`) |
| Vercel function | `api/send-email.js` (Node, nodemailer + Resend/Brevo/SendGrid HTTP fallbacks) | Vercel serverless, `/api/send-email` |
| Backend | Spring Boot 3.3.5 / Java 17, Maven multi-module, 184 main classes, ~131 handler mappings | **One** Docker container on Render (free plan, 1 instance, `-Xmx320m`), running `monolith-service` |
| Database | Supabase Postgres (ap-southeast-1), 26 public tables, Hikari pool of 5 | Supabase |
| Integrations | Razorpay (orders, payments, refunds, webhooks), Brevo/SMTP email, Supabase Storage (return images), Google OAuth userinfo, Gemini (AI chat), WhatsApp Cloud API webhook | — |

The "microservices" (`auth`, `user`, `catalog`, `order`, `admin`, `email`, `ai-chat`, `api-gateway`) are **libraries** in production. `CombinedApplication` component-scans `com.durgashakti` under profile `combined`, so:

- every per-service `*SecurityConfig` is `@Profile("!combined")` and inactive; the single `combined/config/SecurityConfig` governs all URLs;
- `api-gateway` routing is not in the request path;
- `spring.main.allow-bean-definition-overriding=true` and duplicate beans (two `AiChatController` files, two `HealthController`s) resolve by override, which can hide conflicts.

## Module responsibilities (production endpoints)

| Module | Main endpoints | Data |
|---|---|---|
| auth | register, login, Google login, me, change/forgot/reset password | users, password_resets, carts |
| user | addresses, wishlist, notifications, **wallet** (top-up, vouchers, admin credit), geolocation | wallets, wallet_transactions, wallet_vouchers |
| catalog | products, categories, public settings, reviews | products, categories, product_reviews |
| order | orders, cart, coupons, Razorpay verify/sync/webhook, returns, self-ship, invoice; schedulers for payment timeout | orders (items as JSONB), coupons, coupon_usage, processed_webhooks |
| admin | admin orders/products/categories/coupons/users/settings/uploads/reviews, analytics, superadmin, contacts, WhatsApp webhook; return scheduler | all of the above, audit_logs, gst_* |
| ai-chat | chat, sessions, escalation | chat_sessions, chat_messages |
| shared-core | entities, JWT filter, invoice PDF, EmailClient, Supabase storage | — |

## Coupling and observations
- All modules share one schema and read or write each other's tables directly: wallet SQL appears in order, admin and user modules; order status logic is duplicated across order and admin modules and the schedulers. Boundaries are logical only.
- Order line items, refunds and return timelines live in JSONB (`orders.items`), so refund/return state cannot be constrained or indexed relationally.
- Money is `BigDecimal` in entities but computed with `double` in order creation, refunds and analytics. Totals are rounded to 2 dp at each step.
- No CI workflow (`.github/` absent). Before this audit there were no automated tests, and the Dockerfile builds with `-DskipTests`.
