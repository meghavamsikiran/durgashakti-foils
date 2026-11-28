# Analytics and financial integrity

Source: `admin-service/.../AnalyticsServiceImpl.getDashboardSummary` and `order-service/.../OrderServiceImpl.createOrder`. Definitions below are **as implemented**. Nothing was reconciled against production data: there was no database connector this session, and no read-only SQL ran against production. Every "expected vs actual" comparison is therefore **NOT VERIFIED**.

## Order total (createOrder)
```
subtotal  = Σ effective_price × qty        (effective = discount_price if 0 < discount_price < price)
discount  = coupon service result (errors swallowed → 0)
taxable   = max(0, subtotal − discount)
shipping  = 0 if shipping disabled, or free-shipping enabled and taxable ≥ threshold (default 1099)
            else zone charge (pincode prefix → zone) or default (70)
cgst=sgst = round2(taxable × 0.09)
cod       = codCharge setting (default 20) for COD only
total     = round2(taxable + shipping + cgst + sgst + cod)
```
GST is charged on top of the price (prices treated as GST-exclusive) at a flat 18% intra-state split for every pincode. Inter-state IGST is not modelled. Treat this as a tax-compliance question for the business, not a code bug.

## Dashboard metrics

| Metric | Implemented definition | Issues |
|---|---|---|
| total_revenue | Σ `total_amount` where order_status ∈ {processing, placed, confirmed, packaging, shipped, in_transit, out_for_delivery, delivered, return_requested, return_rejected, return_expired} **and** payment_status ∈ {completed, paid, cash on delivery} | ANA-01: full-wallet orders (`paid via wallet`) excluded. ANA-04: COD counted before collection. Includes GST, shipping and COD fee (gross, not net). Refunds are not subtracted for partially returned orders. |
| total_orders | count of orders in range (all statuses) | Includes cancelled and failed orders. |
| revenue_trend | same filter as revenue, grouped by `createdAt.format("MMM dd")` in a TreeMap | ANA-03: alphabetical month order, cross-year collisions, UTC days. |
| best sellers | Σ qty by product name where payment_status ∈ revenue set | Ignores order status. A renamed product splits into two rows. |
| wallet liability | Σ wallets.balance | Correct by definition. It would have been inflated by SEC-02 abuse, if any occurred. |
| date filters | Today / This Month / FY / Last 7 Days computed in IST; custom start/end parsed as 00:00 **UTC** | ANA-02: end date exclusive and 5h30m offset. |

## Required follow-up (needs read-only DB access)
1. Check for top-up abuse (SEC-02). For every `wallet_transactions` row with `source='TOPUP'`, compare `amount` with the captured Razorpay payment amount for `reference_id`. Any TOPUP whose `reference_id` matches an `orders.razorpay_payment_id` was a product payment reused as a top-up.
2. Check for double cancel refunds (SEC-04). Look for orders with more than one `CREDIT/ORDER_REFUND` row for the same `reference_id`, or any credit on an order whose status before cancellation was `refunded` or `return_*`.
3. Check sync abuse (SEC-03). Find orders whose `razorpay_payment_id` is shared with another order or a top-up.
4. Reconcile `total_revenue` with an independent SQL query under the agreed definition, once ANA-01 and ANA-04 are decided.

Example query (read-only), for step 1:
```sql
SELECT wt.reference_id, wt.amount, wt.user_id, wt.created_at
FROM wallet_transactions wt
WHERE wt.source = 'TOPUP'
  AND (wt.reference_id IN (SELECT razorpay_payment_id FROM orders WHERE razorpay_payment_id IS NOT NULL)
       OR wt.reference_id NOT LIKE 'pay_%')
ORDER BY wt.created_at;
```
Amounts must then be compared with the Razorpay dashboard, because the database never stored the paid amount separately.
