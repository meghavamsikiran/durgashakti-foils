package com.durgashakti.order.service;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

import static org.junit.jupiter.api.Assertions.*;

class OrderRulesTest {

    @ParameterizedTest
    @ValueSource(strings = {"pending", "pending_payment", "processing", "placed", "confirmed", "packed", "packaging", "PLACED", " confirmed "})
    void preDispatchOrdersAreCancellable(String status) {
        assertTrue(OrderCancellationPolicy.isCustomerCancellable(status));
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", "shipped", "in_transit", "out_for_delivery", "delivered", "cancelled", "failed",
            "return_requested", "return_approved", "return_rejected", "return_expired", "returned", "refunded"})
    void dispatchedReturnedOrClosedOrdersAreNotCancellable(String status) {
        assertFalse(OrderCancellationPolicy.isCustomerCancellable(status));
    }

    @ParameterizedTest
    @ValueSource(strings = {"1", "2", "3.0", "4.00", "2147483647"})
    void wholePositiveQuantitiesAreAccepted(String value) {
        assertEquals(new java.math.BigDecimal(value).intValueExact(), OrderQuantity.parse(value));
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"0", "-1", "0.5", "1.9", "NaN", "Infinity", "2147483648", "999999999999999999999", "", "garbage"})
    void invalidQuantitiesAreRejected(String value) {
        assertThrows(IllegalArgumentException.class, () -> OrderQuantity.parse(value));
    }

    @org.junit.jupiter.api.Test
    void numericQuantityTypesAreAccepted() {
        assertEquals(3, OrderQuantity.parse(3));
        assertEquals(3, OrderQuantity.parse(3.0));
        assertThrows(IllegalArgumentException.class, () -> OrderQuantity.parse(-3));
        assertThrows(IllegalArgumentException.class, () -> OrderQuantity.parse(2.5));
    }
}
