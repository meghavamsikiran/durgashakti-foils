package com.durgashakti.common.payment;

import java.math.BigDecimal;
import java.util.Map;

/**
 * Server-side checks that a Razorpay payment entity (as fetched from the Razorpay API)
 * really pays for the Razorpay order we expect. A client-supplied payment ID must never
 * be trusted on its own: any captured payment on the merchant account would otherwise
 * be accepted for any order or wallet top-up.
 */
public final class RazorpayPaymentCheck {

    private RazorpayPaymentCheck() {}

    /** True when the payment is captured/authorized and belongs to {@code expectedRazorpayOrderId}. */
    public static boolean isSuccessfulPaymentForOrder(Map<String, Object> payment, String expectedRazorpayOrderId) {
        if (payment == null || expectedRazorpayOrderId == null || expectedRazorpayOrderId.isBlank()) {
            return false;
        }
        String status = String.valueOf(payment.get("status"));
        boolean succeeded = "captured".equalsIgnoreCase(status) || "authorized".equalsIgnoreCase(status);
        Object orderId = payment.get("order_id");
        return succeeded && orderId != null && expectedRazorpayOrderId.equals(String.valueOf(orderId));
    }

    /**
     * Returns the amount actually paid, in rupees, for a payment that belongs to
     * {@code expectedRazorpayOrderId}. Throws {@link IllegalArgumentException} when the
     * payment is not successful, belongs to another order, or has no valid amount.
     */
    public static BigDecimal paidAmountRupees(Map<String, Object> payment, String expectedRazorpayOrderId) {
        if (!isSuccessfulPaymentForOrder(payment, expectedRazorpayOrderId)) {
            throw new IllegalArgumentException("Payment is not a successful payment for this order");
        }
        Object amount = payment.get("amount");
        if (amount == null) {
            throw new IllegalArgumentException("Payment amount missing");
        }
        BigDecimal paise;
        try {
            paise = new BigDecimal(String.valueOf(amount));
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException("Payment amount invalid", e);
        }
        if (paise.signum() <= 0 || paise.stripTrailingZeros().scale() > 0) {
            throw new IllegalArgumentException("Payment amount invalid");
        }
        return paise.movePointLeft(2);
    }
}
