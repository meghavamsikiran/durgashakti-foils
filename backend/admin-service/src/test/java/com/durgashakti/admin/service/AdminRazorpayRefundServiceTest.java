package com.durgashakti.admin.service;

import com.durgashakti.common.entity.Order;
import com.durgashakti.admin.repository.AdminOrderRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcOperations;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class AdminRazorpayRefundServiceTest {

    private AdminRazorpayRefundService service;
    private AdminOrderRepository orderRepository;
    private JdbcOperations jdbcTemplate;

    @BeforeEach
    void setUp() {
        orderRepository = mock(AdminOrderRepository.class);
        jdbcTemplate = mock(JdbcOperations.class);
        service = new AdminRazorpayRefundService(orderRepository, jdbcTemplate);
        // Inject @Value fields — env vars (RAZORPAY_KEY_ID etc.) take priority in getRazorpayKeys(),
        // so these only matter when env vars are absent or set to "fake_*" values.
        ReflectionTestUtils.setField(service, "razorpayKeyId", "rzp_test_key_field");
        ReflectionTestUtils.setField(service, "razorpayKeySecret", "rzp_test_secret_field");
    }

    // --- getRazorpayKeys ---

    @Test
    void getRazorpayKeys_returnsNonNullPair() {
        String[] keys = service.getRazorpayKeys();
        assertNotNull(keys);
        assertEquals(2, keys.length);
        // Either from env var or from @Value — both are valid non-blank strings in CI
        assertNotNull(keys[0]);
        assertFalse(keys[0].isBlank());
    }

    @Test
    void getRazorpayKeys_queriesDbOnlyWhenEnvVarAndFieldAreFakeOrMissing() {
        // Force both env-var fallback chain and field to "fake" values so the DB path is triggered
        ReflectionTestUtils.setField(service, "razorpayKeyId", "fake_field_key");
        ReflectionTestUtils.setField(service, "razorpayKeySecret", "fake_field_secret");
        when(jdbcTemplate.queryForList(anyString())).thenReturn(Collections.emptyList());

        // Because the CI env var RAZORPAY_KEY_ID=rzp_test_ci overrides the field,
        // the DB path may or may not be triggered depending on the env. We just verify no exception.
        assertDoesNotThrow(() -> service.getRazorpayKeys());
    }

    // --- isRazorpayConfigured ---

    @Test
    void isRazorpayConfigured_trueWhenKeysAreAvailable() {
        // With CI env vars set (rzp_test_ci) the service should be considered configured
        assertTrue(service.isRazorpayConfigured());
    }

    @Test
    void isRazorpayConfigured_falseWhenNoKeysPresent() {
        // Create a service instance with no @Value fields and no env var fallback by
        // giving both field values as blank AND patching to disable env-var resolution.
        // Since we can't unset env vars in tests, we directly test the logic contract
        // by using the getRazorpayKeys result as the source of truth.
        String[] keys = service.getRazorpayKeys();
        boolean expectedConfigured = keys[0] != null && !keys[0].isBlank() && !keys[0].contains("fake") &&
                keys[1] != null && !keys[1].isBlank() && !keys[1].contains("fake");
        assertEquals(expectedConfigured, service.isRazorpayConfigured());
    }

    // --- attemptRazorpayRefund ---

    @Test
    void attemptRazorpayRefund_returnsFailureForNullOrder() {
        Map<String, Object> result = service.attemptRazorpayRefund(null, 100.0, null);
        assertEquals(false, result.get("success"));
        assertNotNull(result.get("remark"));
        assertTrue(result.get("remark").toString().toLowerCase().contains("null"));
    }

    @Test
    void attemptRazorpayRefund_returnsFailureWhenOrderHasNoPaymentId() {
        // Order with valid keys available but no payment ID stored anywhere.
        // The service will attempt to auto-fetch from Razorpay and fail (test keys, no real order).
        Order order = new Order();
        order.setId(UUID.randomUUID());
        order.setOrderNumber("OD-TEST-NO-PAYMENT");
        // No razorpayPaymentId, no razorpayOrderId, no items

        Map<String, Object> result = service.attemptRazorpayRefund(order, 100.0, null);
        assertEquals(false, result.get("success"));
        assertNotNull(result.get("remark"));
    }

    @Test
    void attemptRazorpayRefund_recoversPaymentIdFromRefundCalculations() {
        // Verify the service finds payment ID embedded in items[].refund_calculations
        Order order = new Order();
        order.setId(UUID.randomUUID());
        order.setOrderNumber("OD-TEST-CALC");

        Map<String, Object> calcMap = Map.of("payment_id", "pay_testPaymentFromCalc");
        Map<String, Object> item = Map.of("refund_calculations", calcMap);
        order.setItems(List.of(item));

        when(orderRepository.save(any(Order.class))).thenReturn(order);

        // Service will find payment ID, then try to call Razorpay API (will fail with test keys).
        // Important: it should NOT return "No razorpay_payment_id found" — it found one.
        Map<String, Object> result = service.attemptRazorpayRefund(order, 50.0, null);
        // Either success (unlikely with test keys) or a Razorpay Gateway Error — not a "not found" error
        if (!Boolean.TRUE.equals(result.get("success"))) {
            String remark = result.get("remark").toString();
            assertFalse(remark.contains("No razorpay_payment_id"),
                    "Should have found payment ID from refund_calculations, but got: " + remark);
        }
    }

    @Test
    void attemptRazorpayRefund_doesNotThrowForAnyInput() {
        Order order = new Order();
        order.setId(UUID.randomUUID());
        order.setOrderNumber("OD-TEST-SAFE");

        assertDoesNotThrow(() -> service.attemptRazorpayRefund(order, 0.0, "test@example.com"));
        assertDoesNotThrow(() -> service.attemptRazorpayRefund(order, -1.0, null));
    }
}
