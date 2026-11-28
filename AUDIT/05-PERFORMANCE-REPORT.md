# Performance report

**No measurements were taken.** Every latency, Web Vitals, bundle-size, query-time and resource metric is **NOT MEASURED**. Benchmarking a single free-tier Render instance that serves live customers was not appropriate without approval.

## Code-level bottlenecks (evidence: source)

| ID | Where | Issue | Effect as data grows |
|---|---|---|---|
| PERF-01 | `AnalyticsServiceImpl.getDashboardSummary` | `findAll()` on orders, products and users each request, then in-memory filtering. Orders include large JSONB items. | Linear memory and time with total orders, on a 320 MB heap. Likely the first OOM risk. |
| PERF-01b | `OrderServiceImpl.syncRazorpayPayment` | `findAll()` to look up by order number | **Fixed:** now `findByOrderNumber`. |
| PERF-02 | `OrderServiceImpl.createOrder` | Razorpay HTTP call inside the DB transaction while product rows are locked | Concurrent checkouts of the same product serialise behind a network call. Pool of 5 connections. |
| PERF-03 | `PaymentTimeoutScheduler` | One Razorpay API call per expired order every minute, inside one transaction | A backlog holds locks and a connection for N × RTT. |
| PERF-04 | `spring.main.lazy-initialization=true` | First request per controller pays bean init | Cold-start latency on first checkout after a deploy or spin-up. |

## Recommended measurements before optimising
Frontend: Lighthouse/Web Vitals on Home, Shop, Product and Checkout, plus `npm run build` bundle sizes. Backend: p50/p95 for `/api/products`, `/api/orders` POST and `/api/admin/analytics` from Render metrics. Database: `pg_stat_statements` top queries in Supabase.
