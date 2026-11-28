# Bug and vulnerability register

Audit date: 28 November 2026. Source: commit `ec4cea9` plus the working-tree fixes listed in `09-FIXES-IMPLEMENTED.md`.

**Confirmed** means the defect follows directly from the code path cited; it has not been exploited or reproduced against production. **Open** means no code change was made. Severity and priority follow the definitions in the audit brief.

| ID | Sev | Pri | Area | Finding | Status |
|---|---|---|---|---|---|
| SEC-01 | CRITICAL | HOTFIX | Secrets | Production Supabase Postgres URL with password committed in test files (commits `6260bcd`…`d5517f4`, June 2026). The GitHub repository is public. | **Open – rotation needed** |
| SEC-02 | CRITICAL | HOTFIX | Wallet | Wallet top-up credited the `amount` from the request body. The signature check covers only order ID and payment ID, so paying ₹1 let a user claim up to ₹50,000. A payment for a product order could also be used as a top-up. | **Fixed** |
| SEC-03 | HIGH | P1 | Payments | `POST /api/payment/razorpay/sync` marked an order paid using any captured payment ID the client sent, without checking which Razorpay order the payment belonged to. | **Fixed** |
| SEC-04 | HIGH | P1 | Orders | Customers could cancel orders in any state except cancelled, shipped or delivered. Cancelling a `refunded` or `return_*` wallet order credited the wallet debit a second time and restored stock for goods the customer already had. | **Fixed** |
| SEC-05 | HIGH | P1 | Email | The Vercel function `api/send-email.js` has no authentication. Anyone can send arbitrary HTML from the store's verified sender to any address (phishing relay). CORS does not stop non-browser callers. | **Open – decision needed** |
| SEC-06 | HIGH | P1 | Email | Backend `POST /api/email/send` accepted any logged-in customer, making it an arbitrary-recipient relay. | **Fixed** (admin-only) |
| SEC-07 | HIGH | P1 | Payments | Payment checks fail open. If `RAZORPAY_KEY_ID` is unset or contains "fake"/"dummy", signature, webhook and top-up checks all pass. The production environment was not inspected. | **Open – verify env** |
| BUG-01 | HIGH | P1 | Checkout | Quantity was parsed as a double and cast to int. Negative quantities increased stock and lowered order totals; fractions were truncated. | **Fixed** (earlier session; now JUnit-tested) |
| SEC-08 | MEDIUM | P2 | Chat | Any logged-in user could read, close, reopen or claim any chat session, including other customers' chat logs. | **Fixed** |
| SEC-09 | MEDIUM | P2 | Reliability | The unauthenticated `GET /api/health` terminated every `idle in transaction` backend, including in-flight requests (createOrder waits on Razorpay inside its transaction) and other clients' sessions. | **Fixed** |
| SEC-10 | MEDIUM | P2 | Wallet | Voucher redemption and wallet credit used unlocked read-modify-write. Concurrent requests could redeem a voucher twice or overwrite a concurrent order debit. | **Fixed** (row locks) |
| SEC-11 | MEDIUM | P2 | Auth | Requesting a new password-reset OTP resets the failed-attempt counter. There is no rate limit on login, forgot-password or reset, so OTP brute force is bounded only by email volume. | Open |
| SEC-16 | MEDIUM | P2 | Webhooks | The WhatsApp webhook POST does not verify `X-Hub-Signature-256`. Forged events make the business send WhatsApp replies to arbitrary numbers. | Open |
| SEC-17 | MEDIUM | P2 | RBAC | Any `ADMIN` (not only super admin) can credit unlimited wallet balance and create vouchers. No granular permission and no audit-log entry. | Open – business decision |
| BUG-02 | MEDIUM | P2 | Orders | Wallet-partial orders (`payment_method=wallet`, pending balance) never time out, because the scheduler only selects `online`/`pending`. Stock and wallet funds stay held. If such an order is switched to online, the wallet portion is never refunded on timeout. | Open |
| BUG-03 | MEDIUM | P2 | Payments | verify, sync and webhook confirm an order even after the timeout job cancelled it and restored its stock, which can oversell. They also set different statuses (`confirmed` vs `placed`). | Open – needs business rule |
| ANA-01 | MEDIUM | P2 | Analytics | Orders paid fully by wallet (`paid via wallet`) are excluded from total revenue, revenue trend and category revenue. | Open – definition decision |
| ANA-02 | MEDIUM | P2 | Analytics | Custom range dates are parsed as 00:00 **UTC**. The end date is therefore exclusive (the whole last day is dropped), and the boundaries are 5h30m off IST. | Open |
| ANA-04 | MEDIUM | P3 | Analytics | COD orders count as revenue from placement, before cash is collected. | Open – definition decision |
| PERF-01 | MEDIUM | P2 | Performance | The analytics dashboard loads every order, product and user into memory on each request. Payment sync used `findAll()` over all orders (fixed). | Partly fixed |
| SEC-12 | MEDIUM | P3 | Auth | Google login accepts any Google access token (no audience/`azp` check), so a token issued to another app can sign in. | Open |
| SEC-13 | MEDIUM | P3 | Auth | Role and permissions are trusted from the JWT for its lifetime. Deactivated or demoted users keep access for up to 30 minutes. No revocation. | Open |
| OPS-02 | MEDIUM | P3 | DB | Production runs `ddl-auto=update`, and a `@PostConstruct` runs `UPDATE orders …` on every startup. Schema changes happen implicitly on deploy. | Open |
| PERF-02 | LOW | P3 | Performance | Razorpay order creation is an HTTP call inside the createOrder DB transaction while product rows are locked. | Open |
| ANA-03 | LOW | P3 | Analytics | Revenue trend is keyed `"MMM dd"` in a TreeMap: months sort alphabetically, years collide, and days are UTC. | Open |
| BUG-04 | LOW | P3 | Coupons | Coupon validation errors at order placement are swallowed; the order is placed at full price without telling the customer. | Open |
| BUG-05 | LOW | P3 | Coupons | Each coupon-usage row records the total discount, so multi-coupon orders are double counted. | Open |
| BUG-06 | LOW | P3 | Payments | `create-for-order` stores a fabricated `order_mock_…` ID in production when the Razorpay call fails. | Open |
| SEC-14 | LOW | P3 | Auth | Login and forgot-password reveal whether an account exists. | Open |
| SEC-15 | LOW | P3 | Logging | The full Google userinfo body (email, name) and full WhatsApp payloads are logged at INFO. | Open |
| SEC-18 | LOW | P4 | Email | User-controlled name, return reason and address are concatenated unescaped into HTML emails. | Open |
| OPS-01 | LOW | P3 | Deploy | Render health-check path is empty while `render.yaml` sets `/api/health` (2026-11-21 checkpoint). | Open |

## Evidence pointers

- SEC-02: `user-service/.../WalletController.java` `topUpWallet`: `amount = BigDecimal.valueOf(amountVal)` from body; signature via `Utils.verifyPaymentSignature` (order_id|payment_id only).
- SEC-03: `order-service/.../OrderServiceImpl.java` `syncRazorpayPayment`: `fetchPayment(req.getRazorpayPaymentId())`, then only `status` was checked.
- SEC-04: `OrderServiceImpl.cancelOrder` status block-list; wallet refund reads the original `DEBIT` row each time.
- SEC-07: `PaymentServiceImpl.isFakeKey` → `verifySignature`/`verifyWebhookSignature` return `true`; `WalletController.isLiveRazorpay` gates verification.
- SEC-01: `git log --all -G 'postgres(ql)?://…'` → `tests/test_payment_e2e.py`, `tests/test_razorpay_adversarial.py`, `backend/tests/test_payment_adversarial.py`. The value was not used or tested. `api.github.com/repos/<owner>/durgashakti-foils` returned 200 unauthenticated.
