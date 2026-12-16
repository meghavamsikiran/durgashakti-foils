package com.durgashakti.order.service;

import com.durgashakti.common.entity.Order;
import com.durgashakti.common.entity.Product;
import com.durgashakti.common.exception.ApiException;
import com.durgashakti.common.service.InvoiceService;
import com.durgashakti.common.util.EmailClient;
import com.durgashakti.common.util.SupabaseStorageService;
import com.durgashakti.order.dto.OrderCreateRequest;
import com.durgashakti.order.dto.RazorpaySyncRequest;
import com.durgashakti.order.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcOperations;

import java.math.BigDecimal;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class OrderServiceImplTest {

    private OrderServiceRepository orderRepository;
    private OrderProductRepository productRepository;
    private PaymentService paymentService;
    private JdbcOperations jdbcTemplate;
    private OrderServiceImpl service;

    private final UUID userId = UUID.randomUUID();
    private final UUID orderId = UUID.randomUUID();
    private final UUID productId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        orderRepository = mock(OrderServiceRepository.class);
        productRepository = mock(OrderProductRepository.class);
        paymentService = mock(PaymentService.class);
        jdbcTemplate = mock(JdbcOperations.class);
        OrderSettingRepository settingRepository = mock(OrderSettingRepository.class);
        when(settingRepository.findById(anyString())).thenReturn(Optional.empty());
        when(orderRepository.save(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        EmailClient noOpEmail = new EmailClient(null) {
            @Override public void sendEmail(String to, String subject, String body) {}
            @Override public void sendEmail(String to, String subject, String body, byte[] att, String attName) {}
        };
        SupabaseStorageService noOpStorage = new SupabaseStorageService("", "", "");
        service = new OrderServiceImpl(orderRepository, productRepository, mock(OrderCouponRepository.class),
                mock(CouponUsageRepository.class), mock(OrderCartRepository.class), paymentService,
                mock(CouponService.class), mock(ProcessedWebhookRepository.class), mock(OrderUserRepository.class),
                noOpEmail, settingRepository, jdbcTemplate, noOpStorage,
                mock(InvoiceService.class));
    }

    private Order order(String orderStatus, String paymentMethod, String paymentStatus) {
        Order o = new Order();
        o.setId(orderId);
        o.setUserId(userId);
        o.setOrderNumber("OD-20261128-00000001");
        o.setOrderStatus(orderStatus);
        o.setPaymentMethod(paymentMethod);
        o.setPaymentStatus(paymentStatus);
        o.setTotalAmount(new BigDecimal("500.00"));
        Map<String, Object> item = new HashMap<>();
        item.put("product_id", productId.toString());
        item.put("quantity", 2);
        o.setItems(new ArrayList<>(List.of(item)));
        o.setCouponCodes(new ArrayList<>());
        return o;
    }

    private RazorpaySyncRequest syncRequest(String paymentId) {
        RazorpaySyncRequest req = new RazorpaySyncRequest();
        req.setOrderId(orderId.toString());
        req.setRazorpayPaymentId(paymentId);
        return req;
    }

    // --- Payment sync must bind the payment to the order (SEC-02) ---

    @Test
    void syncRejectsCapturedPaymentBelongingToAnotherOrder() {
        Order o = order("pending_payment", "online", "pending");
        o.setRazorpayOrderId("order_expensive");
        when(orderRepository.findByIdAndUserId(orderId, userId)).thenReturn(Optional.of(o));
        when(paymentService.fetchPayment("pay_cheap")).thenReturn(Map.of("id", "pay_cheap", "status", "captured", "order_id", "order_cheap", "amount", 100));
        when(paymentService.fetchSuccessfulOrderPayment("order_expensive")).thenReturn(null);

        Map<String, Object> res = service.syncRazorpayPayment(userId, syncRequest("pay_cheap"));

        assertEquals(false, res.get("success"));
        assertEquals("pending", o.getPaymentStatus());
        verify(orderRepository, never()).save(any());
    }

    @Test
    void syncFallsBackToOrdersOwnPaymentWhenSuppliedIdIsForeign() {
        Order o = order("pending_payment", "online", "pending");
        o.setRazorpayOrderId("order_A");
        when(orderRepository.findByIdAndUserId(orderId, userId)).thenReturn(Optional.of(o));
        when(paymentService.fetchPayment("pay_other")).thenReturn(Map.of("id", "pay_other", "status", "captured", "order_id", "order_B"));
        when(paymentService.fetchSuccessfulOrderPayment("order_A")).thenReturn(Map.of("id", "pay_A", "status", "captured", "order_id", "order_A"));

        Map<String, Object> res = service.syncRazorpayPayment(userId, syncRequest("pay_other"));

        assertEquals(true, res.get("success"));
        assertEquals("paid", o.getPaymentStatus());
        assertEquals("pay_A", o.getRazorpayPaymentId());
    }

    @Test
    void syncAcceptsCapturedPaymentForThisOrder() {
        Order o = order("pending_payment", "online", "pending");
        o.setRazorpayOrderId("order_A");
        when(orderRepository.findByIdAndUserId(orderId, userId)).thenReturn(Optional.of(o));
        when(paymentService.fetchPayment("pay_A")).thenReturn(Map.of("id", "pay_A", "status", "captured", "order_id", "order_A"));

        Map<String, Object> res = service.syncRazorpayPayment(userId, syncRequest("pay_A"));

        assertEquals(true, res.get("success"));
        assertEquals(true, res.get("reconciled"));
        assertEquals("paid", o.getPaymentStatus());
        assertEquals("placed", o.getOrderStatus());
    }

    @Test
    void syncDoesNotLookUpOtherCustomersOrdersByNumber() {
        Order other = order("pending_payment", "online", "pending");
        other.setUserId(UUID.randomUUID());
        when(orderRepository.findByOrderNumber("OD-20261128-00000001")).thenReturn(Optional.of(other));
        RazorpaySyncRequest req = new RazorpaySyncRequest();
        req.setOrderNumber("od-20261128-00000001");

        ApiException ex = assertThrows(ApiException.class, () -> service.syncRazorpayPayment(userId, req));
        assertEquals(HttpStatus.NOT_FOUND, ex.getStatus());
        verify(orderRepository, never()).findAll();
    }

    // --- Customer cancellation is limited to pre-dispatch states (BUG-01) ---

    @Test
    void cancelOfRefundedWalletOrderIsRejectedWithoutSecondRefund() {
        Order o = order("refunded", "wallet", "refunded");
        when(orderRepository.findByIdAndUserId(orderId, userId)).thenReturn(Optional.of(o));

        ApiException ex = assertThrows(ApiException.class, () -> service.cancelOrder(userId, orderId));

        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatus());
        verifyNoInteractions(jdbcTemplate);
        verify(productRepository, never()).findByIdWithLock(any());
        verify(orderRepository, never()).save(any());
    }

    @Test
    void cancelOfReturnRequestedOrderIsRejected() {
        when(orderRepository.findByIdAndUserId(orderId, userId)).thenReturn(Optional.of(order("return_requested", "online", "paid")));
        assertThrows(ApiException.class, () -> service.cancelOrder(userId, orderId));
        verify(productRepository, never()).findByIdWithLock(any());
    }

    @Test
    void cancelOfPlacedCodOrderRestoresStock() {
        Order o = order("placed", "cod", "cash on delivery");
        when(orderRepository.findByIdAndUserId(orderId, userId)).thenReturn(Optional.of(o));
        Product p = new Product();
        p.setId(productId);
        p.setStockQuantity(10);
        when(productRepository.findByIdWithLock(productId)).thenReturn(Optional.of(p));

        Order result = service.cancelOrder(userId, orderId);

        assertEquals("cancelled", result.getOrderStatus());
        assertEquals(12, p.getStockQuantity());
    }

    // --- Order creation rejects invalid quantities before touching stock (BUG-02) ---

    @Test
    void createOrderRejectsNegativeQuantityWithoutChangingStock() {
        Product p = new Product();
        p.setId(productId);
        p.setName("Foil");
        p.setStockQuantity(10);
        p.setPrice(new BigDecimal("100"));
        when(productRepository.findByIdWithLock(productId)).thenReturn(Optional.of(p));

        OrderCreateRequest req = new OrderCreateRequest();
        Map<String, Object> item = new HashMap<>();
        item.put("product_id", productId.toString());
        item.put("quantity", -5);
        req.setItems(List.of(item));
        req.setPaymentMethod("cod");
        req.setShippingAddress(new HashMap<>(Map.of("full_name", "A", "phone", "9999999999", "address_line1", "x",
                "city", "c", "state", "s", "pincode", "500001")));

        ApiException ex = assertThrows(ApiException.class, () -> service.createOrder(userId, req));
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatus());
        assertEquals(10, p.getStockQuantity());
        verify(productRepository, never()).save(any());
    }
}
