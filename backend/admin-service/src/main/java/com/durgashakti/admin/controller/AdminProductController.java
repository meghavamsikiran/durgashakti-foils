package com.durgashakti.admin.controller;

import com.durgashakti.common.entity.Product;
import com.durgashakti.admin.service.AdminProductService;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Caching;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/admin")
@PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
public class AdminProductController {

    private final AdminProductService adminProductService;
    private final com.durgashakti.admin.service.AuditLogService auditLogService;
    private final com.fasterxml.jackson.databind.ObjectMapper objectMapper;

    public AdminProductController(AdminProductService adminProductService,
                                 com.durgashakti.admin.service.AuditLogService auditLogService,
                                 com.fasterxml.jackson.databind.ObjectMapper objectMapper) {
        this.adminProductService = adminProductService;
        this.auditLogService = auditLogService;
        this.objectMapper = objectMapper;
    }

    @GetMapping("/products")
    @PreAuthorize("hasAuthority('view_products')")
    public ResponseEntity<Map<String, Object>> listAll(
            @RequestParam(value = "page", defaultValue = "1") int page,
            @RequestParam(value = "limit", defaultValue = "20") int limit,
            @RequestParam(value = "search", required = false) String search,
            @RequestParam(value = "category", required = false) String category,
            @RequestParam(value = "is_active", required = false) Boolean isActive,
            @RequestParam(value = "stock", required = false) String stock) {
        
        List<Product> allProducts = adminProductService.listAll();
        
        List<Product> filtered = allProducts.stream()
                .filter(p -> {
                    if (search != null && !search.trim().isEmpty()) {
                        String term = search.toLowerCase().trim();
                        boolean matchName = p.getName() != null && p.getName().toLowerCase().contains(term);
                        boolean matchSku = p.getVariantSku() != null && p.getVariantSku().toLowerCase().contains(term);
                        boolean matchBatch = p.getBatchNo() != null && p.getBatchNo().toLowerCase().contains(term);
                        boolean matchCat = p.getCategory() != null && p.getCategory().toLowerCase().contains(term);
                        if (!matchName && !matchSku && !matchBatch && !matchCat) return false;
                    }
                    if (category != null && !category.trim().isEmpty()) {
                        if (p.getCategory() == null || !p.getCategory().equalsIgnoreCase(category)) return false;
                    }
                    if (isActive != null) {
                        if (p.getIsActive() == null || !p.getIsActive().equals(isActive)) return false;
                    }
                    if (stock != null && !stock.trim().isEmpty()) {
                        String s = stock.toLowerCase();
                        int qty = p.getStockQuantity() != null ? p.getStockQuantity() : 0;
                        if ("in".equals(s)) {
                            if (qty <= 0) return false;
                        } else if ("out".equals(s)) {
                            if (qty > 0) return false;
                        } else if ("low".equals(s)) {
                            int threshold = p.getLowStockThreshold() != null ? p.getLowStockThreshold() : 20;
                            if (qty <= 0 || qty > threshold) return false;
                        }
                    }
                    return true;
                })
                .sorted((a, b) -> {
                    if (a.getCreatedAt() == null && b.getCreatedAt() == null) return 0;
                    if (a.getCreatedAt() == null) return 1;
                    if (b.getCreatedAt() == null) return -1;
                    return b.getCreatedAt().compareTo(a.getCreatedAt());
                })
                .collect(Collectors.toList());

        int total = filtered.size();
        int fromIndex = (page - 1) * limit;
        List<Product> paginated;
        if (fromIndex >= total) {
            paginated = Collections.emptyList();
        } else {
            paginated = filtered.subList(fromIndex, Math.min(fromIndex + limit, total));
        }

        Map<String, Object> response = new java.util.HashMap<>();
        response.put("items", paginated);
        response.put("total", total);
        response.put("page", page);
        response.put("limit", limit);
        
        return ResponseEntity.ok(response);
    }

    @PostMapping("/products")
    @PreAuthorize("hasAuthority('create_products') or hasAuthority('edit_products')")
    @CacheEvict(value = "product", allEntries = true)
    public ResponseEntity<Product> createProduct(@RequestBody Product product) {
        validateProduct(product, true);
        Product created = adminProductService.createProduct(product);
        auditLogService.logAction("PRODUCT_CREATED", "product", created.getId() != null ? created.getId().toString() : "N/A",
                Map.of("name", created.getName() != null ? created.getName() : "N/A",
                       "price", created.getPrice() != null ? created.getPrice() : 0,
                       "category", created.getCategory() != null ? created.getCategory() : "N/A",
                       "stock_quantity", created.getStockQuantity() != null ? created.getStockQuantity() : 0));
        return ResponseEntity.ok(created);
    }

    /**
     * The admin "Add Item" form posts the shared product fields plus one row per size variant.
     * This endpoint was missing (the form always got a 404); each variant becomes its own product.
     */
    @PostMapping("/products/bulk")
    @PreAuthorize("hasAuthority('create_products') or hasAuthority('edit_products')")
    @CacheEvict(value = "product", allEntries = true)
    @SuppressWarnings("unchecked")
    public ResponseEntity<Map<String, Object>> createProductsBulk(@RequestBody Map<String, Object> payload) {
        Object rawVariants = payload.get("variants");
        if (!(rawVariants instanceof List<?> variants) || variants.isEmpty()) {
            throw new com.durgashakti.common.exception.ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "At least one variant is required");
        }
        if (variants.size() > 20) {
            throw new com.durgashakti.common.exception.ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "At most 20 variants per request");
        }
        Map<String, Object> base = new java.util.HashMap<>(payload);
        base.remove("variants");
        String baseName = base.get("name") != null ? base.get("name").toString().trim() : "";

        List<Product> toCreate = new ArrayList<>();
        Set<String> skus = new HashSet<>();
        for (Object v : variants) {
            if (!(v instanceof Map<?, ?> variantRaw)) {
                throw new com.durgashakti.common.exception.ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "Invalid variant row");
            }
            Map<String, Object> variant = (Map<String, Object>) variantRaw;
            Map<String, Object> merged = new java.util.HashMap<>(base);
            String size = variant.get("size") != null ? variant.get("size").toString().trim() : "";
            merged.put("size", size);
            merged.put("variant_sku", variant.get("sku"));
            merged.put("price", variant.get("price"));
            merged.put("discount_price", variant.get("discount_price"));
            merged.put("stock_quantity", variant.get("stock_quantity"));
            merged.put("in_stock", variant.get("stock_quantity") != null && Double.parseDouble(String.valueOf(variant.get("stock_quantity"))) > 0);
            if (variant.get("badge") != null) merged.put("badge", variant.get("badge"));
            if (variants.size() > 1 && !size.isEmpty() && !baseName.toLowerCase().endsWith(size.toLowerCase())) {
                merged.put("name", baseName + " - " + size);
            }
            Product product = objectMapper.convertValue(merged, Product.class);
            validateProduct(product, true);
            String sku = product.getVariantSku() != null ? product.getVariantSku().trim().toUpperCase() : "";
            if (!sku.isEmpty() && !skus.add(sku)) {
                throw new com.durgashakti.common.exception.ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "Duplicate SKU " + sku);
            }
            toCreate.add(product);
        }

        List<Map<String, Object>> created = new ArrayList<>();
        for (Product product : toCreate) {
            Product saved = adminProductService.createProduct(product);
            auditLogService.logAction("PRODUCT_CREATED", "product", saved.getId() != null ? saved.getId().toString() : "N/A",
                    Map.of("name", saved.getName() != null ? saved.getName() : "N/A",
                           "price", saved.getPrice() != null ? saved.getPrice() : 0,
                           "stock_quantity", saved.getStockQuantity() != null ? saved.getStockQuantity() : 0));
            created.add(Map.of("id", String.valueOf(saved.getId()), "name", String.valueOf(saved.getName())));
        }
        return ResponseEntity.ok(Map.of("created", created, "count", created.size()));
    }

    @PutMapping("/products/{id}")
    @PreAuthorize("hasAuthority('edit_products')")
    @CacheEvict(value = "product", key = "#id")
    public ResponseEntity<Product> updateProduct(@PathVariable("id") UUID id, @RequestBody Product product) {
        validateProduct(product, false);
        Product updated = adminProductService.updateProduct(id, product);
        auditLogService.logAction("PRODUCT_UPDATED", "product", id.toString(),
                Map.of("name", updated.getName() != null ? updated.getName() : "N/A",
                       "price", updated.getPrice() != null ? updated.getPrice() : 0,
                       "category", updated.getCategory() != null ? updated.getCategory() : "N/A",
                       "stock_quantity", updated.getStockQuantity() != null ? updated.getStockQuantity() : 0));
        return ResponseEntity.ok(updated);
    }

    @PutMapping("/products/{id}/status")
    @PreAuthorize("hasAuthority('edit_products')")
    @CacheEvict(value = "product", key = "#id")
    public ResponseEntity<Product> updateProductStatus(@PathVariable("id") UUID id, @RequestBody Map<String, Object> payload) {
        if (!(payload.get("is_active") instanceof Boolean)) {
            throw new com.durgashakti.common.exception.ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "is_active must be true or false");
        }
        Boolean isActive = (Boolean) payload.get("is_active");
        Product updated = adminProductService.updateProductStatus(id, isActive);
        auditLogService.logAction("PRODUCT_STATUS_TOGGLED", "product", id.toString(),
                Map.of("is_active", Boolean.TRUE.equals(isActive), "name", updated.getName() != null ? updated.getName() : "N/A"));
        return ResponseEntity.ok(updated);
    }

    @DeleteMapping("/products/{id}")
    @PreAuthorize("hasAuthority('delete_products') or hasAuthority('edit_products')")
    @CacheEvict(value = "product", key = "#id")
    public ResponseEntity<Void> deleteProduct(@PathVariable("id") UUID id) {
        adminProductService.deleteProduct(id);
        auditLogService.logAction("PRODUCT_DELETED", "product", id.toString(),
                Map.of("message", "Product deleted by admin"));
        return ResponseEntity.noContent().build();
    }

    /** The Stock page calls this to add or remove units (it previously returned 404). */
    @PostMapping("/products/{id}/inventory")
    @PreAuthorize("hasAuthority('update_stock') or hasAuthority('edit_products')")
    @CacheEvict(value = "product", key = "#id")
    public ResponseEntity<Product> adjustInventory(@PathVariable("id") UUID id, @RequestBody Map<String, Object> payload) {
        Object raw = payload.get("delta");
        int delta;
        try {
            double d = Double.parseDouble(String.valueOf(raw));
            if (d != Math.rint(d)) throw new NumberFormatException();
            delta = (int) d;
        } catch (Exception e) {
            throw new com.durgashakti.common.exception.ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "delta must be a whole number");
        }
        if (delta == 0 || Math.abs(delta) > 100000) {
            throw new com.durgashakti.common.exception.ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "delta must be between -100000 and 100000 and not zero");
        }
        Product updated = adminProductService.adjustStock(id, delta);
        auditLogService.logAction("PRODUCT_STOCK_ADJUSTED", "product", id.toString(),
                Map.of("delta", delta, "stock_quantity", updated.getStockQuantity() != null ? updated.getStockQuantity() : 0,
                       "name", updated.getName() != null ? updated.getName() : "N/A"));
        return ResponseEntity.ok(updated);
    }

    private static void validateProduct(Product p, boolean creating) {
        java.util.List<String> errors = new java.util.ArrayList<>();
        if (creating || p.getName() != null) {
            if (p.getName() == null || p.getName().isBlank()) errors.add("Product name is required");
            else if (p.getName().length() > 200) errors.add("Product name must be at most 200 characters");
        }
        if (creating && p.getPrice() == null) errors.add("Price is required");
        if (p.getPrice() != null && p.getPrice().signum() <= 0) errors.add("Price must be greater than 0");
        if (p.getDiscountPrice() != null) {
            if (p.getDiscountPrice().signum() < 0) errors.add("Discount price cannot be negative");
            if (p.getPrice() != null && p.getDiscountPrice().compareTo(p.getPrice()) > 0) errors.add("Discount price cannot be higher than the price");
        }
        if (p.getStockQuantity() != null && p.getStockQuantity() < 0) errors.add("Stock quantity cannot be negative");
        if (!errors.isEmpty()) {
            throw new com.durgashakti.common.exception.ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, String.join("; ", errors));
        }
    }
}
