package com.durgashakti.chat.controller;

import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class ChatSessionAccessTest {

    private final UUID owner = UUID.randomUUID();
    private final UUID other = UUID.randomUUID();

    @Test
    void ownerCanAccessOwnSession() {
        assertTrue(AiChatController.canAccessSession(false, owner, true, owner, false));
    }

    @Test
    void loggedInCustomerCannotReadAnotherCustomersSession() {
        assertFalse(AiChatController.canAccessSession(false, other, true, owner, false));
        assertFalse(AiChatController.canAccessSession(false, other, true, owner, true));
    }

    @Test
    void adminCanAccessAnySession() {
        assertTrue(AiChatController.canAccessSession(true, other, true, owner, false));
    }

    @Test
    void newSessionIsOpen() {
        assertTrue(AiChatController.canAccessSession(false, null, false, null, false));
    }

    @Test
    void ownerlessSessionNeedsGuestTokenEvenWhenLoggedIn() {
        assertTrue(AiChatController.canAccessSession(false, null, true, null, true));
        assertTrue(AiChatController.canAccessSession(false, other, true, null, true));
        assertFalse(AiChatController.canAccessSession(false, other, true, null, false));
        assertFalse(AiChatController.canAccessSession(false, null, true, null, false));
    }
}
