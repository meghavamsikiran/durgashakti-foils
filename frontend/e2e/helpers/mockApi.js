/**
 * Shared API mock helper for Playwright E2E tests.
 * All calls go to http://localhost:8080/api (CRA dev + served build both
 * resolve to that origin when hostname === 'localhost').
 */

const API = 'http://localhost:8080/api';

const PRODUCTS = [
  {
    id: 'prod-1',
    name: 'Premium Aluminum Foil 25m',
    price: 299,
    sale_price: null,
    stock_quantity: 50,
    in_stock: true,
    category: 'Household',
    description: 'High quality aluminum foil for everyday use.',
    images: [],
    variants: [],
    applicable_coupons: [],
    average_rating: 4.5,
    review_count: 12,
  },
  {
    id: 'prod-2',
    name: 'Heavy Duty Foil 50m',
    price: 549,
    sale_price: 499,
    stock_quantity: 20,
    in_stock: true,
    category: 'Industrial',
    description: 'Extra thick foil for industrial packaging.',
    images: [],
    variants: [],
    applicable_coupons: [],
    average_rating: 4.2,
    review_count: 8,
  },
  {
    id: 'prod-3',
    name: 'Gift Wrap Foil 10m',
    price: 149,
    sale_price: null,
    stock_quantity: 0,
    in_stock: false,
    category: 'Gifting',
    description: 'Decorative foil for gift wrapping.',
    images: [],
    variants: [],
    applicable_coupons: [],
    average_rating: 4.0,
    review_count: 3,
  },
];

const MOCK_USER = {
  id: 'user-1',
  email: 'test@example.com',
  full_name: 'Test User',
  phone: '9999999999',
  role: 'user',
  wallet_balance: 500,
  wishlist: [],
  addresses: [],
  permissions: {},
};

const SETTINGS = {
  popup_banner: { enabled: false, custom_banners: [], promoted_coupons: [] },
  free_shipping_threshold: 999,
  cod_enabled: true,
  wallet_enabled: true,
};

/** Install baseline mocks for every route. Call in beforeEach. */
async function setupMocks(page) {
  // Catch-all fallback — prevents network errors for unmocked endpoints
  await page.route(`${API}/**`, route => route.fulfill({ json: {} }));

  // Settings (PopupBanner + various components read this)
  await page.route(`${API}/settings/public*`, route =>
    route.fulfill({ json: SETTINGS })
  );
  await page.route(`${API}/settings*`, route =>
    route.fulfill({ json: SETTINGS })
  );

  // Auth — not logged in by default
  await page.route(`${API}/auth/me*`, route =>
    route.fulfill({ status: 401, json: { error: 'Unauthorized' } })
  );

  // Products list (various query param permutations)
  await page.route(`${API}/products*`, route => {
    const url = route.request().url();
    const id = url.split('/products/')[1]?.split('?')[0];
    if (id && id !== '' && !url.includes('?')) {
      route.fulfill({ json: PRODUCTS[0] });
    } else if (id) {
      route.fulfill({ json: PRODUCTS[0] });
    } else {
      route.fulfill({
        json: { items: PRODUCTS, total: PRODUCTS.length, page: 1, size: 20 },
      });
    }
  });

  // Cart — empty by default
  await page.route(`${API}/cart*`, route =>
    route.fulfill({ json: { items: [], total: 0, subtotal: 0 } })
  );

  // Notifications
  await page.route(`${API}/notifications*`, route =>
    route.fulfill({ json: { items: [], unread_count: 0 } })
  );

  // Shipping
  await page.route(`${API}/shipping*`, route =>
    route.fulfill({
      json: { free_shipping_threshold: 999, standard_shipping_rate: 50 },
    })
  );

  // Categories
  await page.route(`${API}/categories*`, route =>
    route.fulfill({ json: [{ id: 'cat-1', name: 'Household' }] })
  );

  // Reviews
  await page.route(`${API}/reviews*`, route =>
    route.fulfill({ json: { items: [], total: 0 } })
  );

  // Addresses — actual endpoint used by addressService
  await page.route(`${API}/user/addresses*`, route =>
    route.fulfill({ json: [] })
  );

  // Coupons
  await page.route(`${API}/coupons*`, route =>
    route.fulfill({ json: [] })
  );
}

/** Override the auth/me mock to return a logged-in user. */
async function mockLoggedIn(page, user = MOCK_USER) {
  await page.route(`${API}/auth/me*`, route =>
    route.fulfill({ json: user })
  );
  // Also mock cart for logged-in user
  await page.route(`${API}/cart*`, route =>
    route.fulfill({ json: { items: [], total: 0, subtotal: 0 } })
  );
}

/** Inject a fake JWT into localStorage (the app reads this for auth). */
async function injectAuthToken(page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'token',
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0QGV4YW1wbGUuY29tIiwiaWF0IjoxNzAwMDAwMDAwLCJleHAiOjk5OTk5OTk5OTl9.mock'
    );
  });
}

module.exports = { setupMocks, mockLoggedIn, injectAuthToken, PRODUCTS, MOCK_USER, API };
