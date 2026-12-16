const { test, expect } = require('@playwright/test');
const { setupMocks, mockLoggedIn, injectAuthToken, API, MOCK_USER } = require('./helpers/mockApi');

test.describe('Checkout flow', () => {
  test.beforeEach(async ({ page }) => {
    await setupMocks(page);
  });

  test('unauthenticated user is redirected away from /checkout', async ({ page }) => {
    await page.goto('/checkout');
    await page.waitForLoadState('networkidle');
    await expect(page).not.toHaveURL(/checkout/, { timeout: 5000 });
  });

  test('authenticated user can reach checkout', async ({ page }) => {
    await injectAuthToken(page);
    await mockLoggedIn(page);

    // Mock cart with items so checkout doesn't redirect to cart
    await page.route(`${API}/cart*`, route =>
      route.fulfill({
        json: {
          items: [{ id: 'ci-1', product_id: 'prod-1', product_name: 'Premium Foil', quantity: 1, price: 299, subtotal: 299 }],
          total: 299,
          subtotal: 299,
        },
      })
    );

    // Mock addresses
    await page.route(`${API}/users/addresses*`, route =>
      route.fulfill({ json: [] })
    );
    await page.route(`${API}/addresses*`, route =>
      route.fulfill({ json: [] })
    );

    await page.goto('/checkout');
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveURL(/checkout/);
  });

  test('checkout page renders for logged-in user without crashing', async ({ page }) => {
    await injectAuthToken(page);
    await mockLoggedIn(page);

    await page.route(`${API}/cart*`, route =>
      route.fulfill({
        json: {
          items: [{ id: 'ci-1', product_id: 'prod-1', product_name: 'Premium Foil', quantity: 1, price: 299, subtotal: 299 }],
          total: 299,
          subtotal: 299,
        },
      })
    );
    // Address endpoint used by addressService
    await page.route(`${API}/user/addresses*`, route => route.fulfill({ json: [] }));

    const errors = [];
    page.on('pageerror', err => errors.push(err.message));

    await page.goto('/checkout');
    await page.waitForLoadState('networkidle');

    // Should stay on /checkout
    await expect(page).toHaveURL(/checkout/);

    // No fatal JS errors
    const fatal = errors.filter(
      e => !e.includes('posthog') && !e.includes('emergent') && !e.includes('PerformanceServerTiming')
    );
    expect(fatal).toHaveLength(0);
  });
});
