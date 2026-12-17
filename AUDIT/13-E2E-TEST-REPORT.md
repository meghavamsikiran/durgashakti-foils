# 13 — End-to-End Test Report (Production)

| | |
|---|---|
| **Target** | https://durgashakti-foils.vercel.app (frontend, Vercel) → https://durgashakti-foils-2.onrender.com (API, Render) |
| **Date** | 2026-11-28 |
| **Tool** | Playwright MCP (Chromium), desktop 1512×757 and mobile 390×844 |
| **Rules followed** | No orders placed, no payments, no emails or contact forms sent, no settings changed, no passwords typed |
| **Screenshots** | `AUDIT/e2e-screenshots/` |

## Coverage status

| Area | Status |
|---|---|
| Public storefront: home, shop, product detail, search, filters, sort, guest cart, policies, privacy, terms, about, contact, 404, mobile | **Done** |
| Customer: account, addresses, wishlist, orders, returns, wallet, payments, tickets, checkout (stopped before Place Order) | **Done** |
| Admin ("KLU", custom permissions): dashboard, orders, products, categories, stock, my account, permission edges | **Done** (coupons, users and analytics aren't in this admin's permissions) |
| Return → admin approval → Razorpay refund on OD-20261128-24396356 | **Done.** Full flow run; the Razorpay refund is **rejected by the gateway** (SC1) |
| Superadmin: roles, settings, superadmin-only pages | **Pending** |

## Fix status (branch `fix/e2e-audit-fixes`, 2026-12-16)

Code fixes are on branch `fix/e2e-audit-fixes`, rebased onto `main` after the microservices migration. **Not merged, not deployed.** The live site still has every bug below until this branch ships.

**Verification:**
- Backend: 118/118 + 5 new tests pass (`mvn test`).
- Frontend: ESLint clean, 41/41 unit tests pass (8 new), production build compiles.
- **Not yet re-run end to end** against a deployed build.

**Fixed in code:**

| Area | Findings |
|---|---|
| Wallet and money | AC1 (permission + ₹5,000 cap + audit log), AH2/CH1 (cancelling refunds the wallet, never claims a refund that didn't happen), CM17 (top-up fails closed), CM18 (webhook credits top-ups), CL12 (₹1 minimum, success toast, logo) |
| Security | CH2 (profile validation, no unverified email change), CM5 (signature / idempotency key hidden), CM13 (forgot-password enumeration), AM4 (403/400 instead of 500), M0 + M6 (Emergent and PostHog scripts removed) |
| Orders and returns | AH3 (`delivered_at` saved), AM3 (lower-case statuses), CM1/CM16 (no `updated_at` fallback; Return button hidden after window), CL13 (duplicate return → 409), CM20 (exchange closes order), SM3 (admin messages saved), refund status shows `refund_failed` instead of "Refund initiated", hard-coded payment ID removed, "already refunded" check tightened |
| Missing endpoints | AH4 (stock add/remove), Add Item form (`/products/bulk`, was 404), SH2 + CM9 (ticket reply, status, re-open), gateway route for `/api/admin/wallet/**` (was 404 after the microservices move) |
| Validation | AM1 (products), SM2 (coupons) |
| Admin UI | AH1 (dashboard for `view_dashboard`), AM2 (permission names), AL1 (admin 404), AL2 typo, AL3 (selling price on stock page), AL5/AL6 (labels, confirm before hiding a product), SL1 (audit logs paged in the DB), SL4 ("Continue Return"), SM1 (status changes logged with the acting admin) |
| Reports | SH1 (GSTR1: period filter, B2CS / HSN / invoices / credit-note sheets, excludes cancelled and unpaid orders), SH3 (dashboard tiles) |
| Customer UI | CM2, CM3, CM4 (one shared stats helper; "unpaid" no longer counts as paid), CM11 (wallet checkout → success page), CM12 (`+91` phone), CL1, CL2, CL3, CL7, CL8, L1, L2, L6, L7, L10, L11, L12, L14, L15, M3 (footer name and phone) |

**Withdrawn or corrected (tester error):**
- **SM4:** coupon "Activate immediately" works as designed. The UI checkbox defaults to on, and my test didn't untick it.
- **SL2:** case deep links work when opened from the list. A cold direct URL needs the list loaded first; this is minor and not a bug.
- **Self-ship courier list:** the 5-option list is intended.
- **AL2, edit/delete part:** categories do have edit and delete buttons; only the "CATEGORYIES" typo was real.

**Not fixable in code; needs the owner:**
- **C1:** set real prices on Kitchen Foil, Standard Foil 25m and Heavy Duty 2KG.
- **SC1:** enable refunds on the Razorpay account, then refund ₹1.18 (OD-20261128-24396356).
- **AH2 data:** credit ₹1.18 to the test customer's wallet for OD-20261128-88756477 (superadmin → Wallet).
- **H1/H2:** move off the Render free tier, or add a keep-warm ping.
- **M2, CM8:** remove test reviews, orders and tickets.
- **CM6:** turn shipping charges on in Shipping Settings, if intended.
- **M4/M5:** legal text needs the owner's wording (Terms 3.1, a cancellation policy, jurisdiction, grievance officer).
- **CM10:** contact image uploads return 500. It's probably Supabase credentials or bucket config in the new user/admin services; check the Render logs.
- **CM7:** the token in `localStorage` is a design change (HttpOnly cookies) and is out of scope for this pass.

## Client-reported issues (2026-12-17): refunds not reaching customers, downloads ignoring filters

### Refunds shown as "credited" but never paid (Critical)

Customers waited more than a month for refunds that their order page showed as credited. Causes found in the code:

1. **Razorpay refunds are switched off on the live account.** Every gateway refund call fails with "Refunds cannot be created on your account". Only Razorpay can switch this on.
2. **"Pending" counted as "paid".** A Razorpay refund in `pending`, `created` or `submitted` state was saved as `REFUND_COMPLETED`, so the customer saw "Refund Credited" before any money moved. Now only `processed` counts as completed; anything else stays "Refund Initiated".
3. **Manual refunds needed no proof.** An admin could mark a refund paid without paying. A bank UTR or UPI RRN (6–64 characters) is now required. It is stored on the order and shown to the customer.
4. **The order-level "Confirm refund paid" button always failed.** The frontend called `PUT /admin/orders/{id}/confirm-manual-refund`, which didn't exist. It now exists, requires the reference, works only on refunds that failed or are pending, and is audit-logged.
5. **No background follow-up.** A refund's status was re-checked only when the customer opened that order. A scheduler in order-service now re-checks pending refunds against Razorpay every 30 minutes, and Razorpay `refund.*` webhooks update the order straight away. A refund that Razorpay reports as failed now shows "Refund Failed" instead of staying pending forever.
6. **The chatbot told customers "DSF Wallet Credited" for failed refunds.** It now says the refund is delayed and the team is processing it.
7. Fixed earlier on this branch: a hard-coded payment ID in the refund service, the loose "already refunded" check, and wallet cancellations marked refunded with no wallet credit.

**New tool to find affected customers:** a "Refund check" panel on Admin → Payments (`GET /api/admin/refunds/verification`). It checks every refund marked credited or in progress against evidence:
- a processed Razorpay refund for online refunds
- a wallet ledger credit for wallet refunds
- a recorded UTR/RRN for manual refunds

It then lists each refund with no proof, with the amount at risk.

### Downloads ignoring the selected filter (High)

| Download | Problem | Fix |
|---|---|---|
| GSTR-1 | Exported every order, whatever period was chosen | Period filter applied to every sheet; the file name shows the period |
| Analytics "Download Data" | The period picker was removed in Aug 2026, so every report was "All Time" | Picker restored (All Time, Today, Last 7 Days, This Month, Fiscal Year, Date Range); on-screen figures and the download follow it; the file and the sheet show the period |
| Analytics date range | Dates read as UTC and the end day left out | Dates read as IST days, with the end day included |
| Audit logs export | Endpoint missing (404), and the search box wasn't sent | Endpoint added; it honours search and date filters |
| Cases (contacts) | Date filter silently ignored when the page sent full timestamps | Plain dates and timestamps both accepted |
| GSTR-1 custom range | Last minute of a date-time end value left out | End value included |

### What only the store owner can do

1. Ask Razorpay to enable refunds on the live account (Dashboard → Account & Settings, or support).
2. In Razorpay → Webhooks, subscribe the existing `/api/payment/razorpay/webhook` URL to `refund.processed`, `refund.failed` and `refund.created`.
3. After deploying, open Admin → Payments → **Check refunds**. Pay every customer it lists, then record each payout's UTR/RRN with "Confirm Refund Paid".

## Money owed to the test account and test data left on production

| Item | State | Action needed |
|---|---|---|
| OD-20261128-24396356, ₹1.18 paid via Razorpay `pay_U5gEcmLeHuHtxP` | Return received, **refund FAILED** (Razorpay: refunds disabled on the account), `refund_pending`, stock restocked | Enable refunds and click "Retry auto refund", or refund ₹1.18 in the Razorpay dashboard |
| OD-20261128-88756477, ₹1.18 paid from DSF wallet | Cancelled by admin, shows "REFUND CREDITED", **no wallet credit** (AH2) | Credit ₹1.18 to the customer wallet (superadmin Wallet → Credit) once the bug is understood |
| Wallet top-up ₹1 (`pay_U5gbI9gCIxu8EK`) | Credited correctly (₹11.10 → ₹12.10) | None |
| Ticket OD-TKT-697E749F `[E2E TEST]` | Open; reply and close are broken (SH2) | Close after fixing SH2 |
| Test reviews, coupons, products, address | Deleted or restored | None |
| Kitchen Foil active flag | Accidentally hidden for 2.5 min, restored | None |
| Profile name/phone | Briefly corrupted by an API probe, restored | None |

## Summary

| Severity | Public storefront | Customer (read-only pass) | Customer (transactional pass) | Admin | Superadmin | Total |
|---|---|---|---|---|---|---|
| Critical | 1 | 0 | 0 | 1 | 1 | 3 |
| High | 2 | 0 | 2 | 4 | 4 | 12 |
| Medium | 9 | 8 | 12 | 5 | 7 | 41 |
| Low | 16 | 7 | 6 | 7 | 7 | 43 |

---

## Critical

### C1. Products are buyable at ₹1 / ₹10 on production
- **Steps:** Open `/shop`.
- **Expected:** Real selling prices.
- **Actual:**
  - *Kitchen Foil - 9m*: **₹1**.
  - *Standard Foil - 25m*: **₹1** (MRP ₹229).
  - *Heavy Duty Catering Foil - 2KG*: **₹10** (MRP ₹799, "-99%").
  - *Premium Foil - 18m*: ₹50 (MRP ₹100).
- **Proof it's real:** A guest can add these to the cart. The cart showed Kitchen Foil ×3 = ₹3.00 + 9% SGST + 9% CGST = **₹3.54** before the login gate. Any signed-in customer can check out at these prices.
- **Evidence:** `e2e-screenshots/07-shop-grid-prices.png`, `09-product-detail-kitchen-foil.png`, `11-guest-cart.png`. The API (`GET /api/products`) returns `price: 1.0` for Kitchen Foil.
- **Fix:** Confirm whether these are leftover test prices. If so, correct them in Admin → Products (or set the products inactive) before any more traffic arrives.

## High

### H1. When the API is slow or down, the storefront shows a spinner forever
- **Steps:** Load `/shop` while the Render API is cold or unavailable. At 16:06 UTC, `GET /api/products`, `/api/categories` and `/api/settings/public` each hung for more than 90 s with no response (checked with curl too).
- **Expected:** A timeout with a message ("We're waking up the store…") and a Retry button. Static parts (nav, banner, footer) should still render.
- **Actual:** A full-screen loader covers the whole page with no timeout, no message and no retry. The page is unusable until the backend answers. Product detail and the other API-backed routes behave the same way.
- **Evidence:** `e2e-screenshots/04-shop.png`, `05-shop-after-wait.png`.
- **Notes:** The root cause is Render cold start / downtime (see the free-tier JVM notes in commit `ec4cea9`). A warm-up ping or paid instance fixes the cause; the UI needs a timeout and error state regardless.

### H2. Backend went down again overnight
- **When:** 2026-11-29. `GET /api/settings/public` gave no response within 60 s.
- **Effect:** The storefront logged "Failed to load products for search", "Failed to load banner settings", "Failed to load public settings" and "Failed to load promoted coupons". **Sign-in is impossible** while the API is down, so the customer sign-in for the return test couldn't complete.
- **Note:** This repeats H1 (Render free-tier sleep or crash). See H1 for the fix.

## Medium

### M0. A third-party script runs on every page with access to the login token
- **What:** `frontend/public/index.html:31` loads `https://assets.emergent.sh/scripts/emergent-main.js` on every production page (line 40 can also load `debug-monitor.js`). It's the Emergent app-builder runtime. It wraps `console` (every console error is attributed to it) and runs in the site's origin.
- **Risk:** It can read `localStorage.token` (the 24 h JWT, CM7) and every API response. It isn't needed in production, and there's no Subresource Integrity check or Content-Security-Policy.
- **Fix:** Remove it from production builds.

### M1. Product data doesn't match names or images
- **Steps:** Open `/shop`, then the product pages.
- **Expected:** Size chip and pack image match the product name.
- **Actual:**
  - *Heavy Duty Catering Foil - 2KG* shows the chip **"1KG | 18 micron"**.
  - The *Kitchen Foil - 9m* image box says **"6 Meters"**.
  - The *Bulk Catering Foil - 10KG* image box says **"1KG"**.
- **Evidence:** `07-shop-grid-prices.png`, `09-product-detail-kitchen-foil.png`, `20-mobile-shop.png`.

### M2. Test reviews are live on production
- **Steps:** Open *Kitchen Foil - 9m* and scroll to Customer Reviews.
- **Actual:** Two reviews are visibly test data:
  - The store owner's own account: "poor quality / worst", 3★, with an official reply "sorry".
  - Another account: "nice / very nice UI".
- **Impact:** The test reviews set the product's public rating (4.0) and look unprofessional.
- **Evidence:** Review text captured in this session from `/product/12e679d7-…`.

### M3. Company phone number and name are inconsistent
- **Phone:** Before settings load, or when the API is down, the footer and contact page show **+91 83675 42954** (hard-coded fallback in `Footer.jsx:24`, `Contact.jsx:30/70/88`). After settings load they show **9901452954**. The two are different numbers.
- **Name:** The footer renders **"Durga Shakthi Foils PvtLtd PVT. LTD."**, with the suffix doubled (`Footer.jsx:227` appends `PVT. LTD.` to `companyName`). The spelling is also "Shakthi" in settings vs "Shakti" everywhere else.
- **Evidence:** `02-home-full.png` (fallback number), `11-guest-cart.png` and `18-contact.png` (settings number and doubled suffix).

### M4. The legal pages reference a dead domain and contradict the store
- **Dead domain:** Terms and Privacy both name **durgashaktifoils.com**, which has no DNS record (checked with `dig`). The live site is `durgashakti-foils.vercel.app`.
- **Clause 3.1:** Terms forbid users to "buy, trade, resell…any part of the Service". That contradicts the shop itself and the home page's pitch to distributors and supermarkets.
- **Out-of-date policy:** Privacy says "Last Updated: March 19, 2025".
- **Missing items:** No governing-law/jurisdiction clause and no named Grievance Officer (expected for Indian e-commerce under the Consumer Protection (E-Commerce) Rules 2020).
- **Evidence:** `/terms`, `/privacy` text captured in this session.

### M5. No cancellation policy
- **Steps:** Open `/policies`.
- **Actual:** The page covers shipping, returns, self-shipment and refund timelines, but there is no order cancellation policy.
- **Impact:** Payment gateways (Razorpay) normally require one.
- **Content risk:** The page also promises "UPI Scanner…instant refunds, settled immediately", which should be checked against how refunds actually work.
- **Evidence:** `17-policies.png`.

### M6. Analytics tracking with no consent, and the PostHog flags call fails
- **Steps:** Load any page in a fresh browser.
- **Consent:** PostHog sends events (`/e/`, `/i/v0/e/`) from the first page view. There is no cookie or consent banner, and the privacy policy doesn't name PostHog. This is a DPDP Act 2023 consent gap.
- **Failing call:** `POST https://us.i.posthog.com/flags/?v=4` returns **401** on every page, so feature flags are not working. This is the console error seen on every page.
- **Evidence:** The network log shows a 401 on each navigation.

### M7. Contact-form attachments upload anonymously, before submit
- **Steps:** On `/contact`, choose an image (no submit).
- **Actual:** `handleFileChange` (`Contact.jsx:103-138`) uploads the file as soon as it's picked. "Remove" only drops it from local state (`Contact.jsx:141`). Abandoned uploads stay in storage, so anonymous users can fill the bucket.
- **Expected:** Upload on submit, or delete orphaned uploads and rate-limit the upload endpoint.
- **Note:** Found by reading the code. I did not upload a file on production.

### M8. An expired coupon is still in the public promo list
- **Steps:** `GET /api/settings/public`.
- **Actual:** `scrolling_banner.popup_promoted_coupons` contains **DIWALI25** (`expiry_date: 2026-05-26`, `is_active: true`).
- **Not yet verified:** Whether the popup shows it, and whether checkout rejects it. To check during the customer pass.

## Low

| # | Bug | Steps → Actual | Evidence / location |
|---|---|---|---|
| L1 | Rating filter shows review counts, not product counts | Shop → "4.0 & above (2)" → shows **1 product** | `Shop.jsx:95-99` sums `review_count` |
| L2 | Unknown-product page assumes you came from an order | `/product/<bad-id>` → "Product unavailable… Your order details remain available" + **Back to Order** button, for any visitor | `15-product-invalid-id.png`, `ProductDetail.jsx:181-187` |
| L3 | Unknown routes return HTTP 200 | `/this-page-does-not-exist` → 404 UI but **200** status | `16-404.png`, curl |
| L4 | SEO basics missing | Same `<title>` on every page; no meta description; no Open Graph tags; no `robots.txt` (Vercel NOT_FOUND); no `sitemap.xml` (404); product URLs are UUIDs | curl / DOM |
| L5 | `/api/settings/public` fetched 3× per page load (two with a `_t` cache-buster) | Network log on `/shop` and product pages | Network log |
| L6 | Missing accessible names | Cart icon link (no items), wishlist heart buttons, product quantity +/– and image buttons, search clear button have no `aria-label` | DOM snapshot |
| L7 | Product cards are clickable `<div>`s, not links | Can't open in new tab, middle-click or Tab to them | DOM snapshot |
| L8 | Filters and sort not kept in the URL | Apply rating, price or category → URL stays `/shop`, so it can't be shared and resets on refresh (search does use `?search=`) | — |
| L9 | Countdown banner mismatch | "MERRY CHRISTMAS" ticker counts down to **2026-12-31 09:21 UTC** (shows "32D…"), not Christmas. The ticker also shows default text briefly before settings load | `06-shop-loaded.png`, `11-guest-cart.png` |
| L10 | Contact page copy contradicts itself | "assist you immediately" vs "takes 2-3 business days". It also claims "Secure end-to-end processing / encryption" | `18-contact.png` |
| L11 | Whitespace-only name passes client validation on the contact form | Name `"   "` is valid; `handleSubmit` doesn't trim. Server-side not verified (no submission) | `Contact.jsx:145-165` |
| L12 | About-page stat reads **"ISO 9"** (truncated) | `/about` | `19-about.png` |
| L13 | Quantity stepper shows a trash icon at qty 1 on the product page | Nothing is in the cart yet, so there's nothing to delete | `09-product-detail-kitchen-foil.png` |
| L14 | Filter options don't match the catalogue | Empty "Food Container" category is listed. Price presets stop at ₹1000 though products go up to ₹2999 | `08-shop-empty-category.png` |
| L15 | No standalone sign-up URL | `/signup` and `/register` → 404. Sign-up is only a toggle inside `/login` | `21-signup.png` |
| L16 | Bad values in the business-profile settings | `youtubeLink: "9901452954"` (a phone number); `whatsappLink` is a bare number. Also console warning `<link rel=preload> uses an unsupported "as" value` (×2 per page) | `/api/settings/public`, console |

## Passed checks (public)

- Home page sections render; no broken images on home, shop, about or product pages.
- Search: live suggestions, Enter on a single match opens that product, `?search=foil` → 6 results, no-results empty state works.
- Search input is safely escaped: `?search=<img src=x onerror=alert(1)>` rendered as text, nothing injected.
- Price filter (uses the sale price), sort by price high→low, and category filter with its empty state all work.
- Guest cart:
  - Add from the product page shows a toast and updates the badge.
  - The cart is saved in `localStorage.ds_guest_cart` and survives navigation.
  - Increase/decrease update the totals.
  - GST split (9% + 9%) adds up correctly.
- "Proceed to Checkout" as a guest redirects to `/login` (return path kept in router state as `from: /checkout`).
- `/dashboard`, `/checkout`, `/admin` and `/superadmin` redirect guests to `/login`.
- Contact form: native required-field checks and JS phone validation (10 digits, starts with 6–9).
- Mobile (390 px): no horizontal scroll on home, shop, product, cart, contact, policies, about or login; bottom tab bar works.

## Console and network summary (public)

| Type | Detail | Frequency |
|---|---|---|
| Console error | `POST us.i.posthog.com/flags/?v=4` → 401 | Every page |
| Console warning | `<link rel=preload> uses an unsupported "as" value` | ×2, every page |
| Console warning | "Form submission canceled because the form is not connected" (search Enter → navigation) | Once |
| Network | API requests to the Render backend hung for over 90 s during a cold start (16:06 UTC) | Until backend woke |
| Network | `GET /api/products/<unknown-id>/reviews` returns **200** for a product that doesn't exist | — |
| Network | `HEAD /api/products` returns 401 while GET returns 200 | — |

---

## Customer flows

Signed in manually by the user as role `customer`. This account holds **145 orders** dated 2026-04-17 → 2026-09-03, most of them ₹1.18 orders for the ₹1 Kitchen Foil. That confirms C1 has been exercised with real payments: Razorpay `pay_…` IDs and *paid* status.

### Medium

#### CM1. "Return items" shown long after the 3-day window; backend window can reopen
- **Steps:** Dashboard → open order `OD-20260804-79017947` (DELIVERED 04 Aug 2026, 116 days ago).
- **Expected:** No return option after 3 days.
- **Actual:**
  - The **Return items** button is shown and opens the full return form. The UI never checks the window (`OrderDetailsPage.jsx:1925`). The customer only finds out after filling the form and uploading proof (not submitted in this test).
  - **Backend:** `OrderServiceImpl.java:1104` uses `delivered_at`, **falling back to `updated_at` when null**. This order has `order_status: "DELIVERED"` with `delivered_at: null`, so any later edit to the order (admin note, status touch) restarts the 3-day window.
- **Evidence:** `33-order-delivered.png`, `34-return-form-after-window.png`; API `GET /api/orders/428f1b11…` → `delivered_at: null`.

#### CM2. Cancelled order still says "Confirming Payment"
- **Steps:** Open cancelled order `OD-20260812-23839237`. The store note reads "Payment session expired".
- **Actual:**
  - The Payment Method card shows **"Confirming Payment – STATUS UPDATES AUTOMATICALLY"**.
  - The timeline shows **CANCELLED** directly below it.
- **Expected:** "Payment failed / expired".
- **Evidence:** `33-order-cancelled.png`.

#### CM3. Wallet-paid orders are labelled "PREPAID ONLINE"
- **Steps:** Open `OD-20260804-79017947` (`payment_method: "wallet"`, `payment_status: "paid via wallet"`).
- **Actual:**
  - The Payment Method card says **PREPAID ONLINE**.
  - The return form (correctly) says "Refunds for DSF Wallet-paid orders are disabled", which then looks wrong to the customer.
- **Evidence:** `33-order-delivered.png`, `34-return-form-after-window.png`.

#### CM4. Spending stats are wrong and differ between tabs
- **Orders tab:** Total Spent **₹20,348.80**, Pending ₹4,327.06, Done **16**, Refunds **₹290.14**.
- **Payments tab, same account:** Spent **₹20,345.26**, Pending ₹7,869.18, Done **34**, Refunds/Failed **₹52,210.22**.
- **Cause 1 (frontend):** Both are computed client-side (`OrdersTab.jsx:300-316`) from free-text statuses:
  - Wallet (`paid via wallet`) and COD orders are left out of "spent".
  - `refund_pending` is counted as refunded.
- **Cause 2 (production data):** Status values are inconsistent:
  - `order_status`: `DELIVERED` / `delivered`, `RETURN_REJECTED` / `return_rejected`.
  - `payment_status`: `paid` / `Paid` / `completed` / `paid via wallet` / `Cash On Delivery` (a payment method, not a status).
  - `payment_method`: `online` / `razorpay`.
- **Related code bug:** `isPaidPaymentStatus` (`OrderDetailsPage.jsx:14-17`) uses `s.includes('paid')`, so **"unpaid" counts as paid**.
- **Evidence:** `31-customer-orders.png`, `35-dash-payments.png`; API breakdown captured in session.

#### CM5. Customer orders API over-exposes data and is unpaginated
- **Steps:** `GET /api/orders` with a customer token.
- **Actual:** Returns **all 145 orders in one response**, with internal fields per order: `razorpay_signature` (present on 54), `idempotency_key`, `stock_applied`, `receipt_email_sent`, `user_id`.
- **Expected:** A paginated response and a customer-facing DTO.
- **Other:** The dashboard also re-requests `/api/orders` several times per visit.

#### CM6. Shipping is switched off globally: every order ships free
- **Steps:** Checkout with a Telangana address.
- **Actual:** Shipping shows **FREE**. `shipping_settings.enableShipping: false` and `shippingZonesEnabled: false`, although zones are configured (Telangana ₹70, South ₹120, North ₹180) and `freeShippingThreshold: 5000`.
- **Contradiction:** The Order Policies page says zone charges apply. Together with C1, shipping a ₹1.18 order costs the business the full courier fee.
- **Evidence:** `40-checkout-step1.png`, `/api/settings/public`.

#### CM7. Login token kept in `localStorage`
- **Actual:** The JWT (24 h expiry; claims include role and permissions) and the full `user` object are stored in `localStorage`.
- **Risk:** Any XSS anywhere on the origin can steal the session. An HttpOnly, Secure, SameSite cookie would remove this risk.
- **Evidence:** `localStorage` keys `token`, `user`.

#### CM8. Test orders, tickets and tracking data in the production database
- **Test orders:** 145 test orders on the owner's account, plus a COD order addressed to "vk / test" with phone `1234467890`.
- **Stale or dummy orders:**
  - Tracking number `te23123`.
  - Orders "Confirmed" since 2–3 Sep with an estimated delivery of 07 Sep 2026.
  - An order "Shipped" since 03 Jun.
- **Test tickets:** "jhjhv", "problem is inside you".
- **Impact:** These inflate analytics and admin queues. Clean them up or flag them as test data.
- **Evidence:** `31-customer-orders.png`, `33-order-shipped.png`, `33-order-return_requested.png`, `35-dash-support.png`.

### Low

| # | Bug | Steps → Actual | Evidence |
|---|---|---|---|
| CL1 | "View Details" in order history does nothing in some browsers | Uses `window.open(..., '_blank')` from a `<button>` (`OrdersTab.jsx:599`); no tab opened in the test browser. Use a normal `<Link>` | `31-customer-orders.png` |
| CL2 | Support tickets not sorted by date | List order: 20 May, 21 May, 27 May, 22 May, 21 May, 13 Jun, 3 Aug | `35-dash-support.png` |
| CL3 | Payments tab "Transaction ID" shows the internal order UUID | Expected the Razorpay payment ID (`pay_…`), which is what a customer quotes to their bank | `35-dash-payments.png` |
| CL4 | Admin APIs return **401 Not authenticated** to a signed-in customer | `/api/admin/*`, `/api/superadmin/roles` → 401; should be **403 Forbidden** (access correctly blocked) | API check in session |
| CL5 | Timeline "Packed" step has no date on delivered and refunded orders | Every other step shows a date | `33-order-delivered.png` |
| CL6 | `/api/settings/public` requested **5×** on dashboard load | Extends L5 | Network log |
| CL7 | `?tab=` query ignored | Footer "Your Orders" → `/dashboard?tab=orders` works only because orders is the default; `?tab=wallet` also lands on orders | — |

### Passed (customer)

- Sign-in: guest cart merged into the account cart via `POST /api/cart/bulk-sync`, and the guest cart was cleared.
- Wallet: balance ₹12.28 matches the 13-entry ledger exactly (credits − debits).
- Coupons: expired `DIWALI25` rejected by the server ("This coupon has expired"); an unknown code gives a clear message; total unchanged.
- Address form: JS validation for name, phone (10 digits, starts with 6–9), alternate phone, PIN (6 digits), state, city and line 1 (`AddressesTab.jsx:104-146`).
- Return form: refund correctly disabled for wallet-paid orders when `returns_enabled=false`; submit disabled until the required fields are filled.
- Checkout: Continue to Payment only validates and changes step (no order created). COD correctly hidden ("temporarily unavailable"). Wallet and online options shown. **Stopped before Place Order.**
- Unknown order ID → 404 "Order not found".
- Customer token cannot read admin or superadmin APIs.

### Customer — transactional pass (approved by the user: "everything, every feature")

**Test records created on production, all labelled `[E2E TEST]`:**

| Record | Status |
|---|---|
| Order **OD-20261128-24396356** — 1× Kitchen Foil, ₹1.18, live Razorpay `pay_U5gEcmLeHuHtxP`, paid by the user | `confirmed` / `paid`. **Kept on purpose** for the admin pass: deliver → return → refund |
| Order **OD-20261128-88756477** — 1× Kitchen Foil, ₹1.18, paid from DSF wallet (₹12.28 → ₹11.10) | `placed`; customer cannot cancel it (CH1). **To cancel as admin** |
| Ticket **OD-TKT-697E749F** (contact form) | Open. **To reply to and close as admin** |
| Address `[E2E TEST] Address` | Created, edited, **deleted** |
| Review on Heavy Duty Catering Foil (3★) | Published, **deleted**; product rating back to 0 |
| Wishlist add/remove (Premium Aluminum Foil 72m) | Reverted |
| Profile name/phone | Briefly set to empty / "12" by an API validation probe, **restored to the original values** |
| Forgot-password OTP | Sent to the account's email; not used |

#### High

##### CH1. Customers can't cancel any order, and wallet-paid orders can't be cancelled at all
- **Steps:**
  1. Place any order (online → `confirmed`, wallet → `placed`).
  2. Dashboard → My Orders.
- **Expected:** A Cancel button while the order hasn't shipped. The backend allows customer cancellation for `pending, pending_payment, processing, placed, confirmed, packed, packaging` (`OrderCancellationPolicy.java:14`).
- **Actual (UI):** The Cancel button is only rendered for `pending | pending_payment | processing` (`OrdersTab.jsx:594`), but real orders are created as `placed` or `confirmed`. **No customer ever sees Cancel.** The order-details page has no cancel action at all.
- **Actual (API):** Calling the cancel endpoint directly on the wallet order `OD-20261128-88756477` (status `placed`) → **400** "Returns and refunds for DSF Wallet-paid orders are currently disabled by store management."
- **Impact:** The "wallet returns disabled" switch also blocks **pre-dispatch cancellation**. The customer's wallet money is taken and the order can't be cancelled.
- **Evidence:** `57-orders-with-cancel.png`, `56-wallet-order-detail.png`.

##### CH2. Profile API has no validation and lets users change email with no verification
- **Steps:** `PUT /api/auth/me` with a customer token.
- **Body `{"full_name":"","phone":"12"}`:** **200 OK**, saved as given. I restored it immediately.
- **Code:** `UpdateProfileRequest` has no `@NotBlank` / `@Pattern` on name or phone. `AuthServiceImpl.updateMe` (`:240-267`) also accepts **`email`**: any unused `@gmail.com` address is saved directly, with no OTP or verification.
- **Risk:** If Google sign-in matches accounts by email, an attacker can set someone else's Gmail on their own account in advance. When that person later signs in with Google, they land in the attacker's account (account pre-hijacking). `role` is **not** writable (checked in code).
- **Evidence:** API responses captured in this session.

> **Correction (tester error):** An earlier version of this report said a ₹1 top-up was "paid but not credited". That was wrong. The user had **not** paid; they sent "Paid" before scanning the QR, to check whether I was verifying. The unchanged balance (₹11.10) and the missing TOPUP entry show that **no payment happened**. I also reloaded the page while the Razorpay window was open, which closed the QR. The former CH3 is withdrawn and the remaining code-level risk moved to CM18 below.
>
> **Verification rule from here on:** I only report a payment as made when the server shows it. That means the Razorpay window has closed by itself, the site's own success call (`/payment/razorpay/verify` or `/user/wallet/topup`) returned 200, and the order or wallet API shows the credit or payment with a Razorpay payment ID. I don't reload or navigate while a Razorpay window is open.
>
> For reference, the ₹1.18 order payment **was** independently verified: `pay_U5gEcmLeHuHtxP` is on the order, `payment_status: paid` was set after the server checked the signature, and stock went down.

#### Medium

| # | Bug | Steps → Actual | Evidence |
|---|---|---|---|
| CM18 | No server-side path to credit a top-up (code review; **not reproduced**) | Top-ups are only credited when the browser calls `POST /user/wallet/topup` with the Razorpay signature. The Razorpay webhook (`OrderController.java:105`) has no wallet top-up handling and there's no reconciliation job. **If** a real payment is captured but the tab closes or loses network first, the wallet would not be credited. Not yet confirmed with a real payment (see the retest) | `WalletController.java:150-260`, `OrderController.java:105` |
| CM19 | Wallet history shows a mistaken refund and its reversal as two "SUCCESS" entries | Order **OD-20260831-43219837** was paid online (Razorpay `pay_TWMGtJGVtx5923`) and returned for a refund. Its refund was first **credited to the wallet** (+₹1.18 SUCCESS, "Return refund"), then debited back (−₹1.18 SUCCESS, "Reverted erroneous wallet credit to initiate bank refund"), and finally refunded by hand (`refund_method: manual`). The customer sees money arrive and vanish, both marked SUCCESS. Online-paid refunds should go to the original payment method (Razorpay refund API), and a reversed entry should be marked REVERSED/VOID, not SUCCESS | User screenshot; `/api/user/wallet` + `/api/orders` |
| CM20 | Order status not finalised after an exchange | **OD-20260815-55053503** (wallet-paid): item `return_status: EXCHANGE_COMPLETED`, but `order_status` is still **`return_approved`** since 15 Aug 2026, so it shows as an open return | `/api/orders` |
| CM17 | Wallet top-up has a fail-open fallback | `WalletController.java:172-196`: if `RAZORPAY_KEY_SECRET` is missing or starts with `fake`, signature and amount checks are **skipped** and the amount from the request body is credited. Production is in strict mode (verified: `POST /user/wallet/topup {"amount":0.01}` → 400 "Missing Razorpay payment parameters"), but one bad env var would let anyone mint wallet money. Fail closed instead | Code + API |
| CM9 | Customers can't reply to support tickets | Ticket page → type a reply → Send Message → `POST /api/contacts/{id}/reply` → **404**, toast "Failed to send reply". Backend only has `/admin/contacts/{id}/reply` (`ContactController.java:88`) | `63-ticket-detail.png`, `64-ticket-replied.png` |
| CM10 | Image attachments fail on every upload | Contact form → choose any PNG (tested 177 B and ~300 KB) → `POST /api/contacts/upload` → **500 "Internal server error"**. The handler passes the file to Supabase Storage (`ContactController.java:124`), so this is likely Supabase credentials or bucket config; Render logs not checked | `62-contact-submitted.png` |
| CM11 | After a wallet payment you land on an empty cart | Checkout → DSF Wallet → Place Order → order created, cart cleared → redirected to **`/cart` "Your cart is empty"** instead of `/order-success`. Race: `useCheckout.js:637-643` resets `orderInProgress` right after `navigate(order-success)`, then the empty-cart effect (`:244-249`) navigates to `/cart` | `55-wallet-order-success.png` |
| CM12 | Profile form can't be saved for accounts whose phone is stored as `+91…` | Profile → change name → Save → "Phone number must be exactly 10 digits", even with the original phone untouched (stored value is 13 characters, `+91XXXXXXXXXX`) | `52-profile-edit.png` |
| CM13 | Forgot password reveals which emails have accounts | Unknown email → **404 "User not found"**; known email → "OTP sent". It should give the same response either way | `68-forgot-password.png` |
| CM14 | Tax invoice content errors | PDF for OD-20261128-24396356: amount in words **"One Rupees only"** for Rs 1.18 (paise dropped, wrong grammar); seller address "Plot no 54, Shop no 1" vs "Plot no 1, Road No. 1" on the site; Bill To leaves out address line 2; unit "Rol"; terms are offline-wholesale boilerplate ("payment in cash", 24% interest, "hawala", RR/LR); invoice no. = random order number (GST invoices need consecutive serial numbers per financial year) | `61-invoice-Tax_Invoice_OD-20261128-24396356.pdf` |
| CM15 | Reviews go live with no moderation | Submit a review → immediately `published` on the public product page and counted in the rating | `66-review-submitted.png`, `67-review-on-product.png` |
| CM16 | Return button and form shown after the return window | (Updates CM1.) Submitted a return on the 116-day-old order: the backend **correctly rejects** it with "Return window has closed." But the customer fills the whole form and uploads proof first. Hide the button after 3 days | `59-late-return-form-filled.png`, `60-late-return-result.png` |

#### Low

| # | Bug | Evidence |
|---|---|---|
| CL8 | Wallet order card in order history shows **"Payment ID: COD"** and "Prepaid • paid via wallet". Wallet orders start as `placed`, online orders as `confirmed` | `57-orders-with-cancel.png` |
| CL9 | Paid order has `stock_applied: false` although stock was deducted (1026 → 1025) | API |
| CL10 | Contact form stores the phone with country code (`918341465938`, 12 digits) while every other form stores 10 digits | API response |
| CL12 | Add Money: entering ₹0.5 enables "PAY"; the request `POST /user/wallet/create-topup-order` returns **500** (Razorpay's minimum is ₹1 = 100 paise) and the UI shows nothing. The server should return 400 "Minimum top-up is ₹1". No success toast after a successful top-up. The top-up Razorpay popup shows a plain "D" letter instead of the brand logo used in order checkout | `70-add-money-dialog.png`, `71-add-money-razorpay.png` |
| CL13 | Duplicate return request accepted | After a refund return on OD-20261128-24396356 (now `return_requested`), sending `POST /api/orders/{id}/return` again → **200** instead of 409 "Return already requested". State unchanged, but it may re-send the notification emails. The UI correctly hides the button | API, `97-return-pending.png` |
| CL11 | Invalid review submissions (duplicate, product not in order, rating 9) return **500 Internal server error** instead of a 400 with a reason. Nothing is saved, so the protection works | API |

#### Passed (transactional)

**Live Razorpay order (₹1.18):**
- Order created → popup → paid → `/order-success`.
- Server status `confirmed` / `paid` with `pay_…` ID; `receipt_email_sent: true`.
- Stock 1026 → 1025; cart cleared; no duplicate order; pending-payment key removed.

**Wallet order (₹1.18):** balance ₹12.28 → ₹11.10 with a matching ledger entry; stock 1025 → 1024; cart cleared.

**Invoice:** `GET /orders/{id}/invoice` returns a PDF with correct GSTIN, HSN 76071991, 9% + 9% split and payment ID.

**Wishlist:** add and remove on the server with toasts.

**Addresses:**
- Create, edit and delete work; PIN 500081 auto-fills Hyderabad / Telangana.
- The server rejects bad phone, PIN and empty fields with clear messages.

**Vouchers:** invalid code → "Invalid or expired voucher code"; reused `SORRY` (any case) → "already redeemed"; balance unchanged.

**Returns:** the server enforces the 3-day window.

**Contact form:** prefilled for signed-in users; requires accepting the terms; creates ticket OD-TKT-697E749F with a confirmation screen.

**Reviews:**
- Star rating required.
- Review published → rating recalculated.
- Edit and Delete Review buttons shown to the author; delete → rating back to 0.
- Duplicate, not-purchased and out-of-range ratings rejected.

**Logout:** clears token, user and cart cache; protected routes and the Back button redirect to `/login`.

**Wallet Add Money, first attempt (`order_U5gV0825Vb34eX`):**
- A top-up order was created and the popup opened.
- **No payment was made** (see the correction above).
- An abandoned top-up leaves no trace in wallet history.

**Wallet Add Money, real retest (`order_U5gazuPhFe5zpF`, ₹1 paid by the user), checked on the server:**
1. The Razorpay window closed by itself after payment.
2. The site's own `POST /user/wallet/topup` returned **200** (it took more than 5 s, because the server checks the order and payment with Razorpay).
3. `GET /user/wallet` → balance **₹11.10 → ₹12.10**.
4. New ledger entry `CREDIT TOPUP ₹1 SUCCESS ref=pay_U5gbI9gCIxu8EK` ("Wallet top-up via Razorpay (order_U5gazuPhFe5zpF)").
5. Replaying the same payment with a forged signature → **400** "Invalid Razorpay payment signature"; still exactly **1** ledger entry for that payment.

**Other top-up checks:**
- Zero and negative amounts: the Pay button is disabled.
- No success toast or confirmation message after the credit; the balance just updates (CL12).

**Customer refund return (OD-20261128-24396356, paid online ₹1.18, delivered):**
- Return form offers Refund (to the original payment method) and Exchange.
- Submitted with reason "Damaged or Defective Product" and a proof image → toast "Return request submitted successfully".
- Server: `order_status: return_requested`, item `RETURN_REQUESTED`, `return_type: refund`, refundable ₹1.18 (₹1 + ₹0.09 + ₹0.09), proof image saved, payment still `paid`.
- After the return, the "Return items" button is hidden.

**Not tested:**
- **Password reset:** OTP entry and new password; I don't type passwords on production.
- **Sign-up submit:** would create an account.
- **Account deletion.**
- **COD:** disabled in settings.

## Admin flows

Signed in manually by the user as **admin "KLU"** (role `admin`, `role_template: CUSTOM`). Permissions: `view_dashboard, view_orders, view_order_details, update_order_status, cancel_orders, view_products, create_products, edit_products, delete_products, view_inventory, update_stock`. Sidebar: Dashboard, Orders, Products, Categories, Stock, My Account.

> **Tester incident (my error, fixed):** While trying to open the product edit form, I clicked the first unlabelled button in the *Kitchen Foil - 9m* row. It was the **Active/Inactive toggle**, so the product was **hidden from the public shop from 18:05:55 to 18:08:25 UTC (**2.5 min**, confirmed by the audit log)**. I reactivated it with the same toggle and verified it: `is_active: true`, visible on `/api/products/12e679d7…`, stock 1025 and price unchanged. Root cause on the product side: AL5 / AL6.

**Test records created / changed by the admin pass:**

| Record | Result |
|---|---|
| Wallet order OD-20261128-88756477 | Cancelled by admin → stock 1024 → 1025, order shows "REFUND CREDITED", **but no wallet refund** (AH2) |
| Online order OD-20261128-24396356 | Packed → Shipped (Speed Post, tracking `E2ETEST123`) → In Transit → Out for Delivery → **Delivered**. Kept for the customer return → refund test |
| Two inactive test products (one with invalid data) | Created through the API, **deleted** (204), catalogue back to 6 |
| Kitchen Foil active flag | Accidentally deactivated, **restored** (see incident) |

### Critical

#### AC1. Any admin can mint unlimited wallet money and vouchers
- **Steps:** Sign in as an admin **without** any wallet permission (this account) → open `/admin/wallet`.
- **Expected:** Access denied. The page itself says "Superadmin panel".
- **Actual (UI):** "Wallet & Voucher Control" opens with **Credit Wallet Amount**, **Issue Wallet Voucher**, **Disable Wallet System** and **Disallow Wallet Refunds**.
- **Actual (API):** `GET /api/admin/wallet/transactions` → **200** with every wallet transaction in the system.
- **Code:** `WalletController.java:380-430, 505-518` only check `hasAnyRole('ADMIN','SUPER_ADMIN')`, with no permission check. `adminDirectCredit` accepts any list of `userIds` and any `amount > 0`, with **no upper limit and no approval step**.
- **Risk:** An order-handling admin, or a stolen admin token, can credit any customer (including themselves, if they have a customer account) and spend it at checkout.
- **Verification:** Code review plus the 200 on the read endpoint. The live ₹0.01 credit test was **blocked by this session's safety check**, so the write path wasn't exercised on production.
- **Evidence:** `81-admin-wallet-control.png`.

### High

#### AH1. Admin dashboard is broken for admins without analytics permission
- **Steps:** Sign in as this admin → `/admin` or `/admin/dashboard`.
- **Actual:** "Error loading dashboard: Internal server error". The page calls `GET /api/admin/analytics/summary`, which returns **500** for an admin without `view_analytics`. The Products and Orders pages make the same call and show an "Internal server error" toast every time.
- **Expected:** Show the dashboard widgets this admin is allowed to see, and return 403 (not 500) for the rest.
- **Evidence:** `80-admin-home.png`, `87-admin-products.png`.

#### AH2. Cancelling a wallet-paid order marks it "Refund credited" without refunding anything
- **Steps:** Admin → Orders → OD-20261128-88756477 (wallet, ₹1.18) → Cancel → enter a message → Confirm.
- **Actual:**
  - Toast "Order status updated to Cancelled", and stock is restored.
  - The order shows **REFUND CREDITED** / `payment_status: refunded`.
  - The customer's wallet has **no credit**: the only entry for that order is the ₹1.18 DEBIT.
- **Cause:** `AdminOrderServiceImpl.java:524-561`. With wallet refunds disabled, the refund is skipped with only a log warning, then line 559 sets `payment_status = "refunded"` anyway because the amount left to refund through Razorpay is 0. The admin gets no warning.
- **Customer impact:** The customer has paid ₹1.18 and is shown a refund that never happened.
- **Also:**
  - The cancellation message typed in the dialog isn't saved (`admin_message: null`).
  - The Wallet Control page shows "REFUNDS ALLOWED" while the live setting is `returns_enabled: false`, because its settings request fails with 500 and the UI falls back to the default.
- **Evidence:** `83-admin-cancel-dialog.png`, `84-admin-cancel-result.png`.

#### AH3. "Mark Delivered" never saves a delivery date
- **Steps:** Admin → move OD-20261128-24396356 to Delivered.
- **Actual:** `order_status: DELIVERED`, but **`delivered_at: null`**. No code in admin-service or order-service sets `delivered_at`.
- **Impact:** The 3-day return window (`OrderServiceImpl.java:1104`) falls back to `updated_at`, so every later admin edit reopens the window (root cause of CM1). Delivery dates on invoices and timelines are missing too.
- **Evidence:** API response after the status change.

#### AH4. Stock page can't update stock
- **Steps:** Admin → Stock → Kitchen Foil → Update Stock → quantity 1 → Add Stock (or Remove Stock).
- **Actual:** `POST /api/admin/products/{id}/inventory` → **404 "Resource not found"** every time. The backend (`AdminProductController.java`) has no inventory endpoint; stock can only change through the full product PUT. Quantity -5 is caught on the client ("Please enter a valid quantity").
- **Evidence:** `90-admin-stock-modal.png`.

### Medium

| # | Bug | Steps → Actual | Evidence |
|---|---|---|---|
| AM1 | Server accepts invalid products | `POST /api/admin/products {"name":"","price":-5,"stock_quantity":-1}` → **200**, product created (deleted afterwards). No `@NotBlank` / `@Positive` / `@Min(0)` on the product request | API |
| AM2 | Admin permissions don't match what the UI and API check | "Add Item" is only rendered for superadmins (`ProductsPage.jsx:591`) although this admin has `create_products`. The API requires `edit_products` for create **and** delete (`AdminProductController.java:94-129`), so `create_products` / `delete_products` have no effect. Categories page offers "Add Category" with no category permission | `87-admin-products.png`, `89-admin-categories.png` |
| AM3 | Order status is saved exactly as the browser sends it | Admin actions save `PACKAGING`, `SHIPPED`, `IN_TRANSIT`, `OUT_FOR_DELIVERY`, `DELIVERED`, `CANCELLED` in upper case (`AdminOrderServiceImpl.java:426` does `setOrderStatus(status)` with no normalising), while customer flows save lower case. Every case-sensitive check in the frontend (e.g. `OrdersTab.jsx:594`) and the stats (CM4) then misbehave. "Mark Packed" saves `PACKAGING` | API |
| AM4 | Admin APIs without permission return **500** instead of 403 | `/admin/users`, `/admin/coupons`, `/admin/settings`, `/admin/reviews`, `/admin/contacts`, `/admin/audit-logs` → 500 "Internal server error" | API |
| AM5 | Admin "profile locked" note can be bypassed | My Account says edits are "restricted to the Super Administrator", but `PUT /api/auth/me` (CH2) accepts name, phone and **email** changes from any signed-in user, admins included | `89-admin-my-account.png` |

### Low

| # | Bug | Evidence |
|---|---|---|
| AL1 | Unauthorised admin routes behave differently: `/admin/coupons`, `/analytics`, `/settings`, `/reviews`, `/audit-logs` show a clear "ACCESS DENIED (permission)"; `/admin/users`, `/tickets`, `/contacts`, `/returns`, `/roles` render a **blank page**; `/superadmin` renders the broken dashboard | UI sweep |
| AL2 | "2 CATEGORYIES" typo; the categories list has no edit or delete actions | `89-admin-categories.png` |
| AL3 | Stock page shows the **original price** (Heavy Duty ₹799, Standard ₹229) while Products shows the selling price (₹10, ₹1) | `89-admin-stock.png` |
| AL4 | Cancel and Update Stock dialogs aren't marked as dialogs (no `role="dialog"`), so screen readers and automated tests can't find them; Confirm stays disabled until a message is typed, with no hint | `83-admin-cancel-dialog.png` |
| AL5 | Product row icon buttons (Edit, Delete) have **no text or aria-label** | `87-admin-products.png` |
| AL6 | Product Active/Inactive toggle hides a product from the store in **one click, with no confirmation or undo** | Incident above |
| AL7 | Admin orders list shows stale real-customer orders "Confirmed" since 2–3 Sep 2026 (OD-20260903-00215873, OD-20260903-32716790, …), i.e. unfulfilled for nearly 3 months | `82-admin-orders.png` |

### Passed (admin)

- Admin sign-in and permission-based sidebar.
- Orders list with per-status actions.
- Cancel dialog requires a message.
- Status flow Packed → Shipped → In Transit → Out for Delivery → Delivered, with a required courier and tracking number for shipping; tracking is saved and the toasts are correct.
- Cancelling restores stock.
- Product list, delete (204), and active/inactive toggle work.
- Inactive products are hidden from the public API.
- Categories list loads.
- My Account is read-only.
- Coupons, analytics, settings, reviews and audit logs show "Access denied" for this admin.

**Not tested (needs other permissions or the superadmin pass):** coupons, users, analytics, ticket replies (`/admin/contacts` → 500 for this admin), review moderation, return approval and Razorpay refund (pending: the customer must first request the return on OD-20261128-24396356).

## Superadmin flows

Signed in manually by the user as **SUPER_ADMIN** (2026-11-29). 20 sections: Dashboard, Orders, Products, Categories, Stock, Customers, Cases, Reviews, Payments, Analytics, GSTR1, Admins, Audit Logs, Business Profile, Settings, Shipping Settings, WhatsApp Bot, Coupons, Wallet, My Account. All 20 load with no failed API calls.

**Test records:**

| Record | Result |
|---|---|
| Return on OD-20261128-24396356 | Approved → self-shipped → received → **refund FAILED at Razorpay** (SC1). ₹1.18 still owed to the user |
| Ticket OD-TKT-697E749F | Reply and Close **both failed** (SH2). Still open |
| Coupons E2ETEST10 / E2ETEST150 / E2ETESTNEG | Created, then **deleted** (204). E2ETEST10 was **active** for about 2 min despite "Activate" being unchecked (SM4) |
| Review "poor quality" (owner's test review) | Hidden → published again. Rating 4.0 → 5.0 → 4.0 restored |
| GSTR1 export | `123-GSTR1_2026-11-29.xlsx` downloaded |

**Not touched (production config / messaging):**
- Settings (banner, loyalty, **Enable Maintenance Mode**).
- Shipping settings.
- Business profile.
- WhatsApp settings and "Test WhatsApp API now" (sends a message).
- Wallet system / refund-policy toggles and wallet credit.
- Creating an admin (needs a password; that's for the user to enter).

### Critical

#### SC1. Online payments can't be refunded: the live Razorpay account has refunds disabled
- **Steps (end-to-end, real money):**
  1. Customer pays ₹1.18 (`pay_U5gEcmLeHuHtxP`) for OD-20261128-24396356.
  2. Admin: Delivered.
  3. Customer: refund return, then self-ship (India Post, `E2ERETURN001`).
  4. Superadmin: Approve → Mark Received → **Process Refund & Restock** → confirm "initiate an automatic Razorpay refund".
- **Expected:** A Razorpay refund (`rfnd_…`), `payment_status: refunded`, money back to the customer in 5–7 days.
- **Actual (from the server):**
  - Item `return_status: REFUND_FAILED`, order `payment_status: refund_pending`.
  - Recorded reason: **"Razorpay bank refund of ₹1.18 FAILED: Razorpay Gateway Error: BAD_REQUEST_ERROR: Refunds cannot be created on your account."**
  - Stock was restocked anyway (1025 → 1026).
- **Impact:**
  - No online-paid return or cancellation can be refunded automatically. Every past refund on the site is `refund_method: manual`.
  - The policy page promises refunds in 5–7 days, and "instant" ones for UPI.
- **Fix:** Enable refunds on the Razorpay account (usually blocked by KYC/activation or a negative balance), then use "Retry auto refund".
- **The user's ₹1.18 is still unrefunded.** Refund it from the Razorpay dashboard, or retry after refunds are enabled.

#### Related findings in the refund flow
- **(High) The failure is hidden.** The order header shows **"REFUND INITIATED"** while the item says "REFUND FAILED". The gateway reason is only stored in item remarks; the UI shows just "Refund failed" with a "Retry auto refund" button and no explanation.
- **(Medium) Code risk:** any Razorpay error message containing "already refunded" or "amount_refunded" is treated as a **successful** refund (`refund_id: "already_refunded"`) (`AdminOrderServiceImpl.java:323-333`).
- **(Medium) Code smell:** a hard-coded payment ID `pay_TWMGtJGVtx5923` is bound to order "…43219837" in production refund code (`AdminOrderServiceImpl.java:188-193`).
- **(Low) Refund confirmation** uses the browser's native `confirm()` dialog.
- **(Low) Mark Received** happens in one click with no confirmation.
- **(Low) Self-ship form:** Submit is enabled with empty fields and fails silently. Its courier list (5) differs from the code constant (11) and from the admin shipping list (11 different ones).

**Return flow steps that worked (verified on the server at each step):**

| Step | Status |
|---|---|
| Request | `RETURN_REQUESTED` |
| Approve | `RETURN_APPROVED` (self-ship pending) |
| Customer self-ship | `SELF_SHIPPED` (courier and tracking shown to admin) |
| Mark Received | `RETURN_RECEIVED` |
| Process refund | Razorpay **rejected**, see above |

### High

#### SH1. GSTR1 export ignores the selected period and isn't in GSTR-1 format
- **Steps:** GSTR1 → Monthly → November 2026 → Download.
- **Actual:**
  - The file has **all 172 orders (16 Apr – 28 Nov 2026)**, of which 3 are in November.
  - It includes cancelled, failed and refunded orders (even OD-20261128-88756477) and test customers ("Test COD Buyer").
  - It has only 7 columns (`Order Number, Order Date, Customer Name, Total Amount, Discount, GST (18%), Status`). There's no GSTIN, invoice number series, place of supply, HSN, taxable value, CGST/SGST/IGST split, B2B/B2CS sections, or credit notes for returns.
- **Impact:** Using this for GST filing would over-report turnover by about ₹1.6 lakh (sum of all rows ₹160,325) and isn't accepted GSTR-1 structure.
- **Evidence:** `123-GSTR1_2026-11-29.xlsx`.

#### SH2. Support tickets can't be answered or closed by anyone
- **Reply:** Cases → OD-TKT-697E749F → View & Reply → type reply → REPLY → `POST /admin/contacts/{id}/reply` **500**.
  - Cause: the frontend sends `{"reply_message": …}` (`InquiriesPage.jsx:361`) but the backend reads `payload.get("reply")` (`ContactController.java:93`), so it gets null.
- **Close Inquiry:** `PUT /admin/contacts/{id}/status` → **404** (no such endpoint).
- **Combined with CM9** (customer replies → 404): no one can respond to or resolve a ticket. 18 tickets are open or pending, some since May 2026.
- **Evidence:** `107-superadmin-case-detail.png`, `108-case-replied-closed.png`.

#### SH3. Dashboard numbers are wrong
Compared with the 172 orders from `/api/admin/orders`:

| Tile | Shows | Actual |
|---|---|---|
| "Completed orders" | **172** | That's the total of all orders |
| Delivered | 27 | **26** |
| Returned | 60 | **75** return/refund statuses |
| Status tiles summed (24+4+27+60+41) | 156 | **172** |
| "Avg delivery time" | **1.7 hours** | Meaningless: 13 of 26 delivered orders have no `delivered_at` (AH3) |
| Total revenue | ₹77,300.25 | No consistent definition. Paid and not refunded = ₹78,185.63; not cancelled/failed = ₹82,805.19 |
| Customers "Liable lifetime" | ₹37,135 | Contradicts revenue |

- **Evidence:** `100-superadmin-dashboard.png`.

### Medium

| # | Bug | Steps → Actual | Evidence |
|---|---|---|---|
| SM1 | Audit log is incomplete and attributes actions to the wrong user | Product create/delete/toggle are logged under "KLU" ✓. **Not logged:** admin order status changes (Packed → … → Delivered on 28 Nov) and the admin cancel that set "Refund credited" (AH2). The superadmin's return approval is logged as **"System Process / SYSTEM"** | `120-superadmin-audit-logs.png`, `/api/admin/audit-logs` |
| SM2 | Coupon server validation missing | `POST /admin/coupons` accepted `discount_value: 150` (percentage) and `discount_value: -50` (flat) with `min_cart_value: -1` → 200 (deleted afterwards). The UI percentage field has no max | API |
| SM3 | Approval/cancel messages to the customer aren't stored | Approve Return message and Cancel Order message → `admin_message: null`; the message is only passed to the email | API |
| SM4 | "Activate coupon immediately" is ignored | Created E2ETEST10 with the box **unchecked** → saved `is_active: true` (live for about 2 min until deleted) | API |
| SM5 | Payments ledger shows refunds that never happened | Financial Audit lists OD-20261128-88756477 as `REFUNDED −₹1.18`, transaction ID **"COD"** (it was a wallet payment and was never refunded, AH2) | `11x-superadmin-payments.png` |

### Low

| # | Bug | Evidence |
|---|---|---|
| SL1 | Audit Logs stays on "LOADING SYSTEM LOGS…" when opened from the sidebar (no request is sent); works after a full reload | `120-superadmin-audit-logs.png` |
| SL2 | Opening a case URL directly (`/superadmin/cases/{id}`) shows the list, not the case | — |
| SL3 | Coupon list shows DIWALI25 expiry **09 Jul 2026** while the public popup data has **26 May 2026**; coupon code typo "CHISTMAS30" | `121-coupon-form.png` |
| SL4 | Approved-return row shows "FINALIZED" with no actions, although the return still needs "received" and refund steps | `104-return-approved.png` |

### Passed (superadmin)

- All 20 sections load.
- Wallet page shows the real refund policy ("Refunds blocked").
- Return approval with item selection.
- Review hide/publish recalculates the public rating.
- Coupon create/delete.
- GSTR1 download works (content wrong, SH1).
- Admin form offers role templates and 14 permission groups.
- Customers, analytics, payments and stock pages load.

