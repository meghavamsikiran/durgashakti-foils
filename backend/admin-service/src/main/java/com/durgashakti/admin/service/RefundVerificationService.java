package com.durgashakti.admin.service;

import com.durgashakti.admin.repository.AdminOrderRepository;
import com.durgashakti.common.entity.Order;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.*;

/**
 * Checks every refund the system shows as credited (or as initiated) against real evidence:
 *  - online orders: a Razorpay refund for the payment whose live status is "processed"
 *  - wallet refunds: a wallet CREDIT for the order that was not reverted afterwards
 *  - manual refunds: a recorded bank/UPI payment reference
 * Anything without evidence is returned so the store can pay those customers.
 */
@Service
public class RefundVerificationService {

    private static final Set<String> SHOWN_AS_CREDITED_ITEM = Set.of("REFUND_COMPLETED");
    private static final Set<String> IN_FLIGHT_ITEM = Set.of("REFUND_PENDING", "REFUND_INITIATED", "REFUND_FAILED");

    private final AdminOrderRepository orderRepository;
    private final AdminRazorpayRefundService razorpay;
    private final JdbcTemplate jdbcTemplate;

    public RefundVerificationService(AdminOrderRepository orderRepository, AdminRazorpayRefundService razorpay,
                                     JdbcTemplate jdbcTemplate) {
        this.orderRepository = orderRepository;
        this.razorpay = razorpay;
        this.jdbcTemplate = jdbcTemplate;
    }

    @SuppressWarnings("unchecked")
    public Map<String, Object> verify() {
        List<Map<String, Object>> problems = new ArrayList<>();
        int checked = 0, verified = 0;
        boolean gatewayReachable = razorpay.isRazorpayConfigured();

        for (Order o : orderRepository.findAll()) {
            String pay = lower(o.getPaymentStatus());
            String method = lower(o.getPaymentMethod());
            boolean wallet = method.equals("wallet") || method.equals("dsf_wallet") || pay.contains("wallet");
            List<Map<String, Object>> items = o.getItems() != null ? o.getItems() : List.of();

            List<Map<String, Object>> refundItems = new ArrayList<>();
            for (Map<String, Object> it : items) {
                String rs = String.valueOf(it.get("return_status"));
                if (SHOWN_AS_CREDITED_ITEM.contains(rs) || IN_FLIGHT_ITEM.contains(rs)) refundItems.add(it);
            }
            boolean orderSaysRefunded = pay.equals("refunded");
            if (refundItems.isEmpty() && !orderSaysRefunded && !pay.equals("refund_pending") && !pay.equals("refund_failed")) continue;
            checked++;

            Map<String, String> liveRefunds = null;
            if (!wallet && o.getRazorpayPaymentId() != null && gatewayReachable) {
                liveRefunds = razorpay.fetchRefundStatuses(o.getRazorpayPaymentId());
            }
            BigDecimal walletNet = wallet || refundItems.stream().anyMatch(i -> "wallet".equals(calc(i).get("refund_method")))
                    ? walletRefundNet(o.getOrderNumber()) : BigDecimal.ZERO;

            if (refundItems.isEmpty()) {
                // Order-level refund (cancellation): no item records, so check money directly.
                double amt = o.getTotalAmount() != null ? o.getTotalAmount().doubleValue() : 0;
                String issue = null;
                if (wallet) {
                    if (orderSaysRefunded && walletNet.doubleValue() + 0.005 < amt) issue = "Shown as refunded but no wallet credit for this order";
                } else if (orderSaysRefunded && !hasNote(o, "UTR/RRN")) {
                    if (liveRefunds == null) issue = gatewayReachable ? "Shown as refunded; no Razorpay payment to check" : "Shown as refunded; Razorpay not reachable to confirm";
                    else if (!anyProcessed(liveRefunds)) issue = "Shown as refunded but Razorpay has no processed refund for this payment";
                }
                if (pay.equals("refund_failed") || pay.equals("refund_pending")) issue = "Refund " + pay.replace("refund_", "") + " - customer has not been paid yet";
                if (issue != null) problems.add(row(o, null, amt, wallet ? "wallet" : "razorpay", issue)); else verified++;
                continue;
            }

            for (Map<String, Object> it : refundItems) {
                Map<String, Object> c = calc(it);
                String rs = String.valueOf(it.get("return_status"));
                String rm = c.get("refund_method") != null ? String.valueOf(c.get("refund_method")) : "";
                String refundId = c.get("refund_id") != null ? String.valueOf(c.get("refund_id")) : "";
                double amt = num(c.get("refundable_amount"));
                String issue = null;

                if (IN_FLIGHT_ITEM.contains(rs)) {
                    issue = "REFUND_FAILED".equals(rs) ? "Refund failed - customer has not been paid" : "Refund not confirmed yet (" + rs + ")";
                } else if (rm.equals("manual")) {
                    if (c.get("manual_reference") == null && c.get("rrn") == null) issue = "Marked paid manually with no payment reference";
                } else if (rm.equals("wallet")) {
                    if (walletNet.doubleValue() + 0.005 < amt) issue = "Shown as credited to wallet but the wallet credit is missing or was reverted";
                } else if (refundId.isEmpty() || refundId.equals("already_refunded") || refundId.startsWith("rzp_test_")) {
                    issue = "Shown as credited with no real Razorpay refund id (" + (refundId.isEmpty() ? "none" : refundId) + ")";
                } else if (liveRefunds == null) {
                    if (!gatewayReachable) issue = "Razorpay not reachable to confirm refund " + refundId;
                } else {
                    String live = liveRefunds.get(refundId);
                    if (live == null) issue = "Refund " + refundId + " not found on Razorpay for this payment";
                    else if (!live.startsWith("processed")) issue = "Shown as credited but Razorpay refund " + refundId + " is " + live.split("\\|")[0];
                }
                if (issue != null) problems.add(row(o, String.valueOf(it.get("product_name")), amt, rm.isEmpty() ? "unknown" : rm, issue));
                else verified++;
            }
        }

        double owed = problems.stream().mapToDouble(p -> ((Number) p.get("amount")).doubleValue()).sum();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("checked_orders", checked);
        out.put("verified_refunds", verified);
        out.put("problem_count", problems.size());
        out.put("amount_at_risk", Math.round(owed * 100.0) / 100.0);
        out.put("razorpay_checked", gatewayReachable);
        out.put("problems", problems);
        return out;
    }

    private BigDecimal walletRefundNet(String orderNumber) {
        try {
            BigDecimal v = jdbcTemplate.queryForObject(
                    "SELECT COALESCE(SUM(CASE WHEN type = 'CREDIT' AND source IN ('ORDER_REFUND','RETURN_REFUND') THEN amount " +
                    "WHEN type = 'DEBIT' AND source = 'REFUND_REVERT' THEN -amount ELSE 0 END), 0) " +
                    "FROM wallet_transactions WHERE reference_id = ? AND status = 'SUCCESS'", BigDecimal.class, orderNumber);
            return v != null ? v : BigDecimal.ZERO;
        } catch (Exception e) {
            return BigDecimal.ZERO;
        }
    }

    private static boolean anyProcessed(Map<String, String> live) {
        return live.values().stream().anyMatch(v -> v.startsWith("processed"));
    }

    private static boolean hasNote(Order o, String marker) {
        return o.getAdminMessage() != null && o.getAdminMessage().contains(marker);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> calc(Map<String, Object> item) {
        Object c = item.get("refund_calculations");
        return c instanceof Map ? (Map<String, Object>) c : Map.of();
    }

    private static Map<String, Object> row(Order o, String product, double amount, String method, String issue) {
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("order_id", String.valueOf(o.getId()));
        r.put("order_number", o.getOrderNumber());
        r.put("customer", o.getCustomerName());
        r.put("product", product);
        r.put("amount", Math.round(amount * 100.0) / 100.0);
        r.put("payment_method", o.getPaymentMethod());
        r.put("refund_method", method);
        r.put("order_payment_status", o.getPaymentStatus());
        r.put("last_updated", o.getUpdatedAt() != null ? o.getUpdatedAt().toString() : null);
        r.put("issue", issue);
        return r;
    }

    private static String lower(String s) { return s == null ? "" : s.trim().toLowerCase(Locale.ROOT); }

    private static double num(Object o) {
        if (o instanceof Number n) return n.doubleValue();
        try { return o == null ? 0 : Double.parseDouble(o.toString()); } catch (NumberFormatException e) { return 0; }
    }
}
