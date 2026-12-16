package com.durgashakti.user.controller;

import com.durgashakti.common.entity.Wallet;
import com.durgashakti.common.entity.WalletTransaction;
import com.durgashakti.common.entity.WalletVoucher;
import com.durgashakti.common.payment.RazorpayPaymentCheck;
import com.durgashakti.user.repository.WalletRepository;
import com.durgashakti.user.repository.WalletTransactionRepository;
import com.durgashakti.user.repository.WalletVoucherRepository;
import com.durgashakti.user.repository.UserProfileRepository;
import com.razorpay.Utils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.*;

@RestController
@RequestMapping("/api")
public class WalletController {

    private static final Logger log = LoggerFactory.getLogger(WalletController.class);

    private final WalletRepository walletRepository;
    private final WalletTransactionRepository walletTransactionRepository;
    private final WalletVoucherRepository walletVoucherRepository;
    private final UserProfileRepository userRepository;
    private final JdbcTemplate jdbcTemplate;

    public WalletController(WalletRepository walletRepository,
                            WalletTransactionRepository walletTransactionRepository,
                            WalletVoucherRepository walletVoucherRepository,
                            UserProfileRepository userRepository,
                            JdbcTemplate jdbcTemplate) {
        this.walletRepository = walletRepository;
        this.walletTransactionRepository = walletTransactionRepository;
        this.walletVoucherRepository = walletVoucherRepository;
        this.userRepository = userRepository;
        this.jdbcTemplate = jdbcTemplate;
    }

    private Map<String, Object> checkWalletEnabled() {
        try {
            List<Map<String, Object>> rows = jdbcTemplate.queryForList("SELECT value FROM settings WHERE key = 'wallet_settings'");
            if (!rows.isEmpty() && rows.get(0).get("value") != null) {
                Object valObj = rows.get(0).get("value");
                Map<String, Object> map = null;
                if (valObj instanceof Map) {
                    map = (Map<String, Object>) valObj;
                } else {
                    String jsonStr = valObj.toString();
                    if (jsonStr != null && !jsonStr.isBlank()) {
                        com.fasterxml.jackson.databind.ObjectMapper mapper = new com.fasterxml.jackson.databind.ObjectMapper();
                        map = mapper.readValue(jsonStr, Map.class);
                    }
                }
                if (map != null) {
                    boolean enabled = !Boolean.FALSE.equals(map.get("enabled"));
                    if (!enabled) {
                        String reason = map.get("disabled_reason") != null ? String.valueOf(map.get("disabled_reason")) : "DSF Wallet system is currently disabled by store management.";
                        return Map.of("enabled", false, "reason", reason);
                    }
                }
            }
        } catch (Exception e) {
            log.error("Failed to check wallet_settings", e);
        }
        return Map.of("enabled", true);
    }

    // ── CUSTOMER WALLET ENDPOINTS ──

    /** Upper bound for one admin credit or voucher; override with MAX_ADMIN_WALLET_CREDIT. */
    private static double maxAdminCredit() {
        try {
            String v = System.getenv("MAX_ADMIN_WALLET_CREDIT");
            return v != null && !v.isBlank() ? Double.parseDouble(v) : 5000.0;
        } catch (NumberFormatException e) {
            return 5000.0;
        }
    }

    /** Wallet money movements by staff must be traceable in the audit log. */
    private void writeWalletAudit(String action, String targetId, Authentication authentication, Map<String, Object> details) {
        try {
            String actorId = authentication != null && authentication.getPrincipal() != null ? String.valueOf(authentication.getPrincipal()) : null;
            String json = new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(details);
            jdbcTemplate.update(
                    "INSERT INTO audit_logs (id, action, actor_id, target_type, target_id, metadata, created_at) VALUES (?, ?, ?, 'wallet', ?, CAST(? AS jsonb), NOW())",
                    UUID.randomUUID(), action, actorId, targetId.length() > 250 ? targetId.substring(0, 250) : targetId, json);
        } catch (Exception e) {
            log.error("Failed to write wallet audit log for {}", action, e);
        }
    }

    /** Only local development may credit top-ups without Razorpay verification. */
    private static boolean unverifiedTopUpAllowed() {
        return "true".equalsIgnoreCase(System.getenv("ALLOW_UNVERIFIED_WALLET_TOPUP"));
    }

    @GetMapping("/user/wallet")
    public ResponseEntity<Map<String, Object>> getWallet(Authentication authentication) {
        UUID userId = UUID.fromString((String) authentication.getPrincipal());

        Wallet wallet = walletRepository.findByUserId(userId)
                .orElseGet(() -> new Wallet(userId, BigDecimal.ZERO));

        List<WalletTransaction> transactions = walletTransactionRepository.findByUserIdOrderByCreatedAtDesc(userId);

        Map<String, Object> response = new HashMap<>();
        response.put("balance", wallet.getBalance());
        response.put("transactions", transactions);
        return ResponseEntity.ok(response);
    }

    @PostMapping("/user/wallet/create-topup-order")
    public ResponseEntity<Map<String, Object>> createTopUpOrder(@RequestBody Map<String, Object> body, Authentication authentication) {
        Map<String, Object> walletStatus = checkWalletEnabled();
        if (Boolean.FALSE.equals(walletStatus.get("enabled"))) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", walletStatus.get("reason")));
        }

        double amountVal;
        try {
            amountVal = Double.parseDouble(body.getOrDefault("amount", 0).toString());
        } catch (NumberFormatException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", "Invalid top-up amount"));
        }
        // Razorpay's minimum charge is ₹1 (100 paise); smaller amounts used to fail with a 500.
        if (amountVal < 1) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", "Minimum wallet top-up is ₹1"));
        }

        if (amountVal > 50000) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", "Maximum wallet top-up limit per transaction is ₹50,000"));
        }

        long amountInPaise = Math.round(amountVal * 100);
        String receipt = "wal_" + System.currentTimeMillis();

        String razorpayKey = System.getenv("RAZORPAY_KEY_ID");
        String razorpaySecret = System.getenv("RAZORPAY_KEY_SECRET");

        if (razorpayKey != null && !razorpayKey.isBlank() && !razorpayKey.startsWith("fake") &&
            razorpaySecret != null && !razorpaySecret.isBlank() && !razorpaySecret.startsWith("fake")) {
            try {
                com.razorpay.RazorpayClient client = new com.razorpay.RazorpayClient(razorpayKey, razorpaySecret);
                org.json.JSONObject orderRequest = new org.json.JSONObject();
                orderRequest.put("amount", amountInPaise);
                orderRequest.put("currency", "INR");
                orderRequest.put("receipt", receipt);
                orderRequest.put("notes", new org.json.JSONObject()
                        .put("user_id", authentication != null ? String.valueOf(authentication.getPrincipal()) : "")
                        .put("purpose", "wallet_topup"));

                com.razorpay.Order order = client.orders.create(orderRequest);
                return ResponseEntity.ok(Map.of(
                        "success", true,
                        "razorpay_order_id", order.get("id"),
                        "amount", amountInPaise,
                        "key", razorpayKey
                ));
            } catch (Exception e) {
                return ResponseEntity.internalServerError().body(Map.of("success", false, "error", "Failed to create payment order: " + e.getMessage()));
            }
        }

        // Development/Test fallback when Razorpay credentials are not set. Never enabled implicitly:
        // a missing secret in production must not open an unverified top-up path.
        if (!unverifiedTopUpAllowed()) {
            return ResponseEntity.status(503).body(Map.of("success", false, "error", "Wallet top-up is temporarily unavailable"));
        }
        return ResponseEntity.ok(Map.of(
                "success", true,
                "razorpay_order_id", "order_test_" + System.currentTimeMillis(),
                "amount", amountInPaise,
                "key", razorpayKey != null ? razorpayKey : "rzp_test_fallback"
        ));
    }

    @Transactional
    @PostMapping("/user/wallet/topup")
    public ResponseEntity<Map<String, Object>> topUpWallet(@RequestBody Map<String, Object> body, Authentication authentication) {
        Map<String, Object> walletStatus = checkWalletEnabled();
        if (Boolean.FALSE.equals(walletStatus.get("enabled"))) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", walletStatus.get("reason")));
        }

        UUID userId = UUID.fromString((String) authentication.getPrincipal());

        double amountVal = Double.parseDouble(body.getOrDefault("amount", 0).toString());
        String razorpayPaymentId = (String) body.get("razorpay_payment_id");
        String razorpayOrderId = (String) body.get("razorpay_order_id");
        String razorpaySignature = (String) body.get("razorpay_signature");

        if (amountVal <= 0) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", "Invalid top-up amount"));
        }

        if (amountVal > 50000) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", "Top-up amount exceeds maximum threshold of ₹50,000"));
        }

        // Signature Verification
        String razorpaySecret = System.getenv("RAZORPAY_KEY_SECRET");
        boolean isLiveRazorpay = razorpaySecret != null && !razorpaySecret.isBlank() && !razorpaySecret.startsWith("fake");

        // Fail closed: without a real Razorpay secret the payment cannot be verified, so the
        // request body amount must never be credited unless a developer explicitly opted in.
        if (!isLiveRazorpay && !unverifiedTopUpAllowed()) {
            log.error("Wallet top-up rejected for user {}: RAZORPAY_KEY_SECRET is not configured", userId);
            return ResponseEntity.status(503).body(Map.of("success", false, "error", "Wallet top-up is temporarily unavailable"));
        }

        if (isLiveRazorpay) {
            if (razorpayPaymentId == null || razorpayOrderId == null || razorpaySignature == null) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "error", "Missing Razorpay payment parameters for verification"));
            }

            try {
                org.json.JSONObject attributes = new org.json.JSONObject();
                attributes.put("razorpay_order_id", razorpayOrderId);
                attributes.put("razorpay_payment_id", razorpayPaymentId);
                attributes.put("razorpay_signature", razorpaySignature);

                boolean isValidSignature = Utils.verifyPaymentSignature(attributes, razorpaySecret);
                if (!isValidSignature) {
                    log.warn("Wallet topup signature verification failed for user {} order {}", userId, razorpayOrderId);
                    return ResponseEntity.badRequest().body(Map.of("success", false, "error", "Invalid Razorpay payment signature"));
                }
            } catch (Exception e) {
                log.error("Signature verification error for user {}: {}", userId, e.getMessage());
                return ResponseEntity.badRequest().body(Map.of("success", false, "error", "Payment signature verification failed"));
            }
        }

        BigDecimal amount = BigDecimal.valueOf(amountVal);

        if (isLiveRazorpay) {
            // The signature only proves this payment belongs to this Razorpay order. The amount
            // to credit must come from Razorpay, never from the request body.
            try {
                // The Razorpay order must be a wallet top-up created for this user, not a product
                // order (whose payment also marks the shop order paid) or another user's top-up.
                Map<String, Object> rzpOrder = fetchRazorpayOrder(razorpayOrderId);
                if (!isTopUpOrderForUser(rzpOrder, userId)) {
                    log.warn("Wallet topup rejected for user {}: Razorpay order {} is not this user's top-up order", userId, razorpayOrderId);
                    return ResponseEntity.badRequest().body(Map.of("success", false, "error", "Payment is not a wallet top-up payment"));
                }
                BigDecimal paid = RazorpayPaymentCheck.paidAmountRupees(fetchRazorpayPayment(razorpayPaymentId), razorpayOrderId);
                if (paid.compareTo(amount) != 0) {
                    log.warn("Wallet topup amount mismatch for user {} payment {}: requested {}, paid {}",
                            userId, razorpayPaymentId, amount, paid);
                }
                amount = paid;
            } catch (Exception e) {
                log.warn("Wallet topup payment check failed for user {} payment {}: {}", userId, razorpayPaymentId, e.getMessage());
                return ResponseEntity.badRequest().body(Map.of("success", false, "error", "Payment could not be verified with the payment gateway"));
            }
        }

        // Serialise concurrent submissions of the same payment, and lock the wallet row so
        // this read-modify-write cannot overwrite a concurrent order debit.
        if (razorpayPaymentId != null && !razorpayPaymentId.isBlank()) {
            jdbcTemplate.query("SELECT pg_advisory_xact_lock(hashtext(?))", rs -> null, "wallet_topup:" + razorpayPaymentId);
        }
        jdbcTemplate.queryForList("SELECT id FROM wallets WHERE user_id = ? FOR UPDATE", userId);

        // Idempotency Check using DB index (O(1) lookup)
        if (razorpayPaymentId != null && !razorpayPaymentId.isBlank()) {
            boolean alreadyProcessed = walletTransactionRepository.existsByReferenceId(razorpayPaymentId);
            if (alreadyProcessed) {
                Wallet wallet = walletRepository.findByUserId(userId)
                        .orElseGet(() -> new Wallet(userId, BigDecimal.ZERO));
                return ResponseEntity.ok(Map.of(
                        "success", true,
                        "newBalance", wallet.getBalance(),
                        "message", "Payment already processed."
                ));
            }
        }

        Wallet wallet = walletRepository.findByUserId(userId)
                .orElseGet(() -> new Wallet(userId, BigDecimal.ZERO));

        wallet.setBalance(wallet.getBalance().add(amount));
        wallet.setUpdatedAt(OffsetDateTime.now());
        walletRepository.save(wallet);

        WalletTransaction tx = new WalletTransaction(
                userId,
                amount,
                "CREDIT",
                "TOPUP",
                razorpayPaymentId != null ? razorpayPaymentId : "TXN-" + System.currentTimeMillis(),
                "Wallet top-up via Razorpay (" + (razorpayOrderId != null ? razorpayOrderId : "Direct") + ")",
                "SUCCESS"
        );
        walletTransactionRepository.save(tx);

        return ResponseEntity.ok(Map.of(
                "success", true,
                "newBalance", wallet.getBalance(),
                "message", "Successfully added ₹" + amount.toPlainString() + " to your wallet!"
        ));
    }

    /**
     * Top-up orders are created with a "wal_" receipt and, from this release on, a
     * user_id note. Orders created before the note was added carry no note and are
     * accepted on the receipt alone.
     */
    static boolean isTopUpOrderForUser(Map<String, Object> rzpOrder, UUID userId) {
        if (rzpOrder == null) return false;
        Object receipt = rzpOrder.get("receipt");
        if (receipt == null || !String.valueOf(receipt).startsWith("wal_")) return false;
        Object noteUser = rzpOrder.get("note_user_id");
        return noteUser == null || String.valueOf(noteUser).equals(String.valueOf(userId));
    }

    private Map<String, Object> fetchRazorpayOrder(String razorpayOrderId) throws Exception {
        com.razorpay.RazorpayClient client = new com.razorpay.RazorpayClient(
                System.getenv("RAZORPAY_KEY_ID"), System.getenv("RAZORPAY_KEY_SECRET"));
        com.razorpay.Order order = client.orders.fetch(razorpayOrderId);
        Map<String, Object> map = new HashMap<>();
        map.put("receipt", order.has("receipt") ? order.get("receipt") : null);
        org.json.JSONObject json = order.toJson();
        org.json.JSONObject notes = json.optJSONObject("notes");
        if (notes != null && notes.has("user_id")) {
            map.put("note_user_id", notes.optString("user_id"));
        }
        return map;
    }

    private Map<String, Object> fetchRazorpayPayment(String paymentId) throws Exception {
        com.razorpay.RazorpayClient client = new com.razorpay.RazorpayClient(
                System.getenv("RAZORPAY_KEY_ID"), System.getenv("RAZORPAY_KEY_SECRET"));
        com.razorpay.Payment payment = client.payments.fetch(paymentId);
        Map<String, Object> map = new HashMap<>();
        map.put("status", payment.get("status"));
        map.put("order_id", payment.get("order_id"));
        map.put("amount", payment.get("amount"));
        return map;
    }

    @Transactional
    @PostMapping("/user/wallet/redeem-voucher")
    public ResponseEntity<Map<String, Object>> redeemVoucher(@RequestBody Map<String, String> body, Authentication authentication) {
        Map<String, Object> walletStatus = checkWalletEnabled();
        if (Boolean.FALSE.equals(walletStatus.get("enabled"))) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", walletStatus.get("reason")));
        }

        UUID userId = UUID.fromString((String) authentication.getPrincipal());
        String code = body.get("code");

        if (code == null || code.trim().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", "Please enter a valid voucher code"));
        }

        // Lock the voucher row so two concurrent requests cannot both redeem it, and the
        // wallet row so the balance update cannot overwrite a concurrent order debit.
        jdbcTemplate.queryForList("SELECT id FROM wallet_vouchers WHERE LOWER(code) = LOWER(?) FOR UPDATE", code.trim());
        jdbcTemplate.queryForList("SELECT id FROM wallets WHERE user_id = ? FOR UPDATE", userId);
        Optional<WalletVoucher> voucherOpt = walletVoucherRepository.findByCodeIgnoreCase(code.trim());
        if (voucherOpt.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", "Invalid or expired voucher code"));
        }

        WalletVoucher voucher = voucherOpt.get();
        if (Boolean.TRUE.equals(voucher.getIsRedeemed())) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", "This voucher has already been redeemed"));
        }

        if (voucher.getExpiryDate() != null && voucher.getExpiryDate().isBefore(OffsetDateTime.now())) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", "This voucher has expired"));
        }

        if (voucher.getAssignedUserId() != null && !voucher.getAssignedUserId().equals(userId)) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", "This voucher is assigned to another customer"));
        }

        // Credit to customer wallet
        Wallet wallet = walletRepository.findByUserId(userId)
                .orElseGet(() -> new Wallet(userId, BigDecimal.ZERO));

        wallet.setBalance(wallet.getBalance().add(voucher.getAmount()));
        wallet.setUpdatedAt(OffsetDateTime.now());
        walletRepository.save(wallet);

        // Mark voucher redeemed
        voucher.setIsRedeemed(true);
        voucher.setRedeemedByUserId(userId);
        voucher.setRedeemedAt(OffsetDateTime.now());
        walletVoucherRepository.save(voucher);

        // Record transaction
        WalletTransaction tx = new WalletTransaction(
                userId,
                voucher.getAmount(),
                "CREDIT",
                "VOUCHER",
                voucher.getCode(),
                "Redeemed Voucher: " + (voucher.getTitle() != null ? voucher.getTitle() : voucher.getCode()),
                "SUCCESS"
        );
        walletTransactionRepository.save(tx);

        return ResponseEntity.ok(Map.of(
                "success", true,
                "amount", voucher.getAmount(),
                "newBalance", wallet.getBalance(),
                "message", "Successfully redeemed ₹" + voucher.getAmount() + " voucher!"
        ));
    }

    // ── SUPERADMIN WALLET & VOUCHER ENDPOINTS ──

    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN') and hasAuthority('manage_wallet')")
    @Transactional
    @PostMapping("/admin/wallet/credit")
    public ResponseEntity<Map<String, Object>> adminDirectCredit(@RequestBody Map<String, Object> body, Authentication authentication) {
        List<String> targetUserIds = new ArrayList<>();
        if (body.containsKey("userIds") && body.get("userIds") instanceof List) {
            targetUserIds = (List<String>) body.get("userIds");
        } else if (body.containsKey("userId") && body.get("userId") != null) {
            targetUserIds.add((String) body.get("userId"));
        }

        double amountVal;
        try {
            amountVal = Double.parseDouble(body.getOrDefault("amount", 0).toString());
        } catch (NumberFormatException e) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", "Invalid amount"));
        }
        String remark = (String) body.getOrDefault("remark", "Admin Credit");

        if (targetUserIds.isEmpty() || amountVal <= 0) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", "Invalid user ID(s) or amount"));
        }
        if (amountVal > maxAdminCredit()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", "A single wallet credit cannot exceed ₹" + (long) maxAdminCredit()));
        }
        if (targetUserIds.size() > 50) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", "Credit at most 50 customers per request"));
        }
        if (remark == null || remark.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", "A reason is required for wallet credits"));
        }

        BigDecimal amount = BigDecimal.valueOf(amountVal);
        String refPrefix = "ADMIN-" + System.currentTimeMillis();

        for (int i = 0; i < targetUserIds.size(); i++) {
            UUID targetUserId = UUID.fromString(targetUserIds.get(i));
            Wallet wallet = walletRepository.findByUserId(targetUserId)
                    .orElseGet(() -> new Wallet(targetUserId, BigDecimal.ZERO));

            wallet.setBalance(wallet.getBalance().add(amount));
            wallet.setUpdatedAt(OffsetDateTime.now());
            walletRepository.save(wallet);

            WalletTransaction tx = new WalletTransaction(
                    targetUserId,
                    amount,
                    "CREDIT",
                    "ADMIN_CREDIT",
                    refPrefix + "-" + i,
                    remark,
                    "SUCCESS"
            );
            walletTransactionRepository.save(tx);
        }

        writeWalletAudit("WALLET_ADMIN_CREDIT", String.join(",", targetUserIds), authentication,
                Map.of("amount", amountVal, "customers", targetUserIds.size(), "remark", remark, "reference", refPrefix));

        return ResponseEntity.ok(Map.of(
                "success", true,
                "message", "Credited ₹" + amountVal + " to " + targetUserIds.size() + " customer(s) successfully!"
        ));
    }

    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN') and hasAuthority('manage_wallet')")
    @Transactional
    @PostMapping("/admin/wallet/vouchers")
    public ResponseEntity<Map<String, Object>> createVoucher(@RequestBody Map<String, Object> body, Authentication authentication) {
        String baseCode = (String) body.get("code");
        String title = (String) body.get("title");
        double amountVal = Double.parseDouble(body.getOrDefault("amount", 0).toString());

        List<String> assignedUserIds = new ArrayList<>();
        if (body.containsKey("assignedUserIds") && body.get("assignedUserIds") instanceof List) {
            assignedUserIds = (List<String>) body.get("assignedUserIds");
        } else if (body.containsKey("assignedUserId") && body.get("assignedUserId") != null) {
            String auId = (String) body.get("assignedUserId");
            if (!auId.isBlank()) {
                assignedUserIds.add(auId);
            }
        }

        if (baseCode == null || baseCode.isBlank() || amountVal <= 0) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", "Code and positive amount are required"));
        }
        if (amountVal > maxAdminCredit()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", "A voucher cannot exceed ₹" + (long) maxAdminCredit()));
        }

        baseCode = baseCode.trim().toUpperCase();

        UUID createdBy = null;
        if (authentication != null && authentication.getPrincipal() != null) {
            try {
                createdBy = UUID.fromString((String) authentication.getPrincipal());
            } catch (Exception ignored) {}
        }

        List<WalletVoucher> createdVouchers = new ArrayList<>();

        if (assignedUserIds.isEmpty()) {
            if (walletVoucherRepository.findByCodeIgnoreCase(baseCode).isPresent()) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "error", "Voucher code '" + baseCode + "' already exists. Please use a unique code."));
            }

            // Global voucher
            WalletVoucher voucher = new WalletVoucher();
            voucher.setCode(baseCode);
            voucher.setTitle(title != null ? title : "Wallet Bonus Voucher");
            voucher.setAmount(BigDecimal.valueOf(amountVal));
            voucher.setCreatedAt(OffsetDateTime.now());
            voucher.setCreatedBy(createdBy);
            walletVoucherRepository.save(voucher);
            createdVouchers.add(voucher);
        } else {
            // Multiple user-specific vouchers
            for (int i = 0; i < assignedUserIds.size(); i++) {
                String userIdStr = assignedUserIds.get(i);
                WalletVoucher voucher = new WalletVoucher();
                // If more than 1 user, append a suffix to keep codes unique
                String targetCode = assignedUserIds.size() > 1 ? baseCode + "-" + (i + 1) : baseCode;

                if (walletVoucherRepository.findByCodeIgnoreCase(targetCode).isPresent()) {
                    return ResponseEntity.badRequest().body(Map.of("success", false, "error", "Voucher code '" + targetCode + "' already exists. Please use a unique code."));
                }

                voucher.setCode(targetCode);
                voucher.setTitle(title != null ? title : "Wallet Bonus Voucher");
                voucher.setAmount(BigDecimal.valueOf(amountVal));
                voucher.setCreatedAt(OffsetDateTime.now());
                voucher.setCreatedBy(createdBy);

                UUID uid = UUID.fromString(userIdStr);
                voucher.setAssignedUserId(uid);
                userRepository.findById(uid).ifPresent(u -> voucher.setAssignedUserEmail(u.getEmail()));

                walletVoucherRepository.save(voucher);
                createdVouchers.add(voucher);
            }
        }

        writeWalletAudit("WALLET_VOUCHER_ISSUED", baseCode, authentication,
                Map.of("amount", amountVal, "count", createdVouchers.size(), "assigned_users", assignedUserIds.size()));
        return ResponseEntity.ok(Map.of("success", true, "vouchers", createdVouchers, "message", "Generated " + createdVouchers.size() + " voucher(s)"));
    }

    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN') and (hasAuthority('manage_wallet') or hasAuthority('view_wallet_audit'))")
    @GetMapping("/admin/wallet/vouchers")
    public ResponseEntity<List<WalletVoucher>> getAllVouchers() {
        List<WalletVoucher> list = walletVoucherRepository.findAllByOrderByCreatedAtDesc();
        list.forEach(v -> {
            if (v.getAssignedUserId() != null && (v.getAssignedUserEmail() == null || v.getAssignedUserEmail().isBlank())) {
                userRepository.findById(v.getAssignedUserId()).ifPresent(u -> v.setAssignedUserEmail(u.getEmail()));
            }
        });
        return ResponseEntity.ok(list);
    }

    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN') and (hasAuthority('manage_wallet') or hasAuthority('view_wallet_audit'))")
    @GetMapping("/admin/wallet/transactions")
    public ResponseEntity<List<WalletTransaction>> getAllWalletTransactions() {
        return ResponseEntity.ok(walletTransactionRepository.findAllByOrderByCreatedAtDesc());
    }

    @GetMapping("/user/wallet/vouchers")
    public ResponseEntity<List<WalletVoucher>> getMyVouchers(Authentication authentication) {
        UUID userId = UUID.fromString((String) authentication.getPrincipal());
        return ResponseEntity.ok(walletVoucherRepository.findAvailableAndAssignedVouchers(userId));
    }
}
