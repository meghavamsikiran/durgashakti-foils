package com.durgashakti.admin.service;

import com.durgashakti.common.entity.Order;
import org.junit.jupiter.api.Test;

import java.time.OffsetDateTime;
import java.time.ZoneId;

import static org.junit.jupiter.api.Assertions.*;

class GstServiceImplTest {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    @Test
    void monthPeriodCoversWholeMonthInIst() {
        OffsetDateTime[] p = GstServiceImpl.resolvePeriod("month", null, "2026-11", null, null, null);
        assertEquals(OffsetDateTime.parse("2026-11-01T00:00+05:30").toInstant(), p[0].toInstant());
        assertEquals(OffsetDateTime.parse("2026-12-01T00:00+05:30").toInstant(), p[1].toInstant());
    }

    @Test
    void dayAndYearPeriods() {
        OffsetDateTime[] d = GstServiceImpl.resolvePeriod("day", "2026-11-28", null, null, null, null);
        assertEquals(24, java.time.Duration.between(d[0], d[1]).toHours());
        OffsetDateTime[] y = GstServiceImpl.resolvePeriod("year", null, null, "2026", null, null);
        assertEquals(2026, y[0].atZoneSameInstant(IST).getYear());
        assertEquals(2027, y[1].atZoneSameInstant(IST).getYear());
    }

    @Test
    void rangeEndDateIsInclusiveOfThatDay() {
        OffsetDateTime[] r = GstServiceImpl.resolvePeriod("range", null, null, null, "2026-11-01", "2026-11-02");
        assertEquals(48, java.time.Duration.between(r[0], r[1]).toHours());
    }

    @Test
    void invalidRangeIsRejected() {
        assertThrows(IllegalArgumentException.class,
                () -> GstServiceImpl.resolvePeriod("range", null, null, null, "2026-11-05", "2026-11-01"));
        assertThrows(IllegalArgumentException.class,
                () -> GstServiceImpl.resolvePeriod("month", null, "not-a-month", null, null, null));
    }

    private static Order order(String method, String payment, String status) {
        Order o = new Order();
        o.setPaymentMethod(method);
        o.setPaymentStatus(payment);
        o.setOrderStatus(status);
        return o;
    }

    @Test
    void onlyBillableOrdersAreExported() {
        assertTrue(GstServiceImpl.isBillable(order("online", "paid", "confirmed"), "confirmed"));
        assertTrue(GstServiceImpl.isBillable(order("wallet", "paid via wallet", "delivered"), "delivered"));
        assertTrue(GstServiceImpl.isBillable(order("cod", "Cash On Delivery", "delivered"), "delivered"));

        assertFalse(GstServiceImpl.isBillable(order("online", "paid", "cancelled"), "cancelled"));
        assertFalse(GstServiceImpl.isBillable(order("online", "failed", "failed"), "failed"));
        assertFalse(GstServiceImpl.isBillable(order("online", "pending", "processing"), "processing"));
        // COD is only a completed supply once delivered
        assertFalse(GstServiceImpl.isBillable(order("cod", "Cash On Delivery", "packaging"), "packaging"));
    }
}
