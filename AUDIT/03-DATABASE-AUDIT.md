# Database audit (partial)

There was no database connector in this session. Catalog facts come from the 21 Nov checkpoint (`AUDIT-CHECKPOINT-2026-11-21.md`); everything else is from JPA entities and SQL in the code.

## Verified from code
- The schema is managed by Hibernate `ddl-auto=update` in production (OPS-02). There is no migration tool, no versioned migrations, and no rollback scripts.
- `wallets.user_id` is unique (entity index). `wallet_vouchers.code` is unique. `wallet_transactions.reference_id` is indexed but **not** unique, so top-up idempotency relied on a check-then-insert. The new advisory lock closes the race; a unique partial index would add a database-level guarantee once existing data is checked for duplicates.
- Order items, refunds and return timelines live in `orders.items` JSONB. Quantities, prices and refund amounts there have no constraints.
- There is no `CHECK (balance >= 0)` on wallets and no `CHECK (stock_quantity >= 0)` on products. Stock non-negativity depends on application checks under `findByIdWithLock`.
- Multi-step flows (order + stock + wallet + coupon) run in one `@Transactional`, and wallet and stock rows are locked. Exception: wallet credit/debit errors inside cancel and timeout are caught and logged; Postgres then aborts the transaction, so the outcome is a rollback with a 500 rather than a partial write.

## Recommended additive changes (not applied; existing data must be checked first)
```sql
-- check first
SELECT reference_id, count(*) FROM wallet_transactions
 WHERE source='TOPUP' GROUP BY 1 HAVING count(*)>1;
SELECT count(*) FROM wallets  WHERE balance < 0;
SELECT count(*) FROM products WHERE stock_quantity < 0;
-- then, if clean
CREATE UNIQUE INDEX CONCURRENTLY ux_wallet_tx_topup_ref ON wallet_transactions(reference_id) WHERE source='TOPUP';
ALTER TABLE wallets  ADD CONSTRAINT wallets_balance_nonneg CHECK (balance >= 0) NOT VALID;
ALTER TABLE products ADD CONSTRAINT products_stock_nonneg  CHECK (stock_quantity >= 0) NOT VALID;
```
`NOT VALID` makes the check apply to new writes only. Run `VALIDATE CONSTRAINT` once the data has been confirmed clean. Rollback is `DROP INDEX` or `DROP CONSTRAINT`.

## Not done
Index usage, `EXPLAIN ANALYZE`, orphan-record checks, grants, storage-bucket policies.
