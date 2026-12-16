package com.durgashakti.common.security;

import io.jsonwebtoken.Claims;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class JwtUtilTest {

    private static final String VALID_SECRET = "this-is-a-strong-test-secret-key-32bytes!";

    private JwtUtil util() {
        return new JwtUtil(VALID_SECRET, 30, 7);
    }

    // --- Fail-fast on bad secrets ---

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {" ", "   "})
    void rejectsMissingOrBlankSecret(String secret) {
        assertThrows(IllegalStateException.class, () -> new JwtUtil(secret, 30, 7));
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "local_dev_only_something",
        "fake_key_xyz",
        "please_change_me_in_prod"
    })
    void rejectsKnownPlaceholderSecrets(String secret) {
        assertThrows(IllegalStateException.class, () -> new JwtUtil(secret, 30, 7));
    }

    @Test
    void rejectsSecretShorterThan32Bytes() {
        assertThrows(IllegalArgumentException.class, () -> new JwtUtil("tooshort", 30, 7));
    }

    // --- Token creation and round-trip parsing ---

    @Test
    void accessTokenContainsExpectedClaims() {
        JwtUtil util = util();
        String token = util.createAccessToken("user-123", "test@gmail.com", "customer");

        Claims claims = util.parseToken(token);

        assertEquals("user-123", claims.get("user_id", String.class));
        assertEquals("test@gmail.com", claims.get("email", String.class));
        assertEquals("customer", claims.get("role", String.class));
    }

    @Test
    void accessTokenWithPermissionsIncludesPermissions() {
        JwtUtil util = util();
        Map<String, Object> perms = Map.of("can_admin", true);
        String token = util.createAccessToken("user-456", "admin@gmail.com", "admin", perms);

        Claims claims = util.parseToken(token);
        @SuppressWarnings("unchecked")
        Map<String, Object> parsedPerms = (Map<String, Object>) claims.get("permissions");

        assertEquals(true, parsedPerms.get("can_admin"));
    }

    @Test
    void refreshTokenHasCorrectSubjectAndRole() {
        JwtUtil util = util();
        String token = util.createRefreshToken("user-789", "user@gmail.com", "customer");

        assertEquals("user-789", util.getUserIdFromToken(token));
        assertEquals("customer", util.getRoleFromToken(token));
    }

    @Test
    void isTokenValidReturnsFalseForTamperedToken() {
        JwtUtil util = util();
        String token = util.createAccessToken("u1", "u@gmail.com", "customer");
        String tampered = token.substring(0, token.length() - 4) + "XXXX";

        assertFalse(util.isTokenValid(tampered));
    }

    @Test
    void isTokenValidReturnsFalseForTokenSignedWithDifferentKey() {
        JwtUtil issuer = util();
        JwtUtil verifier = new JwtUtil("completely-different-secret-key-for-testing!!", 30, 7);
        String token = issuer.createAccessToken("u1", "u@gmail.com", "customer");

        assertFalse(verifier.isTokenValid(token));
    }

    @Test
    void getUserIdFromTokenReturnsCorrectId() {
        JwtUtil util = util();
        String token = util.createAccessToken("abc-def", "x@gmail.com", "customer");
        assertEquals("abc-def", util.getUserIdFromToken(token));
    }

    @Test
    void getEmailFromTokenReturnsCorrectEmail() {
        JwtUtil util = util();
        String token = util.createAccessToken("u1", "myemail@gmail.com", "customer");
        assertEquals("myemail@gmail.com", util.getEmailFromToken(token));
    }
}
