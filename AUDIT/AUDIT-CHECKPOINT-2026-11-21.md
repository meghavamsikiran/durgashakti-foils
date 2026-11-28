# Audit checkpoint — 21 November 2026

Status: AUDIT IN PROGRESS. This is an incomplete discovery pass, not a security clearance or production-readiness report.

Repository: durgashakti-foils, commit ec4cea99a79ef632f4d24388afa8047a76db1c80. Application source unchanged. Three reconnaissance agents stopped at a usage limit before completing their reports. No complete coverage ledger, independent finding verification, fixes, builds, tests, coverage measurement or performance benchmarks have completed. No prior compatible audit ledger was found.

## Verified provider observations

- Supabase reports the named project ACTIVE_HEALTHY, PostgreSQL 17.6.1.121, in ap-southeast-1.
- Its public schema inventory contains 26 tables, all with RLS enabled. The security advisor reports no policies on these tables. This is not evidence of public data exposure; effective roles, grants and backend access still require inspection.
- Supabase reports anon and authenticated EXECUTE advisories for public.rls_auto_enable(), a SECURITY DEFINER function. The function body, return type and actual callability must be checked before classifying this as a vulnerability. No invocation was attempted. Provider guidance: https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable
- Render reports a Docker service rooted at backend, on the free plan, one instance, automatic deployment from main. Its healthCheckPath is empty, whereas repository render.yaml specifies /api/health. This is a verified configuration discrepancy; the actual consequence is untested.
- Vercel denied deployment-history access with HTTP 403 because the connection lacks the project's team grant. An authorization link was generated for the user; no permission was granted by the agent.

## Preliminary source observations

React JavaScript/JSX frontend and Maven/Spring Boot backend modules. Docker packages the combined monolith runner. Gateway controls therefore need comparison with the combined runner. Payment ownership, payment-to-order binding, quantities, and duplicate email handlers were flagged during partial reconnaissance; none is counted here as a validated vulnerability.

## Remaining work

Complete reconnaissance and endpoint inventory, seed the coverage ledger, conduct security and functional review with independent validation, inspect database constraints and privileges, reconcile financial and analytics definitions, implement verified fixes, and run isolated regression tests. Produce the 13 requested substantive AUDIT documents as evidence becomes available. All latency and coverage metrics remain NOT MEASURED. No production data, configuration, inventory, payments or deployments were changed.

## Additional verified observations

Render deployment history reports the live deployment at the same commit as the local repository, ec4cea99a79ef632f4d24388afa8047a76db1c80. This establishes source correspondence, not runtime correctness.

A read-only Supabase catalog query shows public.rls_auto_enable returns event_trigger and fixes search_path to pg_catalog. Its body enables RLS on newly created public tables. The advisor warning alone must not be treated as an ordinary callable RPC vulnerability; event-trigger context and permissions must be considered. No function was invoked and no database state was changed.
