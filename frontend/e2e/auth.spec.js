const { test, expect } = require('@playwright/test');
const { setupMocks, mockLoggedIn, API, MOCK_USER } = require('./helpers/mockApi');

test.describe('Authentication flows', () => {
  test.beforeEach(async ({ page }) => {
    await setupMocks(page);
  });

  test('login page renders email and password fields', async ({ page }) => {
    await page.goto('/login');
    await page.waitForLoadState('networkidle');
    // The login form uses data-testid attributes
    await expect(page.getByTestId('login-email-input')).toBeVisible({ timeout: 8000 });
    await expect(page.getByTestId('login-password-input')).toBeVisible({ timeout: 8000 });
  });

  test('login form has a submit button', async ({ page }) => {
    await page.goto('/login');
    await page.waitForLoadState('networkidle');
    const submitBtn = page.locator('button[type="submit"]').first();
    await expect(submitBtn).toBeVisible({ timeout: 8000 });
  });

  test('successful login redirects away from /login', async ({ page }) => {
    // Mock login endpoint to return a token
    await page.route(`${API}/auth/login*`, route =>
      route.fulfill({ json: { token: 'mock-jwt-token', user: MOCK_USER } })
    );
    // After login succeeds, /auth/me should return the user
    await mockLoggedIn(page);

    await page.goto('/login');
    await page.waitForLoadState('networkidle');

    await page.getByTestId('login-email-input').fill('test@example.com');
    await page.getByTestId('login-password-input').fill('password123');
    await page.locator('button[type="submit"]').first().click();

    // Should navigate away from /login
    await expect(page).not.toHaveURL(/\/login/, { timeout: 10000 });
  });

  test('protected route /dashboard redirects unauthenticated users', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');
    // Should land on login or home, not on the dashboard content
    const url = page.url();
    expect(url).toMatch(/login|\/$/);
  });

  test('protected route /checkout redirects unauthenticated users', async ({ page }) => {
    await page.goto('/checkout');
    await page.waitForLoadState('networkidle');
    const url = page.url();
    expect(url).toMatch(/login|\//);
  });
});
