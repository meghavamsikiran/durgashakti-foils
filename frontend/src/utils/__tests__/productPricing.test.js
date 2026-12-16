import { describe, it, expect } from 'vitest';
import { getProductPricing } from '../productPricing';

describe('getProductPricing', () => {
  it('returns zero values for empty/null product', () => {
    const r = getProductPricing({});
    expect(r.basePrice).toBe(0);
    expect(r.hasOffer).toBe(false);
    expect(r.discountPercent).toBe(0);
    expect(getProductPricing(null).basePrice).toBe(0);
  });

  it('returns basePrice as displayPrice when no discount', () => {
    const r = getProductPricing({ price: 500 });
    expect(r.basePrice).toBe(500);
    expect(r.displayPrice).toBe(500);
    expect(r.hasOffer).toBe(false);
  });

  it('applies discount_price when lower than base', () => {
    const r = getProductPricing({ price: 500, discount_price: 400 });
    expect(r.hasOffer).toBe(true);
    expect(r.displayPrice).toBe(400);
  });

  // BUG-28 FIX: discount < 5% should not show a badge (discountPercent stays 0)
  it('suppresses badge when discount is below 5%', () => {
    const r = getProductPricing({ price: 500, discount_price: 490 }); // 2% off
    expect(r.hasOffer).toBe(true);
    expect(r.discountPercent).toBe(0);
  });

  it('shows badge when discount is exactly 5%', () => {
    const r = getProductPricing({ price: 500, discount_price: 475 }); // 5% off
    expect(r.discountPercent).toBe(5);
  });

  it('rounds discount percent to nearest integer', () => {
    const r = getProductPricing({ price: 300, discount_price: 200 }); // 33.33% off
    expect(r.discountPercent).toBe(33);
  });

  it('caps discountPercent at 99', () => {
    const r = getProductPricing({ price: 100, discount_price: 0.5 }); // 99.5% off
    expect(r.discountPercent).toBe(99);
  });

  it('prefers effective_price over discount_price when cheaper', () => {
    const r = getProductPricing({ price: 500, discount_price: 400, effective_price: 350 });
    expect(r.displayPrice).toBe(350);
  });

  it('ignores effective_price when it is higher than base price', () => {
    const r = getProductPricing({ price: 500, discount_price: 400, effective_price: 600 });
    expect(r.displayPrice).toBe(400);
  });

  it('uses base_price field as well as price', () => {
    const r = getProductPricing({ base_price: 800 });
    expect(r.basePrice).toBe(800);
  });
});
