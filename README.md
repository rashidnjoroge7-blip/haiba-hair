# HaibaHair — Luxury E-Commerce Storefront & Admin Portal

**HaibaHair** (`haibahair.co.ke`) is a full-stack e-commerce storefront and Admin Portal built for a Mombasa, Kenya human hair brand offering midrange 100% virgin human hair units, bundles, closures, bobs, and hair care.

- **Storefront Design:** Obsidian black, champagne gold accents, and crisp white typography tailored for mobile and desktop shoppers.
- **Currency & Delivery:** Kenyan Shillings (`KES`) with delivery fee calculation across Mombasa zones (Mombasa Island, Nyali, Bamburi, Shanzu, Likoni, Changamwe) and nationwide courier options across Kenya.
- **Payments:** Pre-filled **WhatsApp Checkout** (active) and **Pesapal API 3.0** hosted M-Pesa/Visa/Mastercard checkout (server routes implemented; marked **Pending** until credentials and IPN ID are configured).

## Tech Stack

- **Frontend:** React 19, Vite 8, TypeScript, Tailwind CSS v4, Lucide Icons
- **Server:** Express 4 (`server.ts`) with Zod validation and `jose` Firebase JWT verification
- **Database & Auth:** Firebase Authentication (Google Sign-In) and Cloud Firestore (`firebase-applet-config.json`)
- **Payments API:** Pesapal API 3.0 (`lib/pesapal.ts`)

## Quick Start (Local / VS Code)

1. **Clone the repository**
   ```bash
   git clone https://github.com/rashidnjoroge7-blip/pwani-hair.git
   cd pwani-hair
   ```
2. **Install dependencies**
   ```bash
   npm install
   ```
3. **Configure environment variables**
   Copy `.env.example` to `.env` and fill in values as needed:
   ```bash
   cp .env.example .env
   ```
   | Variable | Required | Purpose |
   | --- | --- | --- |
   | `APP_URL` | Yes (for Pesapal callbacks) | Public base URL of the running app |
   | `ADMIN_EMAIL` | Optional | Comma-separated additional admin Google emails |
   | `PESAPAL_BASE_URL` | Optional | Sandbox: `https://cybqa.pesapal.com/pesapalv3` · Live: `https://pay.pesapal.com/v3` |
   | `PESAPAL_CONSUMER_KEY` | For Pesapal | Server-side consumer key (never expose to client) |
   | `PESAPAL_CONSUMER_SECRET` | For Pesapal | Server-side consumer secret (never expose to client) |
   | `PESAPAL_IPN_ID` | For Pesapal | Registered IPN ID from **Admin → Settings** |
   | `GEMINI_API_KEY` | Optional | Server-side API key if AI features are enabled |

4. **Run the development server**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.

5. **Type-check, lint rules, and build**
   ```bash
   npm run lint
   npx eslint firestore.rules
   npm run build
   ```

## Application Routes

### Storefront
- `/` — Editorial homepage with hero, category filtering, and product grid
- `/products/:slug` — Product detail page with variant selectors, care/fit accordions, gallery thumbnails, live stock badge, **Checkout via WhatsApp**, and related products
- `/cart` — Shopping bag with quantity caps, delivery estimates, and WhatsApp/online checkout actions
- `/checkout` — Customer form with Kenyan phone validation, delivery zone fee calculation, and Pesapal checkout initiation
- `/checkout/callback` — Server-verified order confirmation and payment status page

### Admin Portal (Google Sign-In Required)
- `/admin/login` — Administrator sign-in (verified Google account)
- `/admin` — Dashboard overview with live KPIs, **Firestore Database Status** card, **Initialize & Seed Database** button, recent orders, and low-stock quick restock
- `/admin/products` — Full catalog CRUD (`ACTIVE`, `DRAFT`, `ARCHIVED`), featured/status toggles, search, and filters
- `/admin/products/new` & `/admin/products/:id` — Product editor with auto-slug, SKU validation, tags, gallery URLs, and up to 4 pinned related products
- `/admin/inventory` — Stock level monitoring, inline adjustments, restock threshold editing, movement audit log, and formula-safe CSV export
- `/admin/orders` — Order management with payment status tracking and fulfillment updates
- `/admin/settings` — Announcement bar, WhatsApp/support phone, delivery zones, and Pesapal IPN registration & lookup

## API Endpoints

### Public Storefront
- `GET /api/health` — Service health check
- `GET /api/products` — Published products (`?category=`, `?search=`, `?featured=true`, `?inStock=true`, `?limit=`, `?page=`)
- `GET /api/products/:slug` — Product details with computed `relatedProducts`
- `GET /api/categories` — Active categories with counts

### Admin-Protected (`Authorization: Bearer <Firebase ID Token>`)
- `GET /api/admin/database/status` — Live Firestore document counts (`products`, `inventoryLogs`, `settings/storefront`)
- `POST /api/admin/products/seed` — Non-destructive seed of starter products and opening audit logs
- `GET /api/admin/products` — List all products (`ACTIVE`, `DRAFT`, `ARCHIVED`)
- `POST /api/admin/products` — Create product and revalidate storefront cache
- `PATCH /api/admin/products/:id` — Update product details, pricing, status, or featured flag
- `DELETE /api/admin/products/:id` — Soft-archive product (`status: 'ARCHIVED'`)
- `GET /api/admin/inventory/logs` — Fetch immutable inventory movement logs
- `POST /api/admin/inventory/adjust` — Atomically adjust stock (`RESTOCK`, `SALE`, `CORRECTION`, `RETURN`) and write an audit log entry
- `GET /api/pesapal/register-ipn` / `POST /api/pesapal/register-ipn` — List or register Pesapal IPN URLs
- `GET /api/pesapal/ipn-events` — View recent IPN webhook events

### Payments (Pesapal API 3.0)
- `GET /api/pesapal/config` — Public readiness status (never exposes secrets)
- `POST /api/pesapal/checkout` — Create hosted checkout order
- `GET /api/pesapal/status` — Server-side payment status verification
- `GET /api/pesapal/ipn` & `POST /api/pesapal/ipn` — IPN webhook receiver

## First-Time Database Setup

1. Ensure Firebase rules (`firestore.rules`) are deployed to the project configured in `firebase-applet-config.json`.
2. Open `/admin` and sign in with the authorized administrator Google account.
3. Click **Initialize & Seed Database** on **Admin → Dashboard** to create:
   - 6 starter HaibaHair products in `/products`
   - 6 opening stock audit entries in `/inventoryLogs`
   - Storefront defaults (Mombasa/Kenya delivery zones, WhatsApp number, announcement text) in `/settings/storefront`

## Security Notes

- Firestore uses default-deny rules (`firestore.rules`), enforces `email_verified == true` for admins, isolates order PII to admins or the owning signed-in user, and keeps `/inventoryLogs` append-only.
- Private API credentials (Pesapal consumer key/secret, IPN ID) remain strictly server-side in environment variables.
- When activating Pesapal for live payments, always verify the final paid amount returned by Pesapal against server catalog prices before marking orders `COMPLETED` or dispatching.
