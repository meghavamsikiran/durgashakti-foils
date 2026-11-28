package com.durgashakti.user.controller;

import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class WalletTopUpBindingTest {

    private final UUID user = UUID.randomUUID();

    private static Map<String, Object> rzpOrder(String receipt, String noteUserId) {
        Map<String, Object> m = new HashMap<>();
        m.put("receipt", receipt);
        if (noteUserId != null) m.put("note_user_id", noteUserId);
        return m;
    }

    @Test
    void topUpOrderForSameUserIsAccepted() {
        assertTrue(WalletController.isTopUpOrderForUser(rzpOrder("wal_1700000000000", user.toString()), user));
    }

    @Test
    void legacyTopUpOrderWithoutUserNoteIsAccepted() {
        assertTrue(WalletController.isTopUpOrderForUser(rzpOrder("wal_1700000000000", null), user));
    }

    @Test
    void productOrderPaymentCannotBeRedeemedAsTopUp() {
        assertFalse(WalletController.isTopUpOrderForUser(rzpOrder("OD-20261128-12345678", null), user));
        assertFalse(WalletController.isTopUpOrderForUser(rzpOrder(null, null), user));
        assertFalse(WalletController.isTopUpOrderForUser(null, user));
    }

    @Test
    void anotherUsersTopUpIsRejected() {
        assertFalse(WalletController.isTopUpOrderForUser(rzpOrder("wal_1700000000000", UUID.randomUUID().toString()), user));
    }
}
