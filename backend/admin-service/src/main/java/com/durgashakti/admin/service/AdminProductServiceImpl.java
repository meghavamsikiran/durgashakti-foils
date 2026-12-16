package com.durgashakti.admin.service;

import com.durgashakti.common.entity.Product;
import com.durgashakti.admin.repository.AdminProductRepository;
import com.durgashakti.common.exception.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

@Service
@Transactional
public class AdminProductServiceImpl implements AdminProductService {

    private final AdminProductRepository productRepository;

    public AdminProductServiceImpl(AdminProductRepository productRepository) {
        this.productRepository = productRepository;
    }

    @Override
    @Transactional(readOnly = true)
    public List<Product> listAll() {
        return productRepository.findAll();
    }

    @Override
    public Product createProduct(Product product) {
        product.setCreatedAt(OffsetDateTime.now());
        product.setUpdatedAt(OffsetDateTime.now());
        return productRepository.save(product);
    }

    @Override
    public Product updateProduct(UUID id, Product updatedProduct) {
        Product p = productRepository.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Product not found"));

        p.setName(updatedProduct.getName());
        p.setDescription(updatedProduct.getDescription());
        p.setPrice(updatedProduct.getPrice());
        p.setDiscountPrice(updatedProduct.getDiscountPrice());
        p.setStockQuantity(updatedProduct.getStockQuantity());
        p.setIsActive(updatedProduct.getIsActive());
        p.setVariantSku(updatedProduct.getVariantSku());
        p.setBatchNo(updatedProduct.getBatchNo());
        p.setImageUrl(updatedProduct.getImageUrl());
        p.setMediaUrls(updatedProduct.getMediaUrls());
        p.setFeatures(updatedProduct.getFeatures());
        p.setCategory(updatedProduct.getCategory());
        p.setSize(updatedProduct.getSize());
        p.setThickness(updatedProduct.getThickness());
        p.setBadge(updatedProduct.getBadge());
        p.setWidth(updatedProduct.getWidth());
        p.setUpdatedAt(OffsetDateTime.now());

        return productRepository.save(p);
    }

    @Override
    public Product updateProductStatus(UUID id, Boolean isActive) {
        Product p = productRepository.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Product not found"));
        p.setIsActive(isActive);
        p.setUpdatedAt(OffsetDateTime.now());
        return productRepository.save(p);
    }

    @Override
    public Product adjustStock(UUID id, int delta) {
        Product p = productRepository.findByIdWithLock(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Product not found"));
        int current = p.getStockQuantity() != null ? p.getStockQuantity() : 0;
        int next = current + delta;
        if (next < 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Cannot remove " + Math.abs(delta) + " units; only " + current + " in stock.");
        }
        p.setStockQuantity(next);
        p.setInStock(next > 0);
        p.setUpdatedAt(OffsetDateTime.now());
        return productRepository.save(p);
    }

    @Override
    public void deleteProduct(UUID id) {
        Product p = productRepository.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Product not found"));
        productRepository.delete(p);
    }
}
