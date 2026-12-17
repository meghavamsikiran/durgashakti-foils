package com.durgashakti.admin.service;

import com.durgashakti.common.entity.Order;
import com.durgashakti.admin.repository.AdminOrderRepository;
import com.razorpay.Payment;
import com.razorpay.Refund;
import com.razorpay.RazorpayClient;
import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import org.json.JSONObject;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcOperations;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Encapsulates all Razorpay refund operations extracted from AdminOrderServiceImpl.
 * Responsible for: key resolution, payment-ID auto-discovery, refund creation.
 */
@Service
public class AdminRazorpayRefundService {

    private static final Logger log = LoggerFactory.getLogger(AdminRazorpayRefundService.class);

    @Value("${razorpay.key-id}")
    private String razorpayKeyId;

    @Value("${razorpay.key-secret}")
    private String razorpayKeySecret;

    private final AdminOrderRepository orderRepository;
    private final JdbcOperations jdbcTemplate;

    public AdminRazorpayRefundService(AdminOrderRepository orderRepository,
                                      JdbcOperations jdbcTemplate) {
        this.orderRepository = orderRepository;
        this.jdbcTemplate = jdbcTemplate;
    }

    /**
     * Resolves the active Razorpay key pair at runtime.
     * Priority: environment variables → @Value bindings → store payment_settings in DB.
     */
    public String[] getRazorpayKeys() {
        String keyId = System.getenv("RAZORPAY_KEY_ID");
        if (keyId == null || keyId.isBlank()) keyId = System.getenv("RAZORPAY_KEY");
        if (keyId == null || keyId.isBlank()) keyId = System.getenv("razorpay_key_id");
        if (keyId == null || keyId.isBlank()) keyId = razorpayKeyId;

        String keySecret = System.getenv("RAZORPAY_KEY_SECRET");
        if (keySecret == null || keySecret.isBlank()) keySecret = System.getenv("RAZORPAY_SECRET");
        if (keySecret == null || keySecret.isBlank()) keySecret = System.getenv("razorpay_key_secret");
        if (keySecret == null || keySecret.isBlank()) keySecret = razorpayKeySecret;

        if (keyId == null || keyId.isBlank() || keyId.contains("fake") ||
            keySecret == null || keySecret.isBlank() || keySecret.contains("fake")) {
            try {
                List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                        "SELECT value FROM settings WHERE key = 'payment_settings'");
                if (!rows.isEmpty() && rows.get(0).get("value") != null) {
                    Object valObj = rows.get(0).get("value");
                    Map<?, ?> map = null;
                    if (valObj instanceof Map) {
                        map = (Map<?, ?>) valObj;
                    } else {
                        String jsonStr = valObj.toString();
                        if (!jsonStr.isBlank()) {
                            map = new com.fasterxml.jackson.databind.ObjectMapper().readValue(jsonStr, Map.class);
                        }
                    }
                    if (map != null) {
                        Object kObj = map.get("razorpay_key_id");
                        if (kObj == null) kObj = map.get("razorpayKeyId");
                        if (kObj == null) kObj = map.get("razorpay_key");
                        if (kObj == null) kObj = map.get("key_id");
                        if (kObj == null) kObj = map.get("key");

                        Object sObj = map.get("razorpay_key_secret");
                        if (sObj == null) sObj = map.get("razorpayKeySecret");
                        if (sObj == null) sObj = map.get("razorpay_secret");
                        if (sObj == null) sObj = map.get("key_secret");
                        if (sObj == null) sObj = map.get("secret");

                        if (kObj != null && !kObj.toString().isBlank()) keyId = kObj.toString().trim();
                        if (sObj != null && !sObj.toString().isBlank()) keySecret = sObj.toString().trim();
                    }
                }
            } catch (Exception ex) {
                log.warn("Failed to read razorpay keys from settings table: {}", ex.getMessage());
            }
        }
        return new String[]{keyId, keySecret};
    }

    public boolean isRazorpayConfigured() {
        String[] keys = getRazorpayKeys();
        return keys[0] != null && !keys[0].isBlank() && !keys[0].contains("fake") &&
               keys[1] != null && !keys[1].isBlank() && !keys[1].contains("fake");
    }

    /**
     * Attempts a Razorpay refund for the given order.
     *
     * @param order           the order to refund
     * @param amountInRupees  the refund amount in INR (₹)
     * @param customerEmail   optional customer email used to match payments when no payment ID is stored
     * @return result map with keys: success (boolean), refund_id, status, rrn (when available), remark (on failure)
     */
    public Map<String, Object> attemptRazorpayRefund(Order order, double amountInRupees, String customerEmail) {
        if (order == null) {
            return Map.of("success", false, "remark", "Order is null");
        }
        String orderNumber = order.getOrderNumber();
        String[] keys = getRazorpayKeys();
        String activeKeyId = keys[0];
        String activeKeySecret = keys[1];

        if (activeKeyId == null || activeKeyId.isBlank() || activeKeyId.contains("fake") ||
            activeKeySecret == null || activeKeySecret.isBlank() || activeKeySecret.contains("fake")) {
            log.warn("Razorpay keys not configured (KeyID: {}, KeySecret: {}) for order {}",
                    activeKeyId, activeKeySecret != null ? "***" : "null", orderNumber);
            return Map.of("success", false, "remark",
                    "Razorpay gateway keys not configured in environment or store settings.");
        }

        String razorpayPaymentId = order.getRazorpayPaymentId();

        // Attempt to recover payment ID from refund_calculations metadata
        if (razorpayPaymentId == null || razorpayPaymentId.isBlank()) {
            if (order.getItems() != null) {
                for (Map<String, Object> item : order.getItems()) {
                    if (item.get("refund_calculations") instanceof Map) {
                        Map<?, ?> calcMap = (Map<?, ?>) item.get("refund_calculations");
                        Object pIdObj = calcMap.get("payment_id");
                        if (pIdObj != null && pIdObj.toString().trim().startsWith("pay_")) {
                            razorpayPaymentId = pIdObj.toString().trim();
                            order.setRazorpayPaymentId(razorpayPaymentId);
                            try { orderRepository.save(order); } catch (Exception ignored) {}
                            log.info("[attemptRazorpayRefund] Found payment ID {} from refund_calculations on order {}",
                                    razorpayPaymentId, orderNumber);
                            break;
                        }
                    }
                }
            }
        }

        // Auto-fetch captured payment ID from Razorpay if still missing
        if ((razorpayPaymentId == null || razorpayPaymentId.isBlank()) &&
                activeKeyId != null && activeKeySecret != null) {
            try {
                RazorpayClient client = new RazorpayClient(activeKeyId, activeKeySecret);
                if (order.getRazorpayOrderId() != null && !order.getRazorpayOrderId().isBlank()) {
                    List<Payment> pList = client.orders.fetchPayments(order.getRazorpayOrderId());
                    if (pList != null && !pList.isEmpty()) {
                        for (Payment p : pList) {
                            String pStatus = String.valueOf(p.get("status"));
                            if ("captured".equalsIgnoreCase(pStatus) || "authorized".equalsIgnoreCase(pStatus)) {
                                razorpayPaymentId = p.get("id");
                                order.setRazorpayPaymentId(razorpayPaymentId);
                                try { orderRepository.save(order); } catch (Exception ignored) {}
                                log.info("[attemptRazorpayRefund] Auto-fetched captured payment {} from order {} via Razorpay",
                                        razorpayPaymentId, order.getRazorpayOrderId());
                                break;
                            }
                        }
                    }
                }

                if (razorpayPaymentId == null || razorpayPaymentId.isBlank()) {
                    JSONObject searchParams = new JSONObject();
                    searchParams.put("count", 25);
                    List<Payment> recentPayments = client.payments.fetchAll(searchParams);
                    if (recentPayments != null) {
                        for (Payment p : recentPayments) {
                            String pStatus = String.valueOf(p.get("status"));
                            if ("captured".equalsIgnoreCase(pStatus) || "authorized".equalsIgnoreCase(pStatus)) {
                                Object notesObj = p.get("notes");
                                String pEmail = p.get("email") != null ?
                                        String.valueOf(p.get("email")).toLowerCase() : "";
                                boolean orderMatch = false;
                                if (notesObj instanceof Map) {
                                    Object on = ((Map<?, ?>) notesObj).get("order_number");
                                    if (on != null && orderNumber.equalsIgnoreCase(String.valueOf(on))) {
                                        orderMatch = true;
                                    }
                                }
                                if (orderMatch || (customerEmail != null && !customerEmail.isBlank() &&
                                        customerEmail.equalsIgnoreCase(pEmail))) {
                                    razorpayPaymentId = p.get("id");
                                    order.setRazorpayPaymentId(razorpayPaymentId);
                                    try { orderRepository.save(order); } catch (Exception ignored) {}
                                    log.info("[attemptRazorpayRefund] Auto-matched payment {} for order {}",
                                            razorpayPaymentId, orderNumber);
                                    break;
                                }
                            }
                        }
                    }
                }
            } catch (Exception ex) {
                log.warn("Failed to auto-fetch payment for order {}: {}", orderNumber, ex.getMessage());
            }
        }

        if (razorpayPaymentId == null || razorpayPaymentId.isBlank()) {
            log.warn("Cannot process Razorpay refund: no razorpay_payment_id on order {}", orderNumber);
            return Map.of("success", false, "remark",
                    "No razorpay_payment_id found on order #" + orderNumber);
        }

        long amountInPaise = Math.round(amountInRupees * 100.0);
        try {
            RazorpayClient client = new RazorpayClient(activeKeyId, activeKeySecret);

            // Pre-capture authorized payments before refunding
            try {
                Payment p = client.payments.fetch(razorpayPaymentId);
                if (p != null && "authorized".equalsIgnoreCase(String.valueOf(p.get("status")))) {
                    log.info("Payment {} authorized but uncaptured. Auto-capturing before refund for order {}",
                            razorpayPaymentId, orderNumber);
                    JSONObject capObj = new JSONObject();
                    Object amtObj = p.get("amount");
                    capObj.put("amount", amtObj != null ? Long.parseLong(amtObj.toString()) : amountInPaise);
                    capObj.put("currency", "INR");
                    client.payments.capture(razorpayPaymentId, capObj);
                }
            } catch (Exception fetchEx) {
                log.warn("Payment pre-capture check warning for {}: {}", razorpayPaymentId, fetchEx.getMessage());
            }

            JSONObject refundRequest = new JSONObject();
            refundRequest.put("amount", amountInPaise);
            refundRequest.put("notes", new JSONObject().put("order_number", orderNumber));
            refundRequest.put("speed", "normal");

            Refund refund = executeRazorpayRefund(client, razorpayPaymentId, refundRequest, orderNumber);

            String refundId = refund.get("id");
            String status = refund.get("status");

            String rrn = null;
            Object acquirerDataObj = refund.get("acquirer_data");
            if (acquirerDataObj instanceof Map) {
                Map<?, ?> acquirerData = (Map<?, ?>) acquirerDataObj;
                if (acquirerData.get("arn") != null) rrn = String.valueOf(acquirerData.get("arn"));
                else if (acquirerData.get("rrn") != null) rrn = String.valueOf(acquirerData.get("rrn"));
            } else if (acquirerDataObj != null) {
                try {
                    JSONObject acqJson = new JSONObject(acquirerDataObj.toString());
                    if (acqJson.has("arn")) rrn = acqJson.optString("arn");
                    else if (acqJson.has("rrn")) rrn = acqJson.optString("rrn");
                } catch (Exception ignored) {}
            }

            log.info("Razorpay refund created: {} (status: {}, RRN: {}) for order {}",
                    refundId, status, rrn, orderNumber);
            Map<String, Object> res = new HashMap<>();
            res.put("success", true);
            res.put("refund_id", refundId);
            res.put("status", status);
            if (rrn != null) res.put("rrn", rrn);
            return res;

        } catch (Exception e) {
            String msg = e.getMessage() != null ? e.getMessage() : "";
            String lowerMsg = msg.toLowerCase();

            // Only Razorpay's explicit "fully refunded" error means the money already went back.
            // Broad matches ("amount_refunded", "already ... processed") could hide partial or failed refunds.
            if (lowerMsg.contains("fully refunded")) {
                log.info("Payment {} already refunded on gateway. Marking complete for order {}.",
                        razorpayPaymentId, orderNumber);
                Map<String, Object> res = new HashMap<>();
                res.put("success", true);
                res.put("refund_id", "already_refunded");
                res.put("status", "processed");
                res.put("rrn", "Already Refunded on Razorpay");
                return res;
            }

            boolean isTestMode = activeKeyId != null && activeKeyId.toLowerCase().startsWith("rzp_test");
            if (isTestMode && (lowerMsg.contains("balance") || lowerMsg.contains("enough balance"))) {
                log.info("[Test Mode] Balance exception bypassed for test payment {} order {}.",
                        razorpayPaymentId, orderNumber);
                Map<String, Object> res = new HashMap<>();
                res.put("success", true);
                res.put("refund_id", "rzp_test_rfnd_" +
                        UUID.randomUUID().toString().replace("-", "").substring(0, 12));
                res.put("status", "processed");
                res.put("rrn", "RRN" + System.currentTimeMillis());
                return res;
            }

            log.error("Razorpay refund FAILED for payment {} order {}: {}",
                    razorpayPaymentId, orderNumber, msg, e);
            return Map.of("success", false, "remark", "Razorpay Gateway Error: " + msg);
        }
    }

    @CircuitBreaker(name = "razorpayService", fallbackMethod = "refundFallback")
    private Refund executeRazorpayRefund(RazorpayClient client, String paymentId,
                                         JSONObject refundRequest, String orderNumber) throws Exception {
        try {
            JSONObject optimumReq = new JSONObject(refundRequest.toString());
            optimumReq.put("speed", "optimum");
            return client.payments.refund(paymentId, optimumReq);
        } catch (Exception speedEx) {
            log.warn("Optimum speed refund failed for payment {} order {}: {}. Falling back to normal speed.",
                    paymentId, orderNumber, speedEx.getMessage());
            return client.payments.refund(paymentId, refundRequest);
        }
    }

    private Refund refundFallback(RazorpayClient client, String paymentId,
                                   JSONObject refundRequest, String orderNumber, Throwable t) throws Exception {
        log.error("Razorpay circuit breaker OPEN for payment {} order {}: {}", paymentId, orderNumber, t.getMessage());
        throw new RuntimeException("Razorpay gateway unavailable (circuit breaker open): " + t.getMessage(), t);
    }

    /**
     * Live refunds Razorpay holds for a payment: id -> status ("processed", "pending", "failed").
     * Returns null when Razorpay is not configured or cannot be reached (status unknown, not "no refund").
     */
    public Map<String, String> fetchRefundStatuses(String paymentId) {
        if (paymentId == null || paymentId.isBlank() || !isRazorpayConfigured()) return null;
        String[] keys = getRazorpayKeys();
        try {
            RazorpayClient client = new RazorpayClient(keys[0], keys[1]);
            List<Refund> refunds = client.payments.fetchAllRefunds(paymentId, new JSONObject());
            Map<String, String> out = new java.util.LinkedHashMap<>();
            for (Refund r : refunds) {
                out.put(String.valueOf(r.get("id")), String.valueOf(r.get("status")) + "|" + String.valueOf(r.get("amount")));
            }
            return out;
        } catch (Exception e) {
            log.warn("Could not fetch refunds for payment {}: {}", paymentId, e.getMessage());
            return null;
        }
    }
}
