import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ShieldCheck, AlertTriangle, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import adminService from '../services/admin.service';

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Checks every refund the app shows as credited or in progress against real evidence:
 * a processed Razorpay refund, a wallet ledger credit, or a recorded UTR/RRN.
 * Lists the customers who may not have received their money.
 */
export default function RefundVerificationPanel() {
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const location = useLocation();
  const base = location.pathname.startsWith('/superadmin') ? '/superadmin' : '/admin';

  const runCheck = async () => {
    setLoading(true);
    try {
      const res = await adminService.getRefundVerification();
      setResult(res?.data || res);
    } catch (err) {
      toast.error(err?.response?.data?.detail || err?.data?.detail || 'Could not check refunds. Try again.');
    } finally {
      setLoading(false);
    }
  };

  const problems = result?.problems || [];

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3" aria-labelledby="refund-check-title">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 id="refund-check-title" className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-primary" /> Refund check
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Finds refunds marked credited or in progress that have no proof the customer was paid.
          </p>
        </div>
        <button
          type="button"
          onClick={runCheck}
          disabled={loading}
          className="h-9 px-4 rounded-lg text-xs font-bold bg-primary text-white hover:opacity-90 disabled:opacity-60 flex items-center gap-2"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Checking…' : result ? 'Check again' : 'Check refunds'}
        </button>
      </div>

      {result && (
        <>
          <p className="text-xs text-slate-600">
            Checked {result.checked_orders} orders. {result.verified_refunds} refunds have proof of payment.{' '}
            {result.problem_count > 0
              ? <strong className="text-red-700">{result.problem_count} need action ({inr(result.amount_at_risk)} not proven paid).</strong>
              : <strong className="text-emerald-700">No problems found.</strong>}
            {result.razorpay_checked === false && (
              <span className="block text-amber-700 mt-1">
                Razorpay could not be reached, so online refunds were not checked against it. Run the check again later.
              </span>
            )}
          </p>

          {problems.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-500 border-b border-slate-200">
                    <th className="py-2 pr-3">Order</th>
                    <th className="py-2 pr-3">Customer</th>
                    <th className="py-2 pr-3">Item</th>
                    <th className="py-2 pr-3 text-right">Amount</th>
                    <th className="py-2 pr-3">Method</th>
                    <th className="py-2">Problem</th>
                  </tr>
                </thead>
                <tbody>
                  {problems.map((p, i) => (
                    <tr key={`${p.order_id}-${i}`} className="border-b border-slate-100 align-top">
                      <td className="py-2 pr-3 font-mono">
                        <Link to={`${base}/orders/${p.order_id}`} className="text-primary hover:underline">
                          {p.order_number || p.order_id?.slice(0, 8)}
                        </Link>
                      </td>
                      <td className="py-2 pr-3">{p.customer || '—'}</td>
                      <td className="py-2 pr-3">{p.product || 'Whole order'}</td>
                      <td className="py-2 pr-3 text-right font-semibold">{inr(p.amount)}</td>
                      <td className="py-2 pr-3">{p.refund_method || p.payment_method || '—'}</td>
                      <td className="py-2 text-red-700">
                        <AlertTriangle className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />
                        {p.issue}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
