# Rollback and recovery

## Code changes in this audit
All changes are application code and test scaffolding. There is **no schema or data change**, so rollback is a code revert followed by a redeploy:
- `git revert <commit>` on `main`. Render auto-deploys `main`. Alternatively, use Render "Rollback" to the previous deploy (`ec4cea9`).
- No database rollback is needed. New wallet top-up orders carry a `notes.user_id` on Razorpay. That is harmless after a revert, because the old code ignores notes.

## Behavioural changes to watch after deploy
| Change | Symptom if wrong | Signal |
|---|---|---|
| Top-up amount from Razorpay | Legitimate top-ups rejected with "could not be verified" | Logs: `Wallet topup payment check failed` |
| Top-up receipt/user binding | "Payment is not a wallet top-up payment" | Logs: `Wallet topup rejected` |
| Sync binding | Paid orders stay pending until webhook or timeout reconciles them | Logs: `Ignoring payment … not a successful payment` |
| Cancel allow-list | Customers get 400 when cancelling in states the business wants to allow | 400s on `/orders/*/cancel` |
| `/api/email/**` admin-only | Any external caller of the backend email endpoint gets 401/403 | None in repo; check Render env `EMAIL_SERVICE_URL` |

## SEC-01 credential rotation (owner action)
1. Supabase → Project Settings → Database → reset the database password.
2. Update `DB_PASS`/`DB_PASSWORD` on Render, then redeploy.
3. Review Supabase logs for connections from unknown IPs since June 2026.
4. Optionally purge the history (`git filter-repo`) and force-push. That needs coordination and does not replace rotation.
