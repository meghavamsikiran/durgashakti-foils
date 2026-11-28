package com.durgashakti.order.service;

/** Dependency-free regression harness; run with java after compiling both classes. */
public final class OrderQuantityRegression {
    public static void main(String[] args) {
        for (Object value : new Object[] {1, "2", 3.0, "4.00", Integer.MAX_VALUE}) {
            int actual = OrderQuantity.parse(value);
            if (actual <= 0 || actual != new java.math.BigDecimal(value.toString()).intValueExact()) {
                throw new AssertionError("Valid whole quantity was not preserved");
            }
        }
        for (Object value : new Object[] {0, -1, "-2", 0.5, "1.9", "NaN", "Infinity",
                "2147483648", "999999999999999999999", "", "garbage", null}) {
            try {
                OrderQuantity.parse(value);
            } catch (IllegalArgumentException expected) {
                continue;
            }
            throw new AssertionError("Invalid quantity accepted: " + value);
        }
        System.out.println("PASS: 5 valid and 12 invalid quantity cases");
    }
}
