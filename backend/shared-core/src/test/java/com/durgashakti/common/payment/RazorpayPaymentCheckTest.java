package com.durgashakti.common.payment;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class RazorpayPaymentCheckTest {

    private static Map<String, Object> payment(String status, String orderId, Object amountPaise) {
        Map<String, Object> m = new HashMap<>();
        m.put("status", status);
        m.put("order_id", orderId);
        m.put("amount", amountPaise);
        return m;
    }

    @Test
    void capturedPaymentForSameOrderIsAccepted() {
        assertTrue(RazorpayPaymentCheck.isSuccessfulPaymentForOrder(payment("captured", "order_A", 100), "order_A"));
        assertTrue(RazorpayPaymentCheck.isSuccessfulPaymentForOrder(payment("authorized", "order_A", 100), "order_A"));
    }

    @Test
    void paymentFromAnotherOrderIsRejected() {
        assertFalse(RazorpayPaymentCheck.isSuccessfulPaymentForOrder(payment("captured", "order_B", 100), "order_A"));
    }

    @Test
    void failedOrMissingDataIsRejected() {
        assertFalse(RazorpayPaymentCheck.isSuccessfulPaymentForOrder(payment("failed", "order_A", 100), "order_A"));
        assertFalse(RazorpayPaymentCheck.isSuccessfulPaymentForOrder(payment("created", "order_A", 100), "order_A"));
        assertFalse(RazorpayPaymentCheck.isSuccessfulPaymentForOrder(payment("captured", null, 100), "order_A"));
        assertFalse(RazorpayPaymentCheck.isSuccessfulPaymentForOrder(null, "order_A"));
        assertFalse(RazorpayPaymentCheck.isSuccessfulPaymentForOrder(payment("captured", "order_A", 100), null));
        assertFalse(RazorpayPaymentCheck.isSuccessfulPaymentForOrder(payment("captured", "order_A", 100), " "));
    }

    @Test
    void paidAmountComesFromGatewayInRupees() {
        assertEquals(0, new BigDecimal("1.00").compareTo(RazorpayPaymentCheck.paidAmountRupees(payment("captured", "o", 100), "o")));
        assertEquals(0, new BigDecimal("50000.00").compareTo(RazorpayPaymentCheck.paidAmountRupees(payment("captured", "o", 5_000_000L), "o")));
        assertEquals(0, new BigDecimal("12.34").compareTo(RazorpayPaymentCheck.paidAmountRupees(payment("captured", "o", "1234"), "o")));
    }

    @Test
    void paidAmountRejectsInvalidPayments() {
        assertThrows(IllegalArgumentException.class, () -> RazorpayPaymentCheck.paidAmountRupees(payment("captured", "other", 100), "o"));
        assertThrows(IllegalArgumentException.class, () -> RazorpayPaymentCheck.paidAmountRupees(payment("captured", "o", null), "o"));
        assertThrows(IllegalArgumentException.class, () -> RazorpayPaymentCheck.paidAmountRupees(payment("captured", "o", 0), "o"));
        assertThrows(IllegalArgumentException.class, () -> RazorpayPaymentCheck.paidAmountRupees(payment("captured", "o", -5), "o"));
        assertThrows(IllegalArgumentException.class, () -> RazorpayPaymentCheck.paidAmountRupees(payment("captured", "o", "abc"), "o"));
        assertThrows(IllegalArgumentException.class, () -> RazorpayPaymentCheck.paidAmountRupees(payment("captured", "o", "10.5"), "o"));
    }
}
