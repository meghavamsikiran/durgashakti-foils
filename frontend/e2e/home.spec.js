const { test, expect } = require('@playwright/test');
const { setupMocks } = require('./helpers/mockApi');

test.describe('Home page', () => {
  test.beforeEach(async ({ page }) => {
    await setupMocks(page);
  });

  test('loads with correct title', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/DurgaShakti/i);
  });

  test('renders the navbar', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    // Navbar should be visible (not on admin/landing paths)
    const navbar = page.locator('nav, header').first();
    await expect(navbar).toBeVisible();
  });

  test('shop link navigates to /shop', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    // Find any link pointing to /shop
    const shopLink = page.locator('a[href="/shop"]').first();
    await shopLink.click();
    await expect(page).toHaveURL(/\/shop/);
  });

  test('renders without JS errors that crash the app', async ({ page }) => {
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    // Filter out known benign third-party errors
    const fatal = errors.filter(
      e => !e.includes('posthog') && !e.includes('emergent') && !e.includes('PerformanceServerTiming')
    );
    expect(fatal).toHaveLength(0);
  });

  test('404 route shows not-found page', async ({ page }) => {
    await page.goto('/this-route-does-not-exist-xyz');
    await page.waitForLoadState('networkidle');
    const body = await page.textContent('body');
    expect(body).toMatch(/not found|404|doesn't exist/i);
  });
});
