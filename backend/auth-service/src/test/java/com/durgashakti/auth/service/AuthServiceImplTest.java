package com.durgashakti.auth.service;

import com.durgashakti.auth.dto.LoginRequest;
import com.durgashakti.auth.dto.RegisterRequest;
import com.durgashakti.auth.repository.AuthCartRepository;
import com.durgashakti.auth.repository.AuthUserRepository;
import com.durgashakti.auth.repository.PasswordResetRepository;
import com.durgashakti.common.entity.User;
import com.durgashakti.common.exception.ApiException;
import com.durgashakti.common.security.JwtUtil;
import com.durgashakti.common.util.EmailClient;
import org.junit.jupiter.api.BeforeEach;
// EmailClient cannot be mocked with Mockito inline mocking on Java 17+ due to
// module restrictions. We use a no-op subclass instead.
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.util.HashMap;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class AuthServiceImplTest {

    private AuthUserRepository userRepository;
    private AuthCartRepository cartRepository;
    private JwtUtil jwtUtil;
    private AuthServiceImpl service;

    private static final String SECRET = "test-secret-key-for-auth-tests-minimum-32-bytes!";
    private static final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();

    @BeforeEach
    void setUp() {
        userRepository = mock(AuthUserRepository.class);
        cartRepository = mock(AuthCartRepository.class);
        PasswordResetRepository passwordResetRepo = mock(PasswordResetRepository.class);
        jwtUtil = new JwtUtil(SECRET, 30, 7);
        EmailClient noOpEmail = new EmailClient(null) {
            @Override public void sendEmail(String to, String subject, String body) {}
            @Override public void sendEmail(String to, String subject, String body, byte[] att, String attName) {}
        };
        service = new AuthServiceImpl(userRepository, passwordResetRepo, cartRepository, jwtUtil, noOpEmail);
    }

    private RegisterRequest registerRequest(String email) {
        RegisterRequest req = new RegisterRequest();
        req.setEmail(email);
        req.setPassword("SecurePass123");
        req.setFullName("Test User");
        req.setPhone("9999999999");
        return req;
    }

    private User activeUser(String email, String rawPassword) {
        User u = new User();
        u.setId(UUID.randomUUID());
        u.setEmail(email);
        u.setPassword(encoder.encode(rawPassword));
        u.setRole("customer");
        u.setIsActive(true);
        u.setStatus("active");
        u.setPermissions(new HashMap<>());
        return u;
    }

    // --- Registration ---

    @ParameterizedTest
    @ValueSource(strings = {
        "user@yahoo.com", "user@outlook.com", "user@company.com",
        "notanemail", "", "user@gmail.co", "@gmail.com"
    })
    void registerRejectsNonGmailEmails(String email) {
        ApiException ex = assertThrows(ApiException.class, () -> service.register(registerRequest(email)));
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatus());
        verify(userRepository, never()).save(any());
    }

    @Test
    void registerAcceptsValidGmailAddress() {
        User saved = activeUser("valid@gmail.com", "SecurePass123");
        when(userRepository.existsByEmailIgnoreCase("valid@gmail.com")).thenReturn(false);
        when(userRepository.save(any(User.class))).thenReturn(saved);

        var result = service.register(registerRequest("valid@gmail.com"));

        assertNotNull(result.get("token"));
        assertNotNull(result.get("user"));
        verify(userRepository).save(any(User.class));
        verify(cartRepository).save(any());
    }

    @Test
    void registerRejectsDuplicateEmail() {
        when(userRepository.existsByEmailIgnoreCase(anyString())).thenReturn(true);

        ApiException ex = assertThrows(ApiException.class, () -> service.register(registerRequest("taken@gmail.com")));

        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatus());
        assertTrue(ex.getMessage().toLowerCase().contains("already exists"));
        verify(userRepository, never()).save(any());
    }

    @Test
    void registerStoresEmailAsLowerCase() {
        User saved = activeUser("upper@gmail.com", "SecurePass123");
        when(userRepository.existsByEmailIgnoreCase("UPPER@GMAIL.COM")).thenReturn(false);
        when(userRepository.save(any(User.class))).thenAnswer(inv -> {
            User u = inv.getArgument(0);
            assertEquals("upper@gmail.com", u.getEmail());
            return saved;
        });

        service.register(registerRequest("UPPER@GMAIL.COM"));
        verify(userRepository).save(any(User.class));
    }

    @Test
    void registerHashesPasswordBeforePersisting() {
        User saved = activeUser("hash@gmail.com", "SecurePass123");
        when(userRepository.existsByEmailIgnoreCase(anyString())).thenReturn(false);
        when(userRepository.save(any(User.class))).thenAnswer(inv -> {
            User u = inv.getArgument(0);
            assertNotEquals("SecurePass123", u.getPassword());
            assertTrue(u.getPassword().startsWith("$2"));
            return saved;
        });

        service.register(registerRequest("hash@gmail.com"));
    }

    // --- Login ---

    @ParameterizedTest
    @ValueSource(strings = {"user@yahoo.com", "user@hotmail.com"})
    void loginRejectsNonGmailEmails(String email) {
        LoginRequest req = new LoginRequest();
        req.setEmail(email);
        req.setPassword("pass");

        ApiException ex = assertThrows(ApiException.class, () -> service.login(req));
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatus());
        verify(userRepository, never()).findByEmailIgnoreCase(any());
    }

    @Test
    void loginRejectsUnknownEmail() {
        when(userRepository.findByEmailIgnoreCase(anyString())).thenReturn(Optional.empty());

        LoginRequest req = new LoginRequest();
        req.setEmail("ghost@gmail.com");
        req.setPassword("whatever");

        ApiException ex = assertThrows(ApiException.class, () -> service.login(req));
        assertEquals(HttpStatus.UNAUTHORIZED, ex.getStatus());
    }

    @Test
    void loginRejectsWrongPassword() {
        when(userRepository.findByEmailIgnoreCase("user@gmail.com"))
            .thenReturn(Optional.of(activeUser("user@gmail.com", "CorrectPassword")));

        LoginRequest req = new LoginRequest();
        req.setEmail("user@gmail.com");
        req.setPassword("WrongPassword");

        ApiException ex = assertThrows(ApiException.class, () -> service.login(req));
        assertEquals(HttpStatus.UNAUTHORIZED, ex.getStatus());
    }

    @Test
    void loginRejectsInactiveAccount() {
        User inactive = activeUser("disabled@gmail.com", "Password123");
        inactive.setIsActive(false);
        when(userRepository.findByEmailIgnoreCase("disabled@gmail.com")).thenReturn(Optional.of(inactive));

        LoginRequest req = new LoginRequest();
        req.setEmail("disabled@gmail.com");
        req.setPassword("Password123");

        ApiException ex = assertThrows(ApiException.class, () -> service.login(req));
        assertEquals(HttpStatus.FORBIDDEN, ex.getStatus());
    }

    @Test
    void loginReturnsTokenForValidCredentials() {
        User user = activeUser("ok@gmail.com", "RightPassword");
        when(userRepository.findByEmailIgnoreCase("ok@gmail.com")).thenReturn(Optional.of(user));

        LoginRequest req = new LoginRequest();
        req.setEmail("ok@gmail.com");
        req.setPassword("RightPassword");

        var result = service.login(req);

        assertNotNull(result.get("token"));
        assertNotNull(result.get("user"));
        assertTrue(jwtUtil.isTokenValid((String) result.get("token")));
    }
}
