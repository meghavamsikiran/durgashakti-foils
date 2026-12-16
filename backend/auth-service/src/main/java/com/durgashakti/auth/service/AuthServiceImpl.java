package com.durgashakti.auth.service;

import com.durgashakti.auth.dto.*;
import com.durgashakti.auth.repository.AuthCartRepository;
import com.durgashakti.auth.repository.PasswordResetRepository;
import com.durgashakti.auth.repository.AuthUserRepository;
import com.durgashakti.common.entity.Cart;
import com.durgashakti.common.entity.PasswordReset;
import com.durgashakti.common.entity.User;
import com.durgashakti.common.exception.ApiException;
import com.durgashakti.common.security.JwtUtil;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
@Transactional
public class AuthServiceImpl implements AuthService {

    private static final Logger log = LoggerFactory.getLogger(AuthServiceImpl.class);
    private static final Pattern GMAIL_PATTERN = Pattern.compile("^[a-zA-Z0-9._%+-]+@gmail\\.com$", Pattern.CASE_INSENSITIVE);

    private final AuthUserRepository userRepository;
    private final PasswordResetRepository passwordResetRepository;
    private final AuthCartRepository cartRepository;
    private final JwtUtil jwtUtil;
    private final BCryptPasswordEncoder passwordEncoder;
    private final HttpClient httpClient;
    private final com.durgashakti.common.util.EmailClient emailClient;

    public AuthServiceImpl(AuthUserRepository userRepository,
                           PasswordResetRepository passwordResetRepository,
                           AuthCartRepository cartRepository,
                           JwtUtil jwtUtil,
                           com.durgashakti.common.util.EmailClient emailClient) {
        this.userRepository = userRepository;
        this.passwordResetRepository = passwordResetRepository;
        this.cartRepository = cartRepository;
        this.jwtUtil = jwtUtil;
        this.emailClient = emailClient;
        this.passwordEncoder = new BCryptPasswordEncoder();
        this.httpClient = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofSeconds(10))
                .build();
    }

    @Override
    public Map<String, Object> register(RegisterRequest req) {
        if (!isValidGmail(req.getEmail())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Only valid @gmail.com accounts are permitted to register.");
        }
        if (userRepository.existsByEmailIgnoreCase(req.getEmail())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Account already exists with given email.");
        }

        User user = new User();
        user.setEmail(req.getEmail().toLowerCase());
        user.setPassword(passwordEncoder.encode(req.getPassword()));
        user.setFullName(req.getFullName());
        user.setPhone(req.getPhone());
        user.setRole("customer");
        user.setIsActive(true);
        user.setStatus("active");
        user.setPermissions(new HashMap<>());
        user.setWishlist(new ArrayList<>());
        user.setSavedCards(new ArrayList<>());
        user.setCreatedAt(OffsetDateTime.now());

        User savedUser = userRepository.save(user);

        Cart cart = new Cart();
        cart.setUserId(savedUser.getId());
        cart.setItems(new ArrayList<>());
        cart.setUpdatedAt(OffsetDateTime.now());
        cartRepository.save(cart);

        log.info("Sending welcome email to {}", savedUser.getEmail());
        final String welcomeEmail = savedUser.getEmail();
        final String welcomeName = savedUser.getFullName();
        java.util.concurrent.CompletableFuture.runAsync(() -> {
            try {
                String htmlBody = "<html>\n" +
                        "<body style=\"margin:0;padding:0;background:#f3f4f6;font-family:'Segoe UI',Arial,sans-serif;\">\n" +
                        "<table width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background:#f3f4f6;padding:30px 0;\">\n" +
                        "<tr><td align=\"center\">\n" +
                        "<table width=\"600\" cellpadding=\"0\" cellspacing=\"0\" style=\"background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.06);\">\n" +
                        "  <tr><td style=\"background:#ffffff;padding:32px 40px;text-align:center;border-bottom:1px solid #f3f4f6;\">\n" +
                        "    <img src=\"https://durgashakti-foils.vercel.app/logo-durga.png\" width=\"250\" style=\"display:block;margin:0 auto;\" alt=\"DurgaShakti Logo\">\n" +
                        "  </td></tr>\n" +
                        "  <tr><td style=\"padding:40px 40px 20px;color:#1e293b;\">\n" +
                        "    <h2 style=\"margin:0 0 16px;color:#ea580c;font-size:22px;font-weight:700;\">Welcome to Durga Shakti Foils!</h2>\n" +
                        "    <p style=\"margin:0 0 20px;font-size:15px;line-height:1.6;color:#475569;\">Dear " + welcomeName + ",</p>\n" +
                        "    <p style=\"margin:0 0 24px;font-size:15px;line-height:1.6;color:#475569;\">Thank you for creating an account with us. We are dedicated to providing premium quality aluminum foils and packaging solutions directly to your doorstep.</p>\n" +
                        "    <div style=\"text-align:center;margin:32px 0;\">\n" +
                        "      <a href=\"https://durgashakti-foils.vercel.app/shop\" style=\"background:#ea580c;color:#ffffff;text-decoration:none;padding:14px 32px;font-weight:700;border-radius:8px;display:inline-block;font-size:15px;box-shadow:0 4px 12px rgba(234,88,12,0.25);\">Start Shopping Now</a>\n" +
                        "    </div>\n" +
                        "    <p style=\"margin:0;font-size:14px;line-height:1.6;color:#64748b;\">Best regards,<br>The Durga Shakti Foils Team</p>\n" +
                        "  </td></tr>\n" +
                        "  <tr><td style=\"background:#f8fafc;padding:24px;text-align:center;border-top:1px solid #f1f5f9;\">\n" +
                        "    <p style=\"margin:0;font-size:12px;color:#94a3b8;\">© " + java.time.Year.now().getValue() + " Durga Shakti Foils. All rights reserved.</p>\n" +
                        "  </td></tr>\n" +
                        "</table>\n" +
                        "</td></tr>\n" +
                        "</table>\n" +
                        "</body>\n" +
                        "</html>";
                emailClient.sendEmail(
                    welcomeEmail,
                    "Welcome to Durga Shakti Foils!",
                    htmlBody
                );
            } catch (Exception e) {
                log.error("Failed to trigger welcome email to {}: {}", welcomeEmail, e.getMessage(), e);
            }
        });

        String token = jwtUtil.createAccessToken(savedUser.getId().toString(), savedUser.getEmail(), savedUser.getRole(), savedUser.getPermissions());
        return Map.of("token", token, "user", serializeUser(savedUser));
    }

    @Override
    public Map<String, Object> login(LoginRequest req) {
        if (!isValidGmail(req.getEmail())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Only valid @gmail.com accounts are permitted to login.");
        }

        User user = userRepository.findByEmailIgnoreCase(req.getEmail())
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "Account doesnot exists with given username, you want to create ?"));

        if (!passwordEncoder.matches(req.getPassword(), user.getPassword())) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Wrong username/password");
        }

        if (!Boolean.TRUE.equals(user.getIsActive())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Account is disabled. Please contact support.");
        }

        String token = jwtUtil.createAccessToken(user.getId().toString(), user.getEmail(), user.getRole(), user.getPermissions());
        return Map.of("token", token, "user", serializeUser(user));
    }

    @Override
    public Map<String, Object> googleLogin(String googleAccessToken, String action) {
        try {
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create("https://www.googleapis.com/oauth2/v3/userinfo"))
                    .header("Authorization", "Bearer " + googleAccessToken)
                    .timeout(Duration.ofSeconds(10))
                    .GET()
                    .build();
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            log.info("Google userinfo response: status={}, body={}", response.statusCode(), response.body());
            if (response.statusCode() != 200) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid Google access token");
            }
            String body = response.body();
            String email = extractJsonField(body, "email");
            String name = extractJsonField(body, "name");
            if (name == null || name.isEmpty()) {
                name = "Google User";
            }

            if (email == null || email.isEmpty()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Google account did not return a valid email address.");
            }
            if (!isValidGmail(email)) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Only valid @gmail.com accounts are permitted to authenticate.");
            }

            Optional<User> userOpt = userRepository.findByEmailIgnoreCase(email);
            User user;
            if (userOpt.isEmpty()) {
                // If they came from Login page ("Continue with Google"), reject direct creation
                if ("login".equalsIgnoreCase(action) || action == null || action.trim().isEmpty()) {
                    throw new ApiException(HttpStatus.UNAUTHORIZED, "Account does not exist. Please register first.");
                }

                user = new User();
                user.setEmail(email.toLowerCase());
                user.setPassword(passwordEncoder.encode(UUID.randomUUID().toString()));
                user.setFullName(name);
                user.setPhone("");
                user.setRole("customer");
                user.setIsActive(true);
                user.setStatus("active");
                user.setPermissions(new HashMap<>());
                user.setWishlist(new ArrayList<>());
                user.setSavedCards(new ArrayList<>());
                user.setCreatedAt(OffsetDateTime.now());
                user = userRepository.save(user);

                Cart cart = new Cart();
                cart.setUserId(user.getId());
                cart.setItems(new ArrayList<>());
                cart.setUpdatedAt(OffsetDateTime.now());
                cartRepository.save(cart);

                log.info("Sending Google registration welcome email to {}", email);
            } else {
                user = userOpt.get();
                if (!Boolean.TRUE.equals(user.getIsActive())) {
                    throw new ApiException(HttpStatus.FORBIDDEN, "Account is disabled. Please contact support.");
                }
            }

            String token = jwtUtil.createAccessToken(user.getId().toString(), user.getEmail(), user.getRole(), user.getPermissions());
            return Map.of("token", token, "user", serializeUser(user));

        } catch (Exception e) {
            if (e instanceof ApiException) {
                throw (ApiException) e;
            }
            throw new ApiException(HttpStatus.BAD_REQUEST, "Google authentication failed: " + e.getMessage());
        }
    }

    @Override
    public Map<String, Object> getMe(UUID userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "User not found"));
        return serializeUser(user);
    }

    @Override
    public Map<String, Object> updateMe(UUID userId, UpdateProfileRequest req) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "User not found"));

        String role = user.getRole() != null ? user.getRole().toUpperCase() : "CUSTOMER";
        boolean isSuperAdmin = "SUPER_ADMIN".equals(role);
        boolean isAdmin = "ADMIN".equals(role);

        // Admin identity details are managed by the super administrator (as the admin UI states).
        if (isAdmin && (req.getFullName() != null || req.getPhone() != null || req.getEmail() != null)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Admin profile details can only be changed by the Super Administrator.");
        }

        if (req.getFullName() != null) {
            String name = req.getFullName().trim();
            if (name.isEmpty()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Full name cannot be blank");
            }
            user.setFullName(name);
        }
        if (req.getPhone() != null) {
            String digits = req.getPhone().replaceAll("\\D", "");
            if (digits.length() == 12 && digits.startsWith("91")) digits = digits.substring(2);
            if (!digits.matches("[6-9]\\d{9}")) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Phone number must be a valid 10-digit Indian mobile number");
            }
            user.setPhone(digits);
        }
        // Changing the login email without proving ownership allows account pre-hijacking
        // (Google sign-in matches accounts by email), so only the super admin may do it here.
        if (req.getEmail() != null && !req.getEmail().equalsIgnoreCase(user.getEmail()) && !isSuperAdmin) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Email address cannot be changed from the profile. Please contact support.");
        }
        if (req.getEmail() != null && isSuperAdmin) {
            String newEmail = req.getEmail().toLowerCase();
            if (!isValidGmail(newEmail)) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Only valid @gmail.com accounts are permitted.");
            }
            if (!newEmail.equals(user.getEmail()) && userRepository.existsByEmailIgnoreCase(newEmail)) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Email already in use");
            }
            user.setEmail(newEmail);
        }

        if (req.getProfilePic() != null) {
            Map<String, Object> perms = user.getPermissions() != null ? new HashMap<>(user.getPermissions()) : new HashMap<>();
            if (req.getProfilePic().trim().isEmpty()) {
                perms.remove("profile_pic");
            } else {
                perms.put("profile_pic", req.getProfilePic().trim());
            }
            user.setPermissions(perms);
        }
        User updated = userRepository.save(user);
        return serializeUser(updated);
    }

    @Override
    public void deleteMe(UUID userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "User not found"));
        user.setIsActive(false);
        user.setStatus("deleted");
        userRepository.save(user);
    }

    @Override
    public void changePassword(UUID userId, ChangePasswordRequest req) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "User not found"));

        if (!passwordEncoder.matches(req.getCurrentPassword(), user.getPassword())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Wrong current password");
        }

        if (req.getNewPassword() == null || req.getNewPassword().length() < 8) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "New password must be at least 8 characters long");
        }

        user.setPassword(passwordEncoder.encode(req.getNewPassword()));
        userRepository.save(user);
    }

    @Override
    public void forgotPassword(ForgotPasswordRequest req) {
        if (!isValidGmail(req.getEmail())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Only valid @gmail.com accounts are permitted.");
        }

        // Same response whether or not the account exists, so this endpoint can't be used
        // to find out which email addresses are registered.
        java.util.Optional<User> maybeUser = userRepository.findByEmailIgnoreCase(req.getEmail());
        if (maybeUser.isEmpty()) {
            log.info("Password reset requested for an unregistered email; responding generically");
            return;
        }
        User user = maybeUser.get();

        String otp = String.format("%06d", new SecureRandom().nextInt(1000000));
        OffsetDateTime expiry = OffsetDateTime.now().plusMinutes(15);

        PasswordReset pr = passwordResetRepository.findByEmail(user.getEmail())
                .orElse(new PasswordReset());
        pr.setEmail(user.getEmail());
        pr.setOtp(otp);
        pr.setExpiry(expiry);
        pr.setFailedAttempts(0);
        passwordResetRepository.save(pr);

        log.info("Sending recovery code to email {}", user.getEmail());
        final String otpEmail = user.getEmail();
        final String otpUserName = user.getFullName();
        final String otpCode = otp;
        java.util.concurrent.CompletableFuture.runAsync(() -> {
            try {
                String htmlBody = "<html>\n" +
                        "<body style=\"margin:0;padding:0;background:#f3f4f6;font-family:'Segoe UI',Arial,sans-serif;\">\n" +
                        "<table width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"background:#f3f4f6;padding:30px 0;\">\n" +
                        "<tr><td align=\"center\">\n" +
                        "<table width=\"600\" cellpadding=\"0\" cellspacing=\"0\" style=\"background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.06);\">\n" +
                        "  <tr><td style=\"background:#ffffff;padding:32px 40px;text-align:center;border-bottom:1px solid #f3f4f6;\">\n" +
                        "    <img src=\"https://durgashakti-foils.vercel.app/logo-durga.png\" width=\"250\" style=\"display:block;margin:0 auto;\" alt=\"DurgaShakti Logo\">\n" +
                        "  </td></tr>\n" +
                        "  <tr><td style=\"padding:40px 40px 20px;color:#1e293b;\">\n" +
                        "    <h2 style=\"margin:0 0 16px;color:#ea580c;font-size:22px;font-weight:700;\">Verify Your Identity</h2>\n" +
                        "    <p style=\"margin:0 0 20px;font-size:15px;line-height:1.6;color:#475569;\">Hello " + otpUserName + ",</p>\n" +
                        "    <p style=\"margin:0 0 24px;font-size:15px;line-height:1.6;color:#475569;\">We received a request to reset your password. Use the verification code below to proceed. This code is valid for 15 minutes.</p>\n" +
                        "    <div style=\"background:#f1f5f9;border-radius:12px;padding:24px;text-align:center;margin:32px 0;\">\n" +
                        "      <span style=\"font-family:'Courier New',Courier,monospace;font-size:32px;font-weight:800;letter-spacing:6px;color:#ea580c;\">" + otpCode + "</span>\n" +
                        "    </div>\n" +
                        "    <div style=\"text-align:center;margin:32px 0;\">\n" +
                        "      <a href=\"https://durgashakti-foils.vercel.app/forgot-password?email=" + java.net.URLEncoder.encode(otpEmail, "UTF-8") + "\" style=\"background:#ea580c;color:#ffffff;text-decoration:none;padding:14px 32px;font-weight:700;border-radius:8px;display:inline-block;font-size:15px;box-shadow:0 4px 12px rgba(234,88,12,0.25);\">Enter Verification Code</a>\n" +
                        "    </div>\n" +
                        "    <p style=\"margin:0;font-size:14px;line-height:1.6;color:#64748b;\">Best regards,<br>The Durga Shakti Foils Team</p>\n" +
                        "  </td></tr>\n" +
                        "  <tr><td style=\"background:#f8fafc;padding:24px;text-align:center;border-top:1px solid #f1f5f9;\">\n" +
                        "    <p style=\"margin:0;font-size:12px;color:#94a3b8;\">© " + java.time.Year.now().getValue() + " Durga Shakti Foils. All rights reserved.</p>\n" +
                        "  </td></tr>\n" +
                        "</table>\n" +
                        "</td></tr>\n" +
                        "</table>\n" +
                        "</body>\n" +
                        "</html>";
                emailClient.sendEmail(
                    otpEmail,
                    "Forgot Password OTP - Durga Shakti Foils",
                    htmlBody
                );
                log.info("Forgot password OTP email dispatched successfully to {}", otpEmail);
            } catch (Exception e) {
                log.error("CRITICAL: Failed to send forgot password OTP email to {}: {}", otpEmail, e.getMessage(), e);
            }
        });
    }

    @Override
    public void resetPassword(ResetPasswordRequest req) {
        PasswordReset pr = passwordResetRepository.findByEmail(req.getEmail().toLowerCase())
                .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, "Invalid or expired security code"));

        if (pr.getExpiry().isBefore(OffsetDateTime.now())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Security code has expired");
        }

        if (pr.getFailedAttempts() >= 5) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "Too many failed attempts. Please request a new security code.");
        }

        if (!pr.getOtp().equals(req.getOtp())) {
            pr.setFailedAttempts(pr.getFailedAttempts() + 1);
            passwordResetRepository.save(pr);
            throw new ApiException(HttpStatus.BAD_REQUEST, "Wrong security code");
        }

        User user = userRepository.findByEmailIgnoreCase(req.getEmail())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "User not found"));

        if (req.getNewPassword() == null || req.getNewPassword().length() < 8) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "New password must be at least 8 characters long");
        }

        user.setPassword(passwordEncoder.encode(req.getNewPassword()));
        
        if (user.getPermissions() != null && user.getPermissions().containsKey("is_first_login")) {
            Map<String, Object> perms = new HashMap<>(user.getPermissions());
            perms.put("is_first_login", false);
            user.setPermissions(perms);
        }
        
        userRepository.save(user);
        passwordResetRepository.delete(pr);
    }

    private boolean isValidGmail(String email) {
        return email != null && GMAIL_PATTERN.matcher(email).matches();
    }

    private Map<String, Object> serializeUser(User user) {
        Map<String, Object> map = new HashMap<>();
        map.put("id", user.getId().toString());
        map.put("email", user.getEmail());
        map.put("full_name", user.getFullName());
        map.put("phone", user.getPhone());
        map.put("role", user.getRole());
        map.put("status", user.getStatus());
        map.put("is_active", user.getIsActive());
        map.put("permissions", user.getPermissions());
        map.put("wishlist", user.getWishlist());
        map.put("created_at", user.getCreatedAt() != null ? user.getCreatedAt().toString() : null);
        return map;
    }

    private String extractJsonField(String json, String field) {
        Pattern pattern = Pattern.compile("\"" + field + "\":\\s*\"([^\"]*)\"");
        Matcher matcher = pattern.matcher(json);
        if (matcher.find()) {
            return matcher.group(1);
        }
        return null;
    }
}
