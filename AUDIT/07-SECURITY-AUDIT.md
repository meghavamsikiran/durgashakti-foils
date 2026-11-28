# Security audit

The finding list, IDs and status are in `08-BUG-REGISTER.md`. This file records scope, method and the areas checked that produced no finding.

## Method

Manual source review of the production entry point (`monolith-service`, which component-scans every module under the `combined` profile, so the per-service `SecurityConfig`s are inactive). Covered: URL authorization rules, JWT filter, every order/payment/wallet/chat/email handler, and git-history secret scanning (pattern counts only; no secret value was printed, used or tested). There was no dynamic testing against production.

## Authentication
- BCrypt password hashing. HS256 JWT with a ≥32-byte secret enforced at startup. 30-minute access tokens. `createRefreshToken` exists but is never called, so refresh-token misuse is not reachable.
- Open: SEC-11 (OTP reset counter and no rate limiting), SEC-12 (Google token audience), SEC-13 (no revocation), SEC-14 (enumeration).
- **Verify:** the production `JWT_SECRET` must differ from every value in git history. Several JWT_SECRET assignments appear in history. Most are dev defaults or placeholders; two in Python files could not be classified without printing them. If production uses any committed value, anyone can mint SUPER_ADMIN tokens.

## Authorization (customer/admin/superadmin)
- `/api/superadmin/**` requires SUPER_ADMIN. `/api/admin/**` and `/api/analytics/**` require ADMIN or SUPER_ADMIN. Finer checks use `@PreAuthorize(hasAuthority('view_…'))` from JWT `permissions`.
- Customer resources (`orders`, `cart`, `addresses`, `wallet`, `returns`, `self-ship`, `invoice`) are scoped by `findByIdAndUserId(…, principal)`. No IDOR was found there.
- IDOR found and fixed: chat sessions (SEC-08).
- `PUT /api/auth/me` writes into the `permissions` map, but only the `profile_pic` key with a string value. The JWT filter grants authorities only for `Boolean.TRUE` values, so this is **not** a privilege-escalation path.

## Payments
- Razorpay order amounts are computed server-side. Client prices are ignored (product price is re-read under a row lock).
- Webhooks are HMAC-verified (non-constant-time compare, low risk) and de-duplicated in `processed_webhooks`.
- Fixed: SEC-02, SEC-03. Open: SEC-07 (fail-open mock mode), BUG-03.

## Secrets
- SEC-01: a production database password is in public git history. **Rotate it.** Rewriting history does not undo the exposure.
- The `rzp_live_` key **ID** appears in history; key IDs are public by design. The `sk_live_` hits are placeholders. The `AIzaSy…` hits are in committed Lighthouse reports and are probably the public Maps/browser key; check that it is referrer-restricted.
- The frontend only reads `REACT_APP_BACKEND_URL`, `REACT_APP_GOOGLE_CLIENT_ID`, `REACT_APP_RAZORPAY_KEY_ID` and maintenance flags. No server secret is bundled.

## Supabase
From the 21 Nov checkpoint: 26 public tables, all with RLS enabled and no policies. The backend connects as a privileged Postgres role, so RLS is not the enforcement layer; the anon/authenticated PostgREST roles get no rows. This session did not re-inspect grants or storage buckets because there was no database connector.

## CORS / headers
The allow-list covers localhost plus two Vercel hosts, with credentials enabled and every header allowed. That is acceptable for Bearer-token auth. No security headers (HSTS, CSP) are configured in `vercel.json`. Recommended, not changed.
