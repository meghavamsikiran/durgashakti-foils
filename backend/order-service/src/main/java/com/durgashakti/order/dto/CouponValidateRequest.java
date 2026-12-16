package com.durgashakti.order.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.PositiveOrZero;
import lombok.Data;


import java.util.List;

@Data
public class CouponValidateRequest {
    @NotEmpty(message = "At least one coupon code is required")
    private List<String> codes;

    @JsonProperty("cart_subtotal")
    @PositiveOrZero(message = "Cart subtotal cannot be negative")
    private double cartSubtotal;

    public List<String> getCodes() {
        return codes;
    }

    public void setCodes(List<String> codes) {
        this.codes = codes;
    }

    public double getCartSubtotal() {
        return cartSubtotal;
    }

    public void setCartSubtotal(double cartSubtotal) {
        this.cartSubtotal = cartSubtotal;
    }
}
