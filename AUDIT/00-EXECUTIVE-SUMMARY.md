# Executive summary — Durgashakti Foils audit, 28 Nov 2026

**Final status: AUDIT COMPLETE — REMEDIATION REQUIRED.** Coverage of the brief is partial; the gaps are listed below.

## What was inspected
- One repository, with the frontend (React 19, 163 files), a Vercel function, and a Spring Boot backend (10 Maven modules, 184 classes, ~131 handlers).
- The backend runs in production as **one monolith container** on Render.
- Reviewed in depth: security config, JWT, order/payment/wallet/refund/cancel flows, chat authorization, email relays, analytics definitions, deployment files, and secrets in git history.
- Supabase catalog facts come from the 21 Nov checkpoint.

## Headline findings
1. **CRITICAL — production database password in public git history (SEC-01).** Rotate now. This is the owner's action; nothing was changed in production.
2. **CRITICAL — wallet top-up minted money (SEC-02).** The credited amount came from the client; a ₹1 payment could credit ₹50,000, and product-order payments could be reused as top-ups. **Fixed in code.** Past abuse is not yet ruled out.
3. **HIGH — payment sync accepted any captured payment for any order (SEC-03).** Fixed.
4. **HIGH — customers could cancel refunded or returned orders for a second wallet refund and a stock restore (SEC-04).** Fixed.
5. **HIGH — open email relays.** Backend endpoint fixed (SEC-06). Vercel function still open (SEC-05).
6. **HIGH — payment checks fail open if Razorpay keys are missing (SEC-07).** Verify the production env.
7. **Analytics:** wallet-paid orders are excluded from revenue, custom date ranges drop the end date and use UTC, and COD counts as revenue before collection (ANA-01 to ANA-04). These were not changed, because they are financial definitions that need sign-off.

## Counts (`08-BUG-REGISTER.md`)

| Severity | Total | Fixed | Open |
|---|---:|---:|---:|
| Critical | 2 | 1 | 1 |
| High | 6 | 4 | 2 |
| Medium | 15 | 3 (+1 partial) | 11 |
| Low | 9 | 0 | 9 |

## Changes made
Eight code fixes and test infrastructure (`09-FIXES-IMPLEMENTED.md`). There are no migrations, no production configuration changes, and nothing was deployed or committed. The backend builds, and **62/62 tests pass**.

## Not done / not measured
- Performance: all metrics **NOT MEASURED**.
- Coverage: 0–8.4% per module; 95% not reached.
- No live database reconciliation, no frontend build or audit run, no E2E tests, no staging verification of the fixes.
- The Vercel deployment history was not accessible (403, from the earlier checkpoint).
