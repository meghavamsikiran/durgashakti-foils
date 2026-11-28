# Checkout remediation — validation pending

Status: AUDIT IN PROGRESS.

The checkout quantity path parsed a floating-point value and cast it to int before checking available stock. No positive-integer check preceded stock subtraction. Negative quantities reverse the intended arithmetic; fractional quantities are truncated while the original value remains in stored items.

Local patch: OrderQuantity.parse requires an exact positive integer within Java int range. createOrder translates rejection into HTTP 400 and stores the validated integer in the order item. Missing quantity retains the existing default of one. No migration or production change.

Added a dependency-free Java regression harness covering five valid and twelve invalid inputs, including negatives, fractions, nonfinite values, overflow, null, and malformed strings. On 28 November 2026 the Java helper and harness compiled and all 17 cases passed in an isolated Linux container. The harness is not automatically discovered by Maven; this run compiled both sources with annotation processing disabled and invoked OrderQuantityRegression directly. git diff --check passed; this verifies whitespace only. Service/database integration tests remain required. Do not treat the patch as release-ready.

Independent review is incomplete: all three resumed reconnaissance agents returned usage-limit errors. Full security workflow, financial reconciliation, performance and coverage measurements remain incomplete. Payment ownership and payment/order binding leads still require validation and remediation. Rollback: revert the OrderServiceImpl quantity changes and remove the new helper and regression harness; no database rollback is necessary.
