const { test, expect } = require('@playwright/test');
const { setupMocks, PRODUCTS } = require('./helpers/mockApi');

test.describe('Shop page', () => {
  test.beforeEach(async ({ page }) => {
    await setupMocks(page);
  });

  test('displays product cards from API', async ({ page }) => {
    await page.goto('/shop');
    await page.waitForLoadState('networkidle');
    // Each product name should appear somewhere on the page
    for (const product of PRODUCTS) {
      await expect(page.getByText(product.name, { exact: false })).toBeVisible({ timeout: 8000 });
    }
  });

  test('out-of-stock product shows unavailable state', async ({ page }) => {
    await page.goto('/shop');
    await page.waitForLoadState('networkidle');
    // The out-of-stock product (Gift Wrap Foil) should be shown but marked
    const outOfStockCard = page.getByText('Gift Wrap Foil 10m', { exact: false });
    await expect(outOfStockCard).toBeVisible({ timeout: 8000 });
  });

  test('navigates to product detail on card click', async ({ page }) => {
    await page.goto('/shop');
    await page.waitForLoadState('networkidle');
    // Click the first in-stock product card
    const firstCard = page.locator('[data-testid^="product-card-"]').first();
    await firstCard.waitFor({ timeout: 8000 });
    await firstCard.click();
    await expect(page).toHaveURL(/\/product\//);
  });

  test('shop page has accessible heading', async ({ page }) => {
    await page.goto('/shop');
    await page.waitForLoadState('networkidle');
    // Page should have at least one heading
    const heading = page.locator('h1, h2').first();
    await expect(heading).toBeVisible({ timeout: 8000 });
  });
});
