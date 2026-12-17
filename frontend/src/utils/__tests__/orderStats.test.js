import { describe, it, expect } from 'vitest';
import { computeOrderStats, isPaidPaymentStatus, isWalletPaid } from '../orderStats';

const order = (overrides) => ({ total_amount: 100, payment_method: 'online', payment_status: 'paid', order_status: 'confirmed', ...overrides });

describe('isPaidPaymentStatus', () => {
  it('treats only real paid statuses as paid', () => {
    expect(isPaidPaymentStatus('paid')).toBe(true);
    expect(isPaidPaymentStatus('Paid')).toBe(true);
    expect(isPaidPaymentStatus('paid via wallet')).toBe(true);
    expect(isPaidPaymentStatus('completed')).toBe(true);
  });

  it('does not treat "unpaid" as paid (old substring bug)', () => {
    expect(isPaidPaymentStatus('unpaid')).toBe(false);
    expect(isPaidPaymentStatus('pending')).toBe(false);
    expect(isPaidPaymentStatus('')).toBe(false);
  });
});

describe('isWalletPaid', () => {
  it('detects wallet orders by method or status', () => {
    expect(isWalletPaid({ payment_method: 'wallet' })).toBe(true);
    expect(isWalletPaid({ payment_method: 'online', payment_status: 'paid via wallet' })).toBe(true);
    expect(isWalletPaid({ payment_method: 'online', payment_status: 'paid' })).toBe(false);
  });
});

describe('computeOrderStats', () => {
  it('counts wallet-paid and delivered COD orders as spent, ignores cancelled and refunded', () => {
    const stats = computeOrderStats([
      order({ total_amount: 10 }),
      order({ total_amount: 20, payment_method: 'wallet', payment_status: 'paid via wallet', order_status: 'placed' }),
      order({ total_amount: 30, payment_method: 'cod', payment_status: 'Cash On Delivery', order_status: 'DELIVERED' }),
      order({ total_amount: 40, order_status: 'cancelled', payment_status: 'failed' }),
      order({ total_amount: 50, order_status: 'refunded', payment_status: 'refunded' }),
    ]);
    expect(stats.totalSpent).toBe(60);
    expect(stats.refundedAmount).toBe(50);
  });

  it('keeps pending refunds out of the refunded total', () => {
    const stats = computeOrderStats([
      order({ total_amount: 7, order_status: 'return_approved', payment_status: 'refund_pending' }),
      order({ total_amount: 3, order_status: 'return_approved', payment_status: 'refund_failed' }),
    ]);
    expect(stats.refundedAmount).toBe(0);
    expect(stats.refundPendingAmount).toBe(10);
  });

  it('counts undelivered COD and unpaid online orders as pending', () => {
    const stats = computeOrderStats([
      order({ total_amount: 5, payment_method: 'cod', payment_status: 'Cash On Delivery', order_status: 'packaging' }),
      order({ total_amount: 8, payment_status: 'pending', order_status: 'processing' }),
      order({ total_amount: 99, payment_status: 'pending', order_status: 'cancelled' }),
    ]);
    expect(stats.pendingAmount).toBe(13);
  });

  it('counts done orders case-insensitively', () => {
    const stats = computeOrderStats([
      order({ order_status: 'DELIVERED' }),
      order({ order_status: 'delivered' }),
      order({ order_status: 'RETURN_REJECTED' }),
      order({ order_status: 'shipped' }),
    ]);
    expect(stats.doneCount).toBe(3);
  });

  it('handles empty input', () => {
    expect(computeOrderStats(undefined)).toMatchObject({ totalSpent: 0, pendingAmount: 0, doneCount: 0, refundedAmount: 0 });
  });
});
