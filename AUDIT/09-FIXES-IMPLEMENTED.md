# Fixes implemented (working tree, not committed, not deployed)

All changes are code-only. There are no migrations, no environment changes and no production data changes.

| Finding | Files | Change |
|---|---|---|
| SEC-02 | `user-service/.../WalletController.java` | Live mode now fetches the Razorpay **order** and requires a `wal_` receipt (product orders use `OD-…`). If a `user_id` note is present it must match the caller; new top-up orders carry that note. The credited amount is the captured/authorized payment amount from Razorpay, not the request value (a mismatch is logged). Credits for the same payment ID are serialised with `pg_advisory_xact_lock`, and the wallet row is locked `FOR UPDATE`. |
| SEC-03 | `order-service/.../OrderServiceImpl.java`, `PaymentServiceImpl.java` | Sync only accepts a payment whose `order_id` equals the order's `razorpay_order_id`. A foreign payment ID is ignored and the order's own payment is looked up instead. The order-number lookup uses `findByOrderNumber` instead of `findAll()`. Mock mode returns `order_id` so local development still works. |
| SEC-04 | `OrderCancellationPolicy.java` (new), `OrderServiceImpl.cancelOrder` | Customer cancellation is allowed only in `pending, pending_payment, processing, placed, confirmed, packed, packaging`. The UI already offered Cancel only for `pending/pending_payment/processing`, so no UI flow loses functionality. |
| SEC-06 | `monolith-service/.../SecurityConfig.java` | `/api/email/**` requires ADMIN/SUPER_ADMIN. In-process mail uses SMTP/Brevo directly. The HTTP fallback never sent a token, so it already got 401; no flow regresses. The frontend has no caller. |
| SEC-08 | `ai-chat-service/.../AiChatController.java` | Session access: admins can open any session. Otherwise owner-only for owned sessions; for owner-less sessions the guest token is required even when logged in (the frontend already sends it). New sessions stay open. |
| SEC-09 | `monolith-service/.../HealthController.java` | The self-healing terminate is limited to the app's own role and transactions idle for more than 5 minutes. |
| SEC-10 | `WalletController.redeemVoucher` | `SELECT … FOR UPDATE` on the voucher and wallet rows before the read-modify-write. |
| BUG-01 | `OrderQuantity.java`, `OrderServiceImpl.createOrder` | Quantity must be an exact positive int. Otherwise 400 before stock changes. (From the 26 Nov session, now covered by JUnit.) |
| Test infra | `backend/pom.xml` | Adds `spring-boot-starter-test` (test scope only, not in the runtime jar) and the JaCoCo report. The Dockerfile still builds with `-DskipTests`. |

## Verification

`mvn -B package` in `maven:3.8.8-eclipse-temurin-17` (the same image as the Dockerfile builder): **BUILD SUCCESS, 62 tests, 0 failures**.

| Test class | Tests | Covers |
|---|---|---|
| `RazorpayPaymentCheckTest` | 5 | Payment/order binding, amount conversion, invalid amounts |
| `OrderServiceImplTest` | 8 | Foreign payment rejected, fallback to own payment, valid payment, no cross-user order-number lookup, refunded/return orders not cancellable, COD cancel restores stock, negative quantity leaves stock untouched |
| `OrderRulesTest` | 40 | Cancellable-state matrix, quantity parsing |
| `WalletTopUpBindingTest` | 4 | Product-order payment rejected as top-up, other user's top-up rejected, legacy top-up accepted |
| `ChatSessionAccessTest` | 5 | Owner/admin/guest-token rules |

**Not verified:**
- The top-up path against the real Razorpay API: `orders.fetch` / `payments.fetch` field names follow the SDK already used in `PaymentServiceImpl`.
- `SecurityConfig` matcher behaviour in a running app.
- Postgres advisory-lock and `FOR UPDATE` behaviour under real concurrency.

All three need a staging run with Razorpay test keys before release.
