# AIS Speed by CV Hasil USA — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a full-stack automotive marketplace & Rekber escrow web application (**AIS Speed *by CV Hasil USA***) with a Gelap Paddock Motorsport storefront, atomic stock-locking Rekber checkout, public order tracking, member listing moderation, and a protected Admin Panel.

**Architecture:** Modular Node.js + Express REST API backed by SQLite (`better-sqlite3`) and disk-based multipart uploads (`multer`), serving a Vanilla HTML/CSS/JS frontend (`public/`) with bespoke generated automotive imagery. All fee rules, bank/QRIS details, and seller commission settings live in the `settings` table so Bos can change business rules anytime from the Admin Panel without touching code.

**Tech Stack:** Node.js 22 (built-in `node:test`, `node:crypto`), Express 4, `better-sqlite3`, `multer`, `cookie-parser`, Vanilla HTML5 / CSS3 (custom properties, mobile-first), Vanilla ES Modules JS.

**Spec:** `/home/antigravity/ais_speed_marketplace/docs/superpowers/specs/2026-12-30-ais-speed-marketplace-design.md`

## Global Constraints

- Brand name: **AIS Speed** with official subtitle **by CV Hasil USA**.
- Visual theme: **Gelap Paddock Motorsport** (`#0D0F12` carbon asphalt, `#15181E` paddock surface, `#1C2028` machined slate, `#F3F4F6` titanium white, `#DC2626` racing crimson, `#D99B26` anodized gold, `#10B981` safe emerald). Zero purple/violet accents, zero glowing neon borders, zero grid backgrounds.
- Fee defaults (all editable in Admin Settings):
  - `OFFICIAL` stock: `Rp0` Rekber fee (`official_free_fee = "1"`).
  - `MEMBER` stock `< Rp500.000`: `2%` (min `Rp10.000`).
  - `MEMBER` stock `>= Rp500.000`: `3%`.
  - Seller listing commission (`seller_fee_percent`): `0%` initially.
  - Interbank transfer fee (`interbank_fee`): `Rp6.500` deducted from seller payout when seller bank differs from CV Hasil USA's main bank; `Rp0` for same bank (case-insensitive trimmed comparison).
- Shipping (`ongkir`) is excluded from checkout total with clear notice: *"Belum termasuk ongkir — tarif kurir disepakati bersama Admin via WA setelah order"*.
- No placeholder boxes: generate bespoke automotive hero and product images via `generate_image`.
- Project root: `/home/antigravity/ais_speed_marketplace`.

## Review Focus

1. **Concurrent / Double-Buy Race on 1-of-1 Member Parts:** Two simultaneous `POST /api/orders` requests for the same `stock = 1` product must succeed for exactly one buyer and return `409 Conflict` for the second, leaving `stock = 0` and `status = 'RESERVED'`.
2. **Invalid / Non-Image File Upload:** Uploading a `.exe`/`.html`/oversized (>5 MB) file to product submission, payment proof, or QRIS upload must be rejected with `400` and never saved as executable content.
3. **Public Tracking PII Leakage & Unauthorized Confirmation:** `GET /api/orders/:code` must never return full `buyer_wa`, `buyer_address`, or `seller_bank_account`; `POST /api/orders/:code/confirm` must reject wrong 4-digit WA suffixes with `403` and reject confirming orders not yet in `SHIPPED` state with `400`.
4. **Order Cancellation Stock Restoration:** Admin setting an order to `CANCELLED` must restore `stock = stock + 1` and revert `RESERVED` -> `APPROVED` exactly once (idempotent if already `CANCELLED`).
5. **Interbank Fee Edge Cases:** Seller bank input with different casing/spacing (e.g., `" bca "` vs `"BCA"`) must count as same bank (`interbank_fee = 0`), while `"BRI"` vs `"BCA"` must deduct `6500` from `seller_payout` (clamped at `>= 0`).

---

## File Structure

- `package.json` — dependencies & scripts (`start`, `test`)
- `server/fees.js` — pure Rekber & seller payout calculator
- `server/db.js` — SQLite schema initialization, default settings, seed data loader
- `server/auth.js` — scrypt password hashing, in-memory session store, `requireAdmin` middleware
- `server/upload.js` — shared `multer` image-only upload middleware (5 MB limit, jpg/png/webp)
- `server/routes/public.js` — public catalog, member submission, checkout, proof upload, masked tracking, buyer confirmation, testimonials
- `server/routes/admin.js` — admin auth, summary KPIs, product moderation/CRUD, order workflow + payout view, settings + QRIS upload
- `server/app.js` — Express app factory `createApp({ dbPath, uploadDir })`
- `server/index.js` — HTTP server entrypoint
- `public/assets/*.jpg` — generated automotive hero banner + 8 product photos
- `public/css/style.css` — Gelap Paddock Motorsport design system & responsive layouts
- `public/index.html`, `public/js/api.js`, `public/js/app.js` — public storefront SPA
- `public/admin.html`, `public/js/admin.js` — Admin Panel Bos
- `tests/fees.test.js`, `tests/api.test.js` — automated test suites

---

### Task 1: Project Setup & Rekber Fee Engine (`server/fees.js`)

**Files:**
- Create: `package.json`
- Create: `server/fees.js`
- Test: `tests/fees.test.js`

**Interfaces:**
- Produces: `calculateEscrowBreakdown({ itemPrice, sourceType, sellerBankName, settings })` returning `{ itemPrice, escrowFee, sellerFee, interbankFee, isSameBank, sellerPayout, totalAmount }`.

- [ ] **Step 1: Initialize `package.json` and install dependencies**
  - Create `package.json` (`"type": "module"`, `"scripts": { "start": "node server/index.js", "test": "node --test tests/*.test.js" }`) and install `express`, `better-sqlite3`, `multer`, `cookie-parser`.
- [ ] **Step 2: Write failing tests in `tests/fees.test.js`**
  - Assert `OFFICIAL` stock with `official_free_fee: "1"` returns `escrowFee === 0`, `totalAmount === itemPrice`.
  - Assert `MEMBER` stock `< 500000` (e.g., `250000`) returns `escrowFee === 10000` (2% = 5000 clamped to min `10000`), and `450000` returns `10000` (`2% = 9000` -> `10000`).
  - Assert `MEMBER` stock `>= 500000` (e.g., `1000000`) returns `escrowFee === 30000` (`3%`), `totalAmount === 1030000`.
  - Assert same bank (`" bca "` vs `"BCA"`) returns `isSameBank === true`, `interbankFee === 0`, `sellerPayout === 1000000`.
  - Assert different bank (`"BRI"` vs `"BCA"`) returns `isSameBank === false`, `interbankFee === 6500`, `sellerPayout === 993500`.
  - Assert `seller_fee_percent: "2"` deducts `2%` seller commission from `sellerPayout`.
- [ ] **Step 3: Run `node --test tests/fees.test.js` and verify FAIL**
- [ ] **Step 4: Implement `calculateEscrowBreakdown` in `server/fees.js`**
- [ ] **Step 5: Run `node --test tests/fees.test.js` and verify PASS**
- [ ] **Step 6: Initialize git repo and commit Task 1**

---

### Task 2: Database Layer, Auth & Upload Guard (`server/db.js`, `server/auth.js`, `server/upload.js`)

**Files:**
- Create: `server/db.js`
- Create: `server/auth.js`
- Create: `server/upload.js`

**Interfaces:**
- Produces in `server/db.js`: `initDb(dbPath)` returning SQLite `db` instance with WAL mode enabled, all 5 tables (`products`, `orders`, `testimonials`, `settings`, `admins`), default settings, default admin (`admin` / `aisspeed2026`), and `seedInitialData(db)` (idempotent).
- Produces in `server/auth.js`: `hashPassword(pw)`, `verifyPassword(pw, stored)`, `createSession(admin)`, `getSession(token)`, `destroySession(token)`, `requireAdmin(req, res, next)`.
- Produces in `server/upload.js`: `createImageUpload(uploadDir)` returning `multer` instance restricting uploads to `image/jpeg`, `image/png`, `image/webp` and `<= 5MB`.

- [ ] **Step 1: Implement `server/db.js` with exact schema & idempotent seed helper**
  - Include default settings: `bank_name: "BCA"`, `bank_account: "1234-5678-90"`, `bank_holder: "CV Hasil USA"`, `qris_image_url: ""`, `admin_wa: "6281234567890"`, `fee_low_percent: "2"`, `fee_high_percent: "3"`, `fee_threshold: "500000"`, `fee_min: "10000"`, `interbank_fee: "6500"`, `seller_fee_percent: "0"`, `official_free_fee: "1"`.
  - Seed 8 automotive products (mix of `OFFICIAL` stock `> 1` and `MEMBER` stock `1`), 4 verified testimonials, and 2 sample Rekber orders (`AIS-2026-DEMO01` in `SHIPPED`, `AIS-2026-DEMO02` in `COMPLETED`).
- [ ] **Step 2: Implement `server/auth.js` and `server/upload.js`**
- [ ] **Step 3: Smoke-check DB init via `node -e`**
- [ ] **Step 4: Commit Task 2**

---

### Task 3: Public & Admin REST APIs (`server/routes/public.js`, `server/routes/admin.js`, `server/app.js`, `server/index.js`)

**Files:**
- Create: `server/routes/public.js`
- Create: `server/routes/admin.js`
- Create: `server/app.js`
- Create: `server/index.js`
- Test: `tests/api.test.js`

**Interfaces:**
- Consumes: `initDb`, `seedInitialData`, `calculateEscrowBreakdown`, `requireAdmin`, `createImageUpload`.
- Produces: `createApp({ dbPath, uploadDir, seed })` returning `{ app, db }`.
- Public endpoints:
  - `GET /api/settings/public` (returns bank info, QRIS URL, admin WA, fee rules, live trust stats)
  - `GET /api/products` (filters: `q`, `category`, `bike_type`, `condition`, `source_type`, `sort`; returns only `APPROVED` or `RESERVED`)
  - `GET /api/products/:id` (product detail + computed fee preview)
  - `POST /api/products/submit` (multipart image + seller bank info -> saves as `PENDING`, `source_type = 'MEMBER'`, `stock = 1`)
  - `POST /api/orders` (SQLite `db.transaction` atomic stock decrement & `RESERVED` lock -> random `AIS-2026-XXXXXX` code)
  - `POST /api/orders/:code/proof` (multipart image -> sets `PROOF_UPLOADED`)
  - `GET /api/orders/:code` (masked PII tracking view)
  - `POST /api/orders/:code/confirm` (requires `wa_last4` matching buyer WA + `status === 'SHIPPED'` -> sets `BUYER_CONFIRMED`)
  - `GET /api/testimonials`
- Admin endpoints:
  - `POST /api/admin/login`, `POST /api/admin/logout`, `GET /api/admin/me`
  - `GET /api/admin/summary` (separated `officialRevenue`, `memberEscrowHeld`, `estimatedCommission`, `pendingListings`, `activeOrders`)
  - `GET /api/admin/products`, `POST /api/admin/products`, `PATCH /api/admin/products/:id`, `DELETE /api/admin/products/:id`
  - `GET /api/admin/orders`, `PATCH /api/admin/orders/:code` (status update, courier/tracking, idempotent stock restore on `CANCELLED`, marks `SOLD` on `COMPLETED` if stock 0)
  - `GET /api/admin/settings`, `PUT /api/admin/settings` (supports optional QRIS multipart upload)

- [ ] **Step 1: Write failing integration tests in `tests/api.test.js`**
  - Cover all 5 Review Focus items:
    1. Double-buy atomic lock (`201` then `409`).
    2. Invalid non-image upload rejected (`400`).
    3. Masked tracking PII + 4-digit WA confirmation (`403` wrong digits, `400` wrong state, `200` valid `SHIPPED` -> `BUYER_CONFIRMED`).
    4. Admin cancel order restores stock (`RESERVED` -> `APPROVED`, `stock` back to `1`, idempotent on second cancel).
    5. Full lifecycle: member submit -> admin login -> admin approve -> buyer checkout (3% fee + interbank Rp6.500 check) -> proof upload -> `FUNDS_HELD` -> `SHIPPED` -> buyer confirm -> admin `COMPLETED`.
- [ ] **Step 2: Run `node --test tests/api.test.js` and verify FAIL**
- [ ] **Step 3: Implement `server/routes/public.js`, `server/routes/admin.js`, `server/app.js`, and `server/index.js`**
- [ ] **Step 4: Run `npm test` and verify 100% PASS**
- [ ] **Step 5: Commit Task 3**

---

### Task 4: Bespoke Automotive Visual Assets (`public/assets/`)

**Files:**
- Create: `public/assets/hero_paddock.jpg` + 8 bespoke product images (`prod_knalpot.jpg`, `prod_kaliper.jpg`, `prod_shock.jpg`, `prod_helm.jpg`, `prod_jaket.jpg`, `prod_gloves.jpg`, `prod_velg.jpg`, `prod_master_rem.jpg`)

- [ ] **Step 1: Generate bespoke motorsport paddock hero banner (16:9) and 8 clean dark-studio motorcycle sparepart & riding apparel product photos using `generate_image`**
- [ ] **Step 2: Copy generated images into `public/assets/` and verify `server/db.js` seed paths match exact filenames**
- [ ] **Step 3: Commit Task 4**

---

### Task 5: Gelap Paddock Motorsport Storefront (`public/index.html`, `public/css/style.css`, `public/js/api.js`, `public/js/app.js`)

**Files:**
- Create: `public/css/style.css`
- Create: `public/js/api.js`
- Create: `public/index.html`
- Create: `public/js/app.js`

**Interfaces:**
- Consumes: Public API endpoints from Task 3.

- [ ] **Step 1: Build `public/css/style.css` design system**
  - Google Fonts `Chakra Petch` (headings/prices) + `Plus Jakarta Sans` (body/UI).
  - Carbon asphalt dark palette, subtle machined borders, tactile card hover elevation, responsive grid (desktop & mobile one-thumb friendly), clean modal sheets, status timeline stepper.
- [ ] **Step 2: Build `public/js/api.js` fetch helper and Rupiah/WA formatters**
- [ ] **Step 3: Build `public/index.html` and `public/js/app.js`**
  - Sticky header (`AIS SPEED` + `by CV Hasil USA` badge, instant search, Lacak Pesanan, Jual Barang, Admin link).
  - Motorsport Hero with live trust counters & CTA.
  - 3-Step Rekber Trust Strip + Transparent Fee Schedule Banner (`<500rb 2%`, `>=500rb 3%`, `Sesama Bank Gratis / Beda Bank -Rp6.500`, `Titip Jual Sementara 0%`).
  - Automotive Filter Bar (Category, Bike Type, Condition, Source Official/Member, Sort).
  - Product Grid with crisp imagery, source badge (`OFFICIAL AIS` gold / `TITIP JUAL TERVERIFIKASI` emerald), bike compatibility pill, condition, price, stock/reserved indicator.
  - Product Detail + Live Rekber Fee Calculator + Checkout Modal (with Rekening CV Hasil USA, QRIS display if uploaded, random tracking code, Upload Bukti Transfer, and direct WA Admin button).
  - Member "Jual Barang" Modal (with photo upload & bank payout fee preview).
  - "Lacak Pesanan" Modal (6-step Rekber timeline, masked buyer info, resi display, 4-digit WA buyer confirmation).
  - Verified Testimonials section + Official CV Hasil USA Footer + Floating WA Admin button.
- [ ] **Step 4: Commit Task 5**

---

### Task 6: Admin Panel Bos (`public/admin.html`, `public/js/admin.js`) & End-to-End Visual Verification

**Files:**
- Create: `public/admin.html`
- Create: `public/js/admin.js`

**Interfaces:**
- Consumes: Admin API endpoints from Task 3.

- [ ] **Step 1: Build `public/admin.html` and `public/js/admin.js`**
  - Clean Admin Login screen.
  - 5 tabs:
    1. **Ringkasan:** Official Revenue, Member Escrow Held, Commission Earned, Pending Listings, Active Orders.
    2. **Moderasi Titip Jual:** Review `PENDING` member items with photo, seller WA & bank, 1-click **ACC Tayang** / **Tolak**.
    3. **Kelola Katalog:** Add new `OFFICIAL` AIS Speed stock (with photo upload & multi-unit stock), edit price/stock/status, delete.
    4. **Transaksi Rekber:** View orders, preview uploaded **Bukti Transfer**, see exact **Kalkulator Pencairan Bersih** (Harga - Potongan Seller - Biaya Beda Bank Rp6.500 jika beda bank), advance status (`FUNDS_HELD`, input Kurir + Resi -> `SHIPPED`, `COMPLETED`, `CANCELLED`), and 1-click WA Pembeli / WA Penjual.
    5. **Pengaturan Toko:** Update Bank Utama CV Hasil USA, upload/replace QRIS image, Admin WA, Rekber fee tiers (`<500rb`, `>=500rb`, min), Interbank fee (`6500`), Seller listing fee (`0%` ready to raise anytime), Official free fee toggle.
- [ ] **Step 2: Run full automated test suite (`npm test`) and verify 100% PASS**
- [ ] **Step 3: Start server (`IsDaemon: true`) and run live Playwright/browser visual & functional inspection across desktop (1440px) and mobile (390px) viewports (Home, Detail+Checkout, Titip Jual, Lacak Pesanan, Admin Panel)**
- [ ] **Step 4: Commit Task 6**
