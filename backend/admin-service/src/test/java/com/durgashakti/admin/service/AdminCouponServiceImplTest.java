package com.durgashakti.admin.service;

import com.durgashakti.admin.repository.AdminCouponRepository;
import com.durgashakti.common.entity.Coupon;
import com.durgashakti.common.exception.ApiException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class AdminCouponServiceImplTest {

    private AdminCouponRepository couponRepository;
    private AdminCouponServiceImpl service;

    @BeforeEach
    void setUp() {
        couponRepository = mock(AdminCouponRepository.class);
        service = new AdminCouponServiceImpl(couponRepository);
    }

    private Coupon coupon(String code) {
        Coupon c = new Coupon();
        c.setId(UUID.randomUUID());
        c.setCode(code);
        c.setDiscountType("percentage");
        c.setDiscountValue(new BigDecimal("10.00"));
        c.setMinCartValue(BigDecimal.ZERO);
        c.setIsActive(true);
        c.setCouponType("standard");
        c.setApplyToAllLoyalCustomers(false);
        c.setApplyToAllProducts(true);
        return c;
    }

    // --- listAll ---

    @Test
    void listAllDelegatesDirectlyToRepository() {
        List<Coupon> coupons = List.of(coupon("SAVE10"), coupon("SAVE20"));
        when(couponRepository.findAll()).thenReturn(coupons);

        List<Coupon> result = service.listAll();

        assertEquals(2, result.size());
        verify(couponRepository).findAll();
    }

    // --- create ---

    @Test
    void createSetsInitialAuditFieldsAndZeroUses() {
        Coupon input = coupon("NEWCODE");
        when(couponRepository.save(any(Coupon.class))).thenAnswer(inv -> inv.getArgument(0));

        Coupon result = service.create(input);

        assertEquals(0, result.getTotalUses());
        assertNotNull(result.getCreatedAt());
        assertNotNull(result.getUpdatedAt());
    }

    @Test
    void createPersistsCouponViaRepository() {
        Coupon input = coupon("PERSIST");
        when(couponRepository.save(any())).thenReturn(input);

        service.create(input);

        verify(couponRepository).save(input);
    }

    // --- update ---

    @Test
    void updateThrowsNotFoundForUnknownId() {
        UUID unknown = UUID.randomUUID();
        when(couponRepository.findById(unknown)).thenReturn(Optional.empty());

        ApiException ex = assertThrows(ApiException.class, () -> service.update(unknown, coupon("ANYTHING")));
        assertEquals(HttpStatus.NOT_FOUND, ex.getStatus());
        verify(couponRepository, never()).save(any());
    }

    @Test
    void updateAppliesAllFieldsFromRequest() {
        Coupon existing = coupon("OLD10");
        UUID id = existing.getId();
        when(couponRepository.findById(id)).thenReturn(Optional.of(existing));
        when(couponRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        Coupon update = coupon("NEW20");
        update.setDiscountValue(new BigDecimal("20.00"));
        update.setIsActive(false);

        Coupon result = service.update(id, update);

        assertEquals("NEW20", result.getCode());
        assertEquals(new BigDecimal("20.00"), result.getDiscountValue());
        assertFalse(result.getIsActive());
        assertNotNull(result.getUpdatedAt());
    }

    @Test
    void updatePreservesTotalUsesFromExistingRecord() {
        Coupon existing = coupon("USED");
        existing.setTotalUses(42);
        when(couponRepository.findById(existing.getId())).thenReturn(Optional.of(existing));
        when(couponRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        Coupon result = service.update(existing.getId(), coupon("USED_NEW"));

        assertEquals(42, result.getTotalUses());
    }

    // --- delete ---

    @Test
    void deleteThrowsNotFoundForUnknownId() {
        UUID unknown = UUID.randomUUID();
        when(couponRepository.findById(unknown)).thenReturn(Optional.empty());

        ApiException ex = assertThrows(ApiException.class, () -> service.delete(unknown));
        assertEquals(HttpStatus.NOT_FOUND, ex.getStatus());
        verify(couponRepository, never()).delete(any());
    }

    @Test
    void deleteRemovesExistingCoupon() {
        Coupon existing = coupon("TODELETE");
        when(couponRepository.findById(existing.getId())).thenReturn(Optional.of(existing));

        service.delete(existing.getId());

        verify(couponRepository).delete(existing);
    }
}
