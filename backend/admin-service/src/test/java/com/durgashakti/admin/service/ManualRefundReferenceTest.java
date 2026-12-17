package com.durgashakti.admin.service;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/** A manual refund may only be marked paid with the bank/UPI reference of the payout. */
class ManualRefundReferenceTest {

    @Test
    void gatewayRefundsNeedNoReference() {
        assertNull(AdminOrderServiceImpl.requireManualReference(false, null));
    }

    @Test
    void manualRefundWithoutReferenceIsRejected() {
        assertThrows(RuntimeException.class, () -> AdminOrderServiceImpl.requireManualReference(true, null));
        assertThrows(RuntimeException.class, () -> AdminOrderServiceImpl.requireManualReference(true, "   "));
        assertThrows(RuntimeException.class, () -> AdminOrderServiceImpl.requireManualReference(true, "12345"));
        assertThrows(RuntimeException.class, () -> AdminOrderServiceImpl.requireManualReference(true, "x".repeat(65)));
        assertThrows(RuntimeException.class, () -> AdminOrderServiceImpl.requireManualReference(true, "paid'; drop"));
    }

    @Test
    void validReferenceIsTrimmedAndKept() {
        assertEquals("412345678901", AdminOrderServiceImpl.requireManualReference(true, "  412345678901 "));
        assertEquals("UTR-AXIS/2026 0012", AdminOrderServiceImpl.requireManualReference(true, "UTR-AXIS/2026 0012"));
    }
}
