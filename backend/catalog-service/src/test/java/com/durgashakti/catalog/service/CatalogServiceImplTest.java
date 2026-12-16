package com.durgashakti.catalog.service;

import com.durgashakti.catalog.repository.CatalogCategoryRepository;
import com.durgashakti.catalog.repository.CatalogProductRepository;
import com.durgashakti.catalog.repository.CatalogProductReviewRepository;
import com.durgashakti.catalog.repository.CatalogSettingRepository;
import com.durgashakti.common.entity.Product;
import com.durgashakti.common.exception.ApiException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;

import java.math.BigDecimal;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class CatalogServiceImplTest {

    private CatalogProductRepository productRepository;
    private CatalogProductReviewRepository reviewRepository;
    private CatalogServiceImpl service;

    @BeforeEach
    void setUp() {
        productRepository = mock(CatalogProductRepository.class);
        CatalogCategoryRepository categoryRepository = mock(CatalogCategoryRepository.class);
        reviewRepository = mock(CatalogProductReviewRepository.class);
        CatalogSettingRepository settingRepository = mock(CatalogSettingRepository.class);

        service = new CatalogServiceImpl(productRepository, categoryRepository, reviewRepository, settingRepository);
    }

    private Product activeProduct(String name, BigDecimal price) {
        Product p = new Product();
        p.setId(UUID.randomUUID());
        p.setName(name);
        p.setPrice(price);
        p.setIsActive(true);
        p.setStockQuantity(100);
        p.setMediaUrls(new ArrayList<>());
        p.setFeatures(new ArrayList<>());
        return p;
    }

    // --- getProduct ---

    @Test
    void getProductThrowsNotFoundWhenProductDoesNotExist() {
        UUID id = UUID.randomUUID();
        when(productRepository.findById(id)).thenReturn(Optional.empty());

        ApiException ex = assertThrows(ApiException.class, () -> service.getProduct(id));
        assertEquals(HttpStatus.NOT_FOUND, ex.getStatus());
    }

    @Test
    void getProductThrowsNotFoundWhenProductIsInactive() {
        Product inactive = activeProduct("Hidden Product", BigDecimal.TEN);
        inactive.setIsActive(false);
        when(productRepository.findById(inactive.getId())).thenReturn(Optional.of(inactive));
        when(reviewRepository.findByProductIdAndStatusOrderByCreatedAtDesc(any(), eq("published")))
            .thenReturn(List.of());

        ApiException ex = assertThrows(ApiException.class, () -> service.getProduct(inactive.getId()));
        assertEquals(HttpStatus.NOT_FOUND, ex.getStatus());
    }

    @Test
    void getProductReturnsMapWithExpectedFields() {
        Product p = activeProduct("Aluminium Foil 300m", new BigDecimal("499.00"));
        when(productRepository.findById(p.getId())).thenReturn(Optional.of(p));
        when(reviewRepository.findByProductIdAndStatusOrderByCreatedAtDesc(any(), eq("published")))
            .thenReturn(List.of());

        Map<String, Object> result = service.getProduct(p.getId());

        assertEquals("Aluminium Foil 300m", result.get("name"));
        assertEquals(new BigDecimal("499.00"), result.get("price"));
        assertNotNull(result.get("id"));
        assertTrue((Boolean) result.get("is_active"));
    }

    @Test
    void getProductPriceShouldBeExposedCorrectly() {
        Product p = activeProduct("Premium Foil", new BigDecimal("1250.00"));
        p.setDiscountPrice(new BigDecimal("999.00"));
        when(productRepository.findById(p.getId())).thenReturn(Optional.of(p));
        when(reviewRepository.findByProductIdAndStatusOrderByCreatedAtDesc(any(), eq("published")))
            .thenReturn(List.of());

        Map<String, Object> result = service.getProduct(p.getId());

        assertEquals(new BigDecimal("1250.00"), result.get("price"));
        assertEquals(new BigDecimal("999.00"), result.get("discount_price"));
    }

    // --- getProducts pagination ---

    @Test
    void getProductsReturnsEmptyListWhenNoneExist() {
        when(productRepository.findByIsActiveTrue(any(Pageable.class)))
            .thenReturn(new PageImpl<>(List.of()));

        Map<String, Object> result = service.getProducts(1, 20, null);

        List<?> items = (List<?>) result.get("items");
        assertEquals(0, items.size());
        assertEquals(0L, result.get("total"));
    }

    @Test
    void getProductsReturnsCorrectPageMetadata() {
        List<Product> products = List.of(
            activeProduct("Foil A", BigDecimal.valueOf(100)),
            activeProduct("Foil B", BigDecimal.valueOf(200))
        );
        when(productRepository.findByIsActiveTrue(any(Pageable.class)))
            .thenReturn(new PageImpl<>(products, Pageable.ofSize(20), 2));
        when(reviewRepository.findByProductIdAndStatusOrderByCreatedAtDesc(any(), any()))
            .thenReturn(List.of());

        Map<String, Object> result = service.getProducts(1, 20, null);

        assertEquals(1, result.get("page"));
        assertEquals(20, result.get("limit"));
        assertEquals(2L, result.get("total"));
    }

    @Test
    void getProductsWithSearchDelegatesToSearchRepository() {
        when(productRepository.findByIsActiveTrueAndSearchQuery(any(), any(Pageable.class)))
            .thenReturn(new PageImpl<>(List.of()));

        service.getProducts(1, 10, "foil");

        verify(productRepository).findByIsActiveTrueAndSearchQuery(eq("%foil%"), any(Pageable.class));
        verify(productRepository, never()).findByIsActiveTrue(any(Pageable.class));
    }

    @Test
    void getProductsWithBlankSearchFallsBackToAllProducts() {
        when(productRepository.findByIsActiveTrue(any(Pageable.class)))
            .thenReturn(new PageImpl<>(List.of()));

        service.getProducts(1, 10, "   ");

        verify(productRepository).findByIsActiveTrue(any(Pageable.class));
        verify(productRepository, never()).findByIsActiveTrueAndSearchQuery(any(), any());
    }
}
