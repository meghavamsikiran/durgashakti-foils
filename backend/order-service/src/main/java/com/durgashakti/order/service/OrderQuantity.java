package com.durgashakti.order.service;

import java.math.BigDecimal;

/** Validates quantities before inventory or financial calculations. */
final class OrderQuantity {
    private OrderQuantity() {}

    static int parse(Object value) {
        try {
            int quantity = new BigDecimal(String.valueOf(value)).intValueExact();
            if (quantity <= 0) {
                throw new IllegalArgumentException("Quantity must be a positive integer");
            }
            return quantity;
        } catch (ArithmeticException | NumberFormatException ex) {
            throw new IllegalArgumentException("Quantity must be a positive integer", ex);
        }
    }
}
