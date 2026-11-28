# Architecture recommendations

Each item is supported by evidence in `01`, `08` or `05`. None of them is implemented beyond what `09` lists.

1. **Be honest about the monolith.** Production is a single JVM with a shared schema. Drop the unused per-service security configs and the gateway, or keep them clearly marked as non-production. Two security models invite drift: the per-service configs differ from the combined one. Do not split into real services; the evidence (one free instance, one shared schema) does not justify it.
2. **One money module.** Order totals, refund shares, wallet debits and credits and the timeout/cancel refund logic are re-implemented in `OrderServiceImpl`, `AdminOrderServiceImpl`, `PaymentTimeoutScheduler` and `WalletController`, with `double` arithmetic. Extract a `Money`/`OrderPricing` and a `WalletLedger` service (BigDecimal, single locking discipline), then route all callers through them.
3. **Explicit order and payment state machine.** Status strings are free text and are compared in several places (`placed` vs `confirmed` after payment, `paid via wallet`, `wallet partial (pending ₹x)`). Defining the allowed transitions centrally would fix BUG-02, BUG-03 and ANA-01 together.
4. **Fail closed on payment configuration.** Mock mode should require an explicit `razorpay.mock-enabled=true` flag and refuse to start under the production profile (SEC-07).
5. **Migrations.** Replace `ddl-auto=update` and the `@PostConstruct` data migration with Flyway, baselined on the current schema.
6. **Webhooks as the source of truth for payment state**, with client verify/sync as accelerators only, bound to the order (done for sync).
7. **CI.** A GitHub Actions workflow running `mvn verify` (now meaningful) and `npm run build` on pull requests to `main`. Render currently auto-deploys `main` with no gate.
