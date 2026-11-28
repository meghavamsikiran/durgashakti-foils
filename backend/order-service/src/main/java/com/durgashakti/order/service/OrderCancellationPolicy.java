package com.durgashakti.order.service;

import java.util.Locale;
import java.util.Set;

/**
 * Order states from which a customer may cancel their own order.
 * Only states before dispatch qualify. Cancelling restores stock and refunds wallet
 * debits, so allowing it after delivery, return or refund would restore stock for goods
 * the customer holds and could refund the same wallet payment twice.
 */
final class OrderCancellationPolicy {

    private static final Set<String> CUSTOMER_CANCELLABLE = Set.of(
            "pending", "pending_payment", "processing", "placed", "confirmed", "packed", "packaging"
    );

    private OrderCancellationPolicy() {}

    static boolean isCustomerCancellable(String orderStatus) {
        return orderStatus != null && CUSTOMER_CANCELLABLE.contains(orderStatus.trim().toLowerCase(Locale.ROOT));
    }
}
