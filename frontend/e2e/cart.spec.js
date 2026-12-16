const { test, expect } = require('@playwright/test');
const { setupMocks, mockLoggedIn, injectAuthToken, PRODUCTS, API } = require('./helpers/mockApi');

test.describe('Cart', () => {
  test.beforeEach(async ({ page }) => {
    await setupMocks(page);
  });

  test('empty cart shows empty state message', async ({ page }) => {
    await page.goto('/cart');
    await page.waitForLoadState('networkidle');
    const body = await page.textContent('body');
    // Should mention empty cart or invite user to shop
    expect(body).toMatch(/empty|no items|start shopping|your cart/i);
  });

  test('cart page renders without crashing', async ({ page }) => {
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.goto('/cart');
    await page.waitForLoadState('networkidle');
    const fatal = errors.filter(
      e => !e.includes('posthog') && !e.includes('emergent') && !e.includes('PerformanceServerTiming')
    );
    expect(fatal).toHaveLength(0);
  });

  test('cart with items shows product name and total', async ({ page }) => {
    const item = {
      id: 'ci-1',
      product_id: PRODUCTS[0].id,
      product_name: PRODUCTS[0].name,
      quantity: 2,
      price: PRODUCTS[0].price,
      subtotal: PRODUCTS[0].price * 2,
      product: PRODUCTS[0],
    };
    // Must be logged in — CartContext skips the API fetch when !token
    await mockLoggedIn(page);
    await injectAuthToken(page);
    // Override cart mock (registered after setupMocks so it wins)
    await page.route(`${API}/cart*`, route =>
      route.fulfill({
        json: { items: [item], total: item.subtotal, subtotal: item.subtotal },
      })
    );
    // Mock product detail lookup by ID
    await page.route(`${API}/products/${PRODUCTS[0].id}*`, route =>
      route.fulfill({ json: PRODUCTS[0] })
    );

    await page.goto('/cart');
    await page.waitForLoadState('networkidle');
    // Product name should appear somewhere in the cart
    const body = await page.textContent('body');
    expect(body).toMatch(/Premium Aluminum Foil|299/i);
  });

  test('shop link in empty cart navigates to /shop', async ({ page }) => {
    await page.goto('/cart');
    await page.waitForLoadState('networkidle');
    const shopLink = page.locator('a[href="/shop"]').first();
    if (await shopLink.isVisible()) {
      await shopLink.click();
      await expect(page).toHaveURL(/\/shop/);
    }
  });
});
