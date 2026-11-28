# Remaining risks

Ordered by urgency. IDs refer to `08-BUG-REGISTER.md`.

| Risk | Why still open | Needs |
|---|---|---|
| SEC-01 public DB password | Rotation is a production credential change | Owner rotates now; check DB access logs |
| SEC-02 historical abuse | Fix prevents new abuse; past top-ups not reconciled | Read-only reconciliation (`02`, step 1) |
| Production `JWT_SECRET` may equal a committed value | Not inspected (Render env) | Owner confirms, rotates if in doubt (logs everyone out) |
| SEC-07 fail-open payment mock mode | Production env vars not inspected | Confirm real `RAZORPAY_KEY_ID/SECRET/WEBHOOK_SECRET` on Render; then make mock mode opt-in |
| SEC-05 open Vercel email relay | Possible hidden caller via env `EMAIL_SERVICE_URL` | Decide: delete `api/send-email.js` or require a shared secret header |
| SEC-11 OTP brute force / no rate limits | Needs design (bucket per email and IP) | P2 change |
| SEC-16 unsigned WhatsApp webhook | Needs Meta app secret in env | P2 change |
| SEC-17 any admin can mint wallet money | Business policy | Decide: super-admin only and audit log |
| BUG-02/03, ANA-01–04 | Change financial or business behaviour | Business definitions, then fix with tests |
| Fixes unverified in a running stack | No staging run with Razorpay test keys | Staging smoke test before release |
| Coverage 0–8% per module | See `06` | Continued test investment |
