package com.durgashakti.admin.controller;

import com.durgashakti.common.entity.Contact;
import com.durgashakti.admin.service.ContactService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api")
public class ContactController {

    private final ContactService contactService;
    private final com.durgashakti.common.security.JwtUtil jwtUtil;
    private final com.durgashakti.common.util.SupabaseStorageService supabaseStorageService;

    public ContactController(
            ContactService contactService, 
            com.durgashakti.common.security.JwtUtil jwtUtil,
            com.durgashakti.common.util.SupabaseStorageService supabaseStorageService) {
        this.contactService = contactService;
        this.jwtUtil = jwtUtil;
        this.supabaseStorageService = supabaseStorageService;
    }

    @PostMapping("/contacts")
    public ResponseEntity<Contact> submitContact(@RequestBody Contact contact) {
        return ResponseEntity.ok(contactService.submitContact(contact));
    }

    @GetMapping("/admin/contacts")
    @PreAuthorize("hasAuthority('view_inquiries')")
    public ResponseEntity<Map<String, Object>> listInquiries(
            @RequestParam(value = "page", defaultValue = "1") int page,
            @RequestParam(value = "limit", defaultValue = "10") int limit,
            @RequestParam(value = "status", required = false) String status,
            @RequestParam(value = "start_date", required = false) String startDate,
            @RequestParam(value = "end_date", required = false) String endDate) {
        
        List<Contact> all = contactService.listInquiries();
        
        java.util.stream.Stream<Contact> stream = all.stream();
        if (status != null && !status.isBlank() && !"all".equalsIgnoreCase(status)) {
            stream = stream.filter(c -> status.equalsIgnoreCase(c.getStatus()));
        }
        // The cases page sends full ISO timestamps; older callers send plain dates (IST calendar days).
        java.time.OffsetDateTime start = parseFilterDate(startDate, false);
        java.time.OffsetDateTime end = parseFilterDate(endDate, true);
        if (start != null) {
            stream = stream.filter(c -> c.getCreatedAt() != null && !c.getCreatedAt().isBefore(start));
        }
        if (end != null) {
            stream = stream.filter(c -> c.getCreatedAt() != null && !c.getCreatedAt().isAfter(end));
        }
        
        List<Contact> filtered = stream
                .sorted((c1, c2) -> {
                    if (c1.getCreatedAt() == null) return 1;
                    if (c2.getCreatedAt() == null) return -1;
                    return c2.getCreatedAt().compareTo(c1.getCreatedAt());
                })
                .collect(java.util.stream.Collectors.toList());
        
        int total = filtered.size();
        int fromIndex = (page - 1) * limit;
        List<Contact> paged = List.of();
        if (fromIndex < total) {
            int toIndex = Math.min(fromIndex + limit, total);
            paged = filtered.subList(fromIndex, toIndex);
        }
        
        Map<String, Object> response = new java.util.HashMap<>();
        response.put("items", paged);
        response.put("total", total);
        
        return ResponseEntity.ok(response);
    }

    @PostMapping("/admin/contacts/{id}/reply")
    @PreAuthorize("hasAuthority('reply_inquiry') or hasAuthority('view_inquiries')")
    public ResponseEntity<Contact> replyToInquiry(
            @PathVariable("id") UUID id,
            @RequestBody Map<String, Object> payload) {
        // The admin page sends reply_message + image_urls; older clients sent "reply".
        Object text = payload.containsKey("reply_message") ? payload.get("reply_message") : payload.get("reply");
        return ResponseEntity.ok(contactService.appendReply(id, "Admin", text != null ? text.toString() : null,
                stringList(payload.get("image_urls"))));
    }

    @PutMapping("/admin/contacts/{id}/status")
    @PreAuthorize("hasAuthority('update_inquiry_status') or hasAuthority('view_inquiries')")
    public ResponseEntity<Contact> updateInquiryStatus(@PathVariable("id") UUID id, @RequestBody Map<String, Object> payload) {
        Object status = payload.get("status");
        return ResponseEntity.ok(contactService.updateStatus(id, status != null ? status.toString() : null));
    }

    @PostMapping("/contacts/{id}/reply")
    public ResponseEntity<Contact> customerReply(@PathVariable("id") UUID id, @RequestBody Map<String, Object> payload,
                                                 org.springframework.security.core.Authentication authentication) {
        Object text = payload.get("reply_message");
        return ResponseEntity.ok(contactService.customerReply(id, emailOf(authentication),
                text != null ? text.toString() : null, stringList(payload.get("attachment_urls"))));
    }

    @PostMapping("/contacts/{id}/reopen")
    public ResponseEntity<Contact> customerReopen(@PathVariable("id") UUID id,
                                                  org.springframework.security.core.Authentication authentication) {
        return ResponseEntity.ok(contactService.customerReopen(id, emailOf(authentication)));
    }

    private String emailOf(org.springframework.security.core.Authentication authentication) {
        if (authentication == null || authentication.getCredentials() == null) {
            throw new com.durgashakti.common.exception.ApiException(org.springframework.http.HttpStatus.UNAUTHORIZED, "Please sign in");
        }
        io.jsonwebtoken.Claims claims = jwtUtil.parseToken((String) authentication.getCredentials());
        return claims.get("email", String.class);
    }

    private static List<String> stringList(Object raw) {
        if (!(raw instanceof List<?> list)) return List.of();
        return list.stream().filter(java.util.Objects::nonNull).map(Object::toString)
                .filter(u -> u.startsWith("https://")).limit(3).toList();
    }

    @GetMapping("/contacts/my")
    public ResponseEntity<Map<String, Object>> getMyTickets(org.springframework.security.core.Authentication authentication) {
        String token = (String) authentication.getCredentials();
        io.jsonwebtoken.Claims claims = jwtUtil.parseToken(token);
        String email = claims.get("email", String.class);
        if (email == null) {
            throw new com.durgashakti.common.exception.ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "Email claim missing in token");
        }
        List<Contact> myTickets = contactService.getMyContactsByEmail(email);
        return ResponseEntity.ok(Map.of("items", myTickets));
    }

    @PostMapping(value = "/contacts/upload", consumes = org.springframework.http.MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Map<String, String>> uploadContactAttachment(@RequestParam("file") org.springframework.web.multipart.MultipartFile file) {
        if (file.isEmpty()) {
            throw new com.durgashakti.common.exception.ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "File is empty");
        }
        String contentType = file.getContentType();
        boolean isImage = contentType != null && contentType.startsWith("image/");
        if (!isImage) {
            throw new com.durgashakti.common.exception.ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "Only image uploads are allowed");
        }
        if (file.getSize() > 2 * 1024 * 1024) {
            throw new com.durgashakti.common.exception.ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "Image size must be less than 2MB");
        }

        try {
            String fileUrl = supabaseStorageService.uploadFile(file, "contacts");
            return ResponseEntity.ok(java.util.Map.of("url", fileUrl));
        } catch (Exception e) {
            throw new com.durgashakti.common.exception.ApiException(org.springframework.http.HttpStatus.INTERNAL_SERVER_ERROR, "Failed to upload file: " + e.getMessage());
        }
    }

    private static java.time.OffsetDateTime parseFilterDate(String value, boolean endOfDay) {
        if (value == null || value.isBlank()) return null;
        String v = value.trim();
        try {
            if (v.length() == 10) {
                java.time.LocalDate d = java.time.LocalDate.parse(v);
                java.time.ZoneId ist = java.time.ZoneId.of("Asia/Kolkata");
                return endOfDay ? d.plusDays(1).atStartOfDay(ist).toOffsetDateTime().minusNanos(1) : d.atStartOfDay(ist).toOffsetDateTime();
            }
            return java.time.OffsetDateTime.parse(v);
        } catch (Exception e) {
            throw new com.durgashakti.common.exception.ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "Invalid date: " + v);
        }
    }
}
