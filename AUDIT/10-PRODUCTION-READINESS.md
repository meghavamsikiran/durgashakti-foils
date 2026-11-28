# Production readiness

| Area | State |
|---|---|
| Build | Backend `mvn package` passes in the Dockerfile's builder image. Frontend build was not run this session (frontend unchanged). |
| Tests | 62 passing. Coverage far below target (`06`). |
| Security | 1 CRITICAL open (SEC-01, owner action). 1 CRITICAL fixed (SEC-02). HIGH: 4 fixed (SEC-03, SEC-04, SEC-06, BUG-01), 2 open (SEC-05, SEC-07). |
| Deploy pipeline | Render auto-deploys `main` with no CI gate. The Dockerfile skips tests. |
| Monitoring | Logs only (Render). No error tracking, no alerting on payment or webhook failures. Recommended minimum: alert on log lines `Failed to process Razorpay webhook`, `Wallet topup payment check failed`, and on 5xx rate. |
| Health check | Render health path is empty, so a crashed JVM is not restarted on health (OPS-01). |

## Release checklist for this change set
1. [ ] Rotate the DB password (SEC-01). Independent of this release; do it first.
2. [ ] Confirm the Render env has real Razorpay keys and webhook secret (SEC-07), and a JWT secret that is not in git history.
3. [ ] Deploy to a preview/staging backend with Razorpay **test** keys. Run: wallet top-up (₹1), online order pay, sync after a closed tab, COD order and cancel, chat as guest then logged in.
4. [ ] Merge to `main` (Render deploys). Watch the log signals in `11` for 24 h.
5. [ ] Run the read-only reconciliation queries in `02`.
