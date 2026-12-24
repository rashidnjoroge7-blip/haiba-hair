# AGENTS.md — HaibaHair (`haibahair.co.ke`)

Guidance for coding agents and contributors working in this repository.

## Project Overview

**HaibaHair** is a luxury e-commerce storefront and Admin Portal for midrange 100% human hair based in Mombasa, Kenya (`haibahair.co.ke`).

- **Currency:** Kenyan Shillings (`KES`), formatted cleanly (e.g., `KES 22,500`).
- **Delivery Coverage:** Mombasa zones (Mombasa Island, Nyali, Bamburi, Shanzu, Likoni, Changamwe) and nationwide courier across Kenya.
- **Brand Aesthetic:** Deep obsidian black (`#09090B` / `#111114`), champagne gold accents (`#C8A24A` / `#D5B259`), and crisp white typography.
- **Payments:**
  - **WhatsApp Checkout:** Active on product detail pages, cart drawer, and cart page.
  - **Pesapal API 3.0 (M-Pesa / Visa / Mastercard):** Implemented server-side and marked **Pending** until credentials and IPN ID are configured in environment secrets.

## Tech Stack

- **Frontend:** React 19, Vite 8, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), `lucide-react`
- **Backend:** Express 4 (`server.ts`), run in development via `tsx server.ts` with Vite middleware mounted (`NODE_ENV !== 'production'`)
- **Validation & Auth:** `zod` request validation, `jose` remote JWKS verification for Firebase ID tokens on protected `/api/admin/*` and `/api/pesapal/register-ipn` routes
- **Database & Authentication:** Firebase Auth (Google Sign-In) and Cloud Firestore (`firebase-applet-config.json`), with server-side REST calls forwarding the verified admin's Firebase ID token

> **Important:** Do **not** assume Next.js or App Router patterns. This is a React + Vite SPA served by Express (`server.ts`).

## Repository Structure

```text
server.ts                     # Express entry point, API routes, JWT guard, Vite dev middleware
lib/
  db.ts                       # Firestore REST repository, catalog cache, seeding, audit logs
  pesapal.ts                  # Server-only Pesapal API 3.0 client helpers
types/
  commerce.ts                 # Shared REST API types (Product, Category, InventoryLogEntry, DatabaseStatus)
firestore.rules               # Hardened Firestore security rules (lint with ESLint)
firebase-blueprint.json       # Firestore entity schema blueprint
firebase-applet-config.json   # Client Firebase project & database ID config
src/
  App.tsx                     # Client-side router, storefront state, cart persistence, admin shell
  index.css                   # Tailwind v4 entry and design tokens
  assets/images/              # Studio product and hero images
  lib/
    adminApi.ts               # Typed fetch wrappers attaching Firebase Bearer ID tokens
    firebase.ts               # Firebase Web SDK initialization & error helpers
    format.ts                 # KES currency, dates, stock badges, Kenyan phone validation
    gmailApi.ts               # Direct Gmail REST API helpers & order email draft builder
    gmailAuth.ts              # Client-side GoogleAuthProvider OAuth (in-memory token only)
    seedData.ts               # Starter HaibaHair catalog & default Mombasa delivery zones
    storeService.ts           # Direct Firestore client SDK helpers (orders, settings, admin check)
    types.ts                  # Storefront UI types
    variants.ts               # Length, lace, pack, and bottle variant pricing/SKU resolution
  components/
    StoreHeader.tsx, StoreFooter.tsx, StorefrontHome.tsx
    ProductDetailPage.tsx, ProductMedia.tsx, PaymentBadges.tsx, StatusText.tsx
    CartDrawer.tsx, CartPage.tsx, WishlistDrawer.tsx
    CheckoutPage.tsx, CheckoutCallbackPage.tsx
    WhatsAppCheckoutPanel.tsx, GoogleSignInButton.tsx, ErrorBoundary.tsx
    admin/
      AdminLayout.tsx, AdminLogin.tsx, AdminOverview.tsx
      AdminProducts.tsx, AdminProductForm.tsx, AdminInventory.tsx
      AdminOrders.tsx, AdminGmail.tsx, AdminSettings.tsx
```

## Key Commands

| Command | Purpose |
| --- | --- |
| `npm install` | Install dependencies |
| `npm run dev` | Start Express + Vite dev server on port `3000` (`tsx server.ts`) |
| `npm run build` | Build frontend production bundle to `dist/` (`vite build`) |
| `npm start` | Start server (`node server.ts`) |
| `npm run lint` | Type-check with `tsc --noEmit` |
| `npx eslint firestore.rules` | Lint Firestore security rules with `@firebase/eslint-plugin-security-rules` |

## Coding & Architecture Rules

1. **Secrets & Environment Boundaries**
   - Keep `PESAPAL_BASE_URL`, `PESAPAL_CONSUMER_KEY`, `PESAPAL_CONSUMER_SECRET`, `PESAPAL_IPN_ID`, `GEMINI_API_KEY`, and `ADMIN_EMAIL` strictly on the server via `process.env`. Never prefix private secrets with `VITE_`.
   - Never hardcode credentials or commit `.env` files. Update `.env.example` when introducing new variables.
2. **Backend & Auth**
   - Do **not** add `firebase-admin` unless moving to an environment with IAM service-account access. Continue verifying Firebase ID tokens with `jose` in `verifyAdminBearer` and forwarding the admin Bearer token to Firestore REST calls in `lib/db.ts`.
   - Protect every mutating admin endpoint with `verifyAdminBearer` and validate request bodies with `zod`.
   - Never trust client-supplied prices or payment statuses when finalizing orders; verify payment amount and status server-side via Pesapal before marking orders `COMPLETED` or dispatching.
3. **Firestore Rules & Schema Sync**
   - Whenever modifying Firestore collections or document fields, keep `firebase-blueprint.json`, `firestore.rules`, `lib/db.ts`, and `src/lib/storeService.ts` aligned.
   - Always run `npx eslint firestore.rules` after changing `firestore.rules` and redeploy rules before testing writes.
   - Maintain global default-deny (`match /{document=**} { allow read, write: if false; }`), `request.time` timestamps, `isValidId()` checks, and strict `affectedKeys().hasOnly(...)` update gates.
   - Never silently swallow Firestore write errors in memory fallback; surface errors clearly to the Admin UI.
4. **UI & Styling**
   - Use Tailwind CSS v4 utility classes and HaibaHair's obsidian/gold/white design tokens. Avoid inline styles and separate CSS files.
   - Use `tabular-nums` for KES prices, KPIs, and inventory balances.
   - Avoid `window.alert` and `window.open`; use inline modals and `<a target="_blank" rel="noopener noreferrer">` links (e.g., for WhatsApp checkout).
   - Escape CSV exports against spreadsheet formula injection (`escapeCsvCell` in `src/lib/adminApi.ts`).
5. **Catalog & Inventory**
   - Soft-archive products (`status: 'ARCHIVED'`) via `DELETE /api/admin/products/:id` so historical order records remain intact.
   - Record every stock change as an immutable document in `/inventoryLogs/{logId}` and reject adjustments that would produce negative stock.
   - Do not auto-seed Firestore on mount; seeding runs only from an explicit signed-in admin click (**Initialize & Seed Database**).

## Verification Checklist

Before finishing any code change:
- Run `npm run lint` (`tsc --noEmit`).
- Run `npm run build` (`vite build`).
- If `firestore.rules` changed, run `npx eslint firestore.rules` and verify zero errors.
- Confirm unauthenticated requests to `/api/admin/*` return `401`.
