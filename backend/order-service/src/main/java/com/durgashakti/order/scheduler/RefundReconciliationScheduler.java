package com.durgashakti.order.scheduler;

import com.durgashakti.order.service.OrderService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Bank refunds are asynchronous: Razorpay first accepts a refund ("pending") and only later marks it
 * "processed" or "failed". Previously the status was only re-checked when the customer opened the order,
 * so refunds could sit as "initiated" (or be shown as credited) indefinitely. This job re-checks all
 * pending refunds every 30 minutes; the Razorpay refund.* webhooks update them sooner when configured.
 */
@Component
public class RefundReconciliationScheduler {

    private static final Logger log = LoggerFactory.getLogger(RefundReconciliationScheduler.class);

    private final OrderService orderService;

    public RefundReconciliationScheduler(OrderService orderService) {
        this.orderService = orderService;
    }

    @Scheduled(fixedDelayString = "${refunds.reconcile.interval-ms:1800000}", initialDelay = 120000)
    public void reconcile() {
        try {
            int updated = orderService.reconcilePendingRefunds();
            if (updated > 0) {
                log.info("[RefundReconciliation] Updated refund status on {} order(s)", updated);
            }
        } catch (Exception e) {
            log.error("[RefundReconciliation] Run failed", e);
        }
    }
}
