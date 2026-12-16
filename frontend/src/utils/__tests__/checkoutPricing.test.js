import { describe, it, expect } from 'vitest';
import {
  DEFAULT_SHIPPING_SETTINGS,
  normalizeShippingSettings,
  calculateCheckoutPricing,
} from '../checkoutPricing';

// --- normalizeShippingSettings ---

describe('normalizeShippingSettings', () => {
  it('uses defaults for empty input', () => {
    const result = normalizeShippingSettings({});
    expect(result.enableShipping).toBe(true);
    expect(result.enableFreeShipping).toBe(true);
    expect(result.freeShippingThreshold).toBe(DEFAULT_SHIPPING_SETTINGS.freeShippingThreshold);
    expect(result.defaultShippingCharge).toBe(DEFAULT_SHIPPING_SETTINGS.defaultShippingCharge);
    expect(result.codEnabled).toBe(true);
    expect(result.codCharge).toBe(DEFAULT_SHIPPING_SETTINGS.codCharge);
  });

  it('disables shipping when shippingRuleStatus is Inactive', () => {
    const result = normalizeShippingSettings({ shippingRuleStatus: 'Inactive' });
    expect(result.enableShipping).toBe(false);
  });

  it('disables COD when codStatus is Inactive', () => {
    const result = normalizeShippingSettings({ codStatus: 'Inactive' });
    expect(result.codEnabled).toBe(false);
  });

  it('accepts snake_case cod charge alias', () => {
    const result = normalizeShippingSettings({ cod_extra_service_charge: 50 });
    expect(result.codCharge).toBe(50);
  });

  it('handles null/undefined gracefully', () => {
    expect(() => normalizeShippingSettings(null)).not.toThrow();
    expect(() => normalizeShippingSettings(undefined)).not.toThrow();
  });
});

// --- calculateCheckoutPricing ---

const defaultSettings = {}; // rely on normalizeShippingSettings defaults
const UPI = 'upi';
const COD = 'cod';

describe('calculateCheckoutPricing — shipping', () => {
  it('charges shipping when subtotal is below free-shipping threshold', () => {
    const { shipping } = calculateCheckoutPricing(500, defaultSettings, UPI);
    expect(shipping).toBe(DEFAULT_SHIPPING_SETTINGS.defaultShippingCharge);
  });

  it('waives shipping at and above the free-shipping threshold', () => {
    const { shipping: atThreshold } = calculateCheckoutPricing(1099, defaultSettings, UPI);
    const { shipping: above } = calculateCheckoutPricing(2000, defaultSettings, UPI);
    expect(atThreshold).toBe(0);
    expect(above).toBe(0);
  });

  it('adds COD charge for cod payment method', () => {
    const { codCharge } = calculateCheckoutPricing(500, defaultSettings, COD);
    expect(codCharge).toBe(DEFAULT_SHIPPING_SETTINGS.codCharge);
  });

  it('no COD charge for upi payment method', () => {
    const { codCharge } = calculateCheckoutPricing(500, defaultSettings, UPI);
    expect(codCharge).toBe(0);
  });
});

describe('calculateCheckoutPricing — coupons', () => {
  it('flat coupon reduces grand total', () => {
    const coupon = { discount_type: 'flat', discount_value: 100 };
    const { discountAmount, grandTotal } = calculateCheckoutPricing(500, defaultSettings, UPI, [coupon]);
    expect(discountAmount).toBe(100);
    // taxable = 400; cgst = sgst = 36; shipping = 70 (400 < 1099); grand = 400+70+36+36 = 542
    expect(grandTotal).toBeCloseTo(542, 1);
  });

  it('percentage coupon with max_discount_limit is capped', () => {
    const coupon = { discount_type: 'percentage', discount_value: 50, max_discount_limit: 80 };
    const { discountAmount } = calculateCheckoutPricing(500, defaultSettings, UPI, [coupon]);
    expect(discountAmount).toBe(80); // 50% of 500 = 250, capped at 80
  });

  it('free_shipping coupon waives shipping regardless of subtotal', () => {
    const coupon = { discount_type: 'free_shipping' };
    const { shipping, freeShippingApplied } = calculateCheckoutPricing(200, defaultSettings, UPI, [coupon]);
    expect(shipping).toBe(0);
    expect(freeShippingApplied).toBe(true);
  });

  // BUG-02 FIX: applying a coupon should not lose free-shipping when
  // the pre-discount subtotal already meets the threshold.
  it('coupon discount does not revoke free shipping earned by pre-discount subtotal', () => {
    const coupon = { discount_type: 'flat', discount_value: 200 };
    // Pre-discount subtotal = 1099 (at threshold) → free shipping earned.
    // Post-discount taxable = 899 — without the fix this would re-trigger shipping.
    const { shipping } = calculateCheckoutPricing(1099, defaultSettings, UPI, [coupon]);
    expect(shipping).toBe(0);
  });

  it('discount cannot exceed subtotal', () => {
    const coupon = { discount_type: 'flat', discount_value: 9999 };
    const { discountAmount, grandTotal } = calculateCheckoutPricing(300, defaultSettings, UPI, [coupon]);
    expect(discountAmount).toBe(300);
    expect(grandTotal).toBeGreaterThanOrEqual(0);
  });
});

describe('calculateCheckoutPricing — GST', () => {
  it('adds 18% GST (9% CGST + 9% SGST) on taxable amount', () => {
    // subtotal 1099 → free shipping, no coupon, UPI
    const { cgst, sgst, grandTotal } = calculateCheckoutPricing(1099, defaultSettings, UPI);
    expect(cgst).toBeCloseTo(1099 * 0.09, 1);
    expect(sgst).toBeCloseTo(cgst, 5);
    expect(grandTotal).toBeCloseTo(1099 + cgst + sgst, 1);
  });
});
