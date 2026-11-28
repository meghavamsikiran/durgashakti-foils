# Testing and coverage

## Before this audit
There were no automated tests in any backend module and no test dependency in any `pom.xml`. There is no CI. The frontend has no tests beyond the CRA default.

## Now
62 JUnit 5 / Mockito tests across 4 modules. All pass with `mvn -B package` (Maven 3.8.8, Temurin 17, Docker).

JaCoCo, measured on 28 Nov 2026 (line / branch / method):

| Module | Line | Branch | Method |
|---|---:|---:|---:|
| order-service | 8.4% | 7.4% | 16.9% |
| ai-chat-service | 2.3% | 2.3% | 6.9% |
| shared-core | 1.1% | 5.2% | 0.3% |
| user-service | 0.8% | 3.0% | 2.1% |
| auth, catalog, admin, email, monolith, gateway | 0% | 0% | 0% |

New security-critical classes: `RazorpayPaymentCheck` 18/18 lines and 24/24 branches; `OrderCancellationPolicy` 2/2 and 4/4; `OrderQuantity` 6/6 and 2/2.

## The 95% target
**Not met and not reachable in this session.** The codebase is about 184 classes. Large handlers such as `OrderServiceImpl` (1.6k lines) and `AdminOrderServiceImpl` (1.7k lines) mix HTTP calls, JDBC and HTML email construction, so they need refactoring or a Testcontainers Postgres harness before meaningful coverage is possible. Priority order for further tests:
1. Wallet top-up and redeem against a Testcontainers Postgres with Razorpay mocked (concurrency of the new locks).
2. `SecurityConfig` MockMvc tests: customer → `/api/admin/**`, `/api/superadmin/**`, `/api/email/send`.
3. Admin refund paths in `AdminOrderServiceImpl` (wallet and Razorpay refunds, double-refund guards).
4. Analytics with fixed datasets (date boundaries, ANA-01 to ANA-04).
5. Frontend: checkout and payment flows (Playwright).

## Not run
Frontend build, frontend lint, `npm audit`, integration or E2E tests, and load tests were not run in this session.
