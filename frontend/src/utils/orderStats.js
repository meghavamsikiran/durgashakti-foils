// One definition of customer spending stats, shared by the Orders and Payments tabs
// (they previously computed different numbers from the same orders).
// Statuses are compared case-insensitively because older orders were stored in mixed case.

const lower = (v) => String(v || '').trim().toLowerCase();

export const PAID_PAYMENT_STATUSES = ['paid', 'completed', 'success', 'paid via wallet'];
export const UNPAID_PAYMENT_STATUSES = ['pending', 'unpaid', 'processing', 'pending_payment'];
export const CLOSED_ORDER_STATUSES = ['cancelled', 'failed'];
export const DONE_ORDER_STATUSES = ['delivered', 'completed', 'return_rejected', 'return_expired'];

export const isCod = (order) => lower(order.payment_method) === 'cod' || lower(order.payment_status) === 'cash on delivery';

export const isWalletPaid = (order) => {
  const m = lower(order.payment_method);
  return m === 'wallet' || m === 'dsf_wallet' || lower(order.payment_status).includes('wallet');
};

/** "paid" is matched exactly: a substring test would treat "unpaid" as paid. */
export const isPaidPaymentStatus = (status) => PAID_PAYMENT_STATUSES.includes(lower(status));

export const computeOrderStats = (orders = []) => {
  const list = orders || [];
  const amount = (o) => Number(o.total_amount || 0);
  const open = (o) => !CLOSED_ORDER_STATUSES.includes(lower(o.order_status));

  const spentOrders = list.filter((o) => {
    if (!open(o)) return false;
    const pay = lower(o.payment_status);
    if (pay === 'refunded') return false;
    if (isPaidPaymentStatus(pay)) return true;
    // COD money is collected on delivery.
    return isCod(o) && DONE_ORDER_STATUSES.includes(lower(o.order_status));
  });

  const pendingOrders = list.filter((o) => {
    if (!open(o)) return false;
    if (isCod(o)) return !DONE_ORDER_STATUSES.includes(lower(o.order_status)) && lower(o.order_status) !== 'refunded';
    return UNPAID_PAYMENT_STATUSES.includes(lower(o.payment_status));
  });

  return {
    totalSpent: spentOrders.reduce((s, o) => s + amount(o), 0),
    pendingAmount: pendingOrders.reduce((s, o) => s + amount(o), 0),
    doneCount: list.filter((o) => DONE_ORDER_STATUSES.includes(lower(o.order_status))).length,
    // Only money actually returned; pending/failed refunds are shown on each order.
    refundedAmount: list.filter((o) => lower(o.payment_status) === 'refunded').reduce((s, o) => s + amount(o), 0),
    refundPendingAmount: list
      .filter((o) => ['refund_pending', 'refund_failed'].includes(lower(o.payment_status)))
      .reduce((s, o) => s + amount(o), 0),
  };
};
