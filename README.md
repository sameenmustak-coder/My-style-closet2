# My Style Closet

> **Your Style, Your Choice, Your Marketplace.**  
> A multi-vendor women's clothing marketplace connecting customers with local shops, boutiques, and independent tailors.

---

## Overview

**My Style Closet** is a full-stack commerce and custom-stitching platform built for customers, boutique sellers, independent tailors, and platform administrators. It combines ready-to-wear shopping with made-to-measure tailoring workflows, multi-vendor order management, email-primary role-based authentication, and server-side security controls.

---

## Key Features

### Customer Experience
- **Storefront & Discovery:** Home showcase, category browsing, search/filtering, product detail pages, reviews, wishlist, and persistent shopping bag.
- **Custom Stitching Studio:** Save measurement profiles (`inch`/`cm`), browse approved tailors, upload design references, submit stitching requests, review quotations, and track progress (`QUOTE_REQUESTED` → `READY`).
- **Checkout & Orders:** Pricing/GST/delivery calculation, coupon evaluation, multi-vendor order splitting, payment initiation/settlement (UPI, card, net banking, COD), cancellations, returns, and rework requests.
- **Account & Auth:** Email-primary Login, Sign up, Email OTP login, and Forgot/Reset password recovery.

### Seller & Tailor Dashboards
- **Seller Workspace:** Boutique onboarding, shop management, product catalog CRUD, multi-image uploads (`JPG`, `JPEG`, `PNG`, `WEBP`, up to 8 images / 5 MB each, previews, primary selection, replace/reorder/delete), variants, inventory updates, coupons, promotion banners, packing slips, shipments, and payout statements.
- **Tailor Dashboard:** Profile and service management, turnaround times, assigned stitching requests, quotation drafting, and progress tracking.

### Admin Panel
- Seller & tailor approvals/suspensions, category and commission settings, platform-owned products, offers, disputes resolution, review moderation, analytics overview, and audit visibility.

### Platform & AI Integration
- **Shopping Recommendations & Assistant:** Hybrid recommendation scoring and in-page shopping assistant widget (`src/modules/ai/`).
- **WebMCP Agent Support:** Optional browser agent tools (`src/modules/ai/webmcp/`) with strict origin validation, capability gating, and human-in-the-loop exclusions for checkout, payments, addresses, and credentials.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide icons
- **Backend:** Node.js 22 (native strip-only TypeScript execution for `node server.ts`), Express 4
- **Database:** PostgreSQL (`pg`) or embedded PostgreSQL via **PGlite** (`@electric-sql/pglite`)
- **Testing & Quality:** Vitest, Supertest, ESLint, Prettier, TypeScript (`tsc --noEmit`)
- **Deployment:** Docker (`node:22-alpine`), Cloud Run ready on port `3000`, GitHub Actions CI (`.github/workflows/`)

---

## Project Structure

```text
.
├── server.ts                  # Express + Vite (dev) / static dist (prod) entrypoint
├── Dockerfile                 # Multi-stage Node.js 22 production image
├── docker-compose.yml         # Local container/database orchestration
├── vite.config.ts             # Vite config, build settings, and fs.deny rules
├── vitest.config.ts           # Vitest configuration
├── .env.example               # Environment variable template (no secrets)
├── src/
│   ├── app.ts                 # Express composition, API routers, security & discovery routes
│   ├── shared/                # Config, DB clients, repositories, headers, rate limiting, UI system
│   └── modules/               # Modular feature architecture:
│       ├── account/           # Auth UI, profile, addresses, API client, session store
│       ├── admin/             # Admin panel routes, services, schemas, UI
│       ├── ai/                # Recommendations, chatbot widget, WebMCP tools
│       ├── auth/              # Email-primary auth, OTP, password recovery, role guards
│       ├── cart/              # Shopping bag management
│       ├── catalogue/         # Products, variants, categories, image uploads
│       ├── customer/          # Customer profile & addresses
│       ├── dashboard/         # Seller & tailor dashboards
│       ├── health/            # /health, /health/ready, /health/metrics
│       ├── measurements/      # Saved measurement profiles & unit conversion
│       ├── mobile/            # Shared mobile API client helpers
│       ├── notifications/     # Notification providers & history
│       ├── offers/            # Coupons & promotional rules
│       ├── orders/            # Checkout, lifecycle, cancel/return/rework
│       ├── own-products/      # Platform-owned catalog module
│       ├── payments/          # Payment initiation, callbacks, sandbox flow
│       ├── pricing/           # GST, delivery fee, COD rules
│       ├── reviews/           # Verified buyer reviews & moderation
│       ├── sellers/           # Seller onboarding, shops, public directory
│       ├── shipping/          # Courier shipments & tracking
│       ├── stitching/         # Custom stitching requests & quotations
│       ├── storefront/        # Storefront pages, navigation, seed data
│       ├── tailors/           # Tailor profiles & services
│       └── wishlist/          # Saved wishlist items
├── docs/                      # Architecture, security, performance, and skill reports
├── mobile/                    # Mobile companion notes/client files
├── web/                       # Web workspace notes/assets
├── deploy/                    # Deployment configs
└── scripts/                   # Release gate & DB backup scripts
```

---

## Getting Started

### Prerequisites
- **Node.js `>= 22`** (with native TypeScript strip-only support for `npm start`)
- **npm `>= 10`** (or Bun)

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env` and fill in values as needed:
```bash
cp .env.example .env
```

| Variable | Description | Default / Notes |
| --- | --- | --- |
| `GEMINI_API_KEY` | API key for server-side Gemini AI features | Set via server env/secrets |
| `APP_URL` | Public origin URL of the hosted app | Used for canonical URLs & sitemap |
| `STORAGE_MODE` | `postgresql` or `in-memory` | Local `server.ts` defaults to persistent embedded PGlite (`.data/pglite`) when unset |
| `DATABASE_URL` | PostgreSQL connection URI | Leave empty to use embedded PGlite |
| `PGLITE_DATA_DIR` | Filesystem directory for embedded PGlite | Optional |
| `PAYMENT_WEBHOOK_SECRET` | HMAC secret for payment callbacks | Ephemeral per-process fallback in dev |
| `COURIER_WEBHOOK_SECRET` | HMAC secret for courier webhooks | Ephemeral per-process fallback in dev |
| `PORT` | HTTP server port | `3000` |

> Never commit `.env` files or API keys to GitHub.

### 3. Run in development
```bash
npm run dev
```
The app starts on `http://localhost:3000` with Express APIs mounted under `/api/v1` and Vite serving the React SPA.

### 4. Build and run in production
```bash
npm run build
NODE_ENV=production npm start
```

---

## Authentication & Demo Testing

- Public sign-up supports **Customer**, **Seller**, and **Tailor** accounts using **email + password** (with email OTP login and password reset flows). Public admin sign-up is disabled.
- In **development mode only** (`NODE_ENV !== 'production'`), the Login page displays one-click demo buttons (`demo.customer@mystylecloset.in`, `demo.seller@mystylecloset.in`, and `demo.admin@mystylecloset.in`) backed by `POST /api/v1/auth/demo-login` with randomly generated server-side hashed passwords.
- In **production builds** (`NODE_ENV === 'production'`), the demo buttons are hidden and `POST /api/v1/auth/demo-login` returns `404`.

---

## Available Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start dev server (`tsx server.ts`) on port `3000` |
| `npm run build` | Build frontend assets with Vite into `dist/` |
| `npm start` | Start production server (`node server.ts`) |
| `npm run lint` | Run `tsc --noEmit && eslint .` |
| `npm test` | Run Vitest unit & integration test suite |
| `npm run test:coverage` | Run Vitest with coverage report |
| `npm run test:all` | Run lint, format check, and coverage suite |
| `npm run format` | Format source files with Prettier |
| `npm run format:check` | Check Prettier formatting |
| `npm run pipeline:gate` | Run release gate script |
| `npm run db:backup` | Run database backup verification script |

---

## Docker

```bash
docker build -t my-style-closet .
docker run -p 3000:3000 -e NODE_ENV=production -e STORAGE_MODE=postgresql my-style-closet
```

The container listens on port `3000` and exposes readiness probes at `/health` and `/health/ready` (plus `/api/v1/health` and `/api/v1/health/ready`).

---

## Security & Discovery Endpoints

- `GET /robots.txt`, `GET /sitemap.xml`, `GET /.well-known/security.txt`, `GET /llms.txt`
- Perimeter exposure guard blocking HTTP probes to internal files and directories (`/.env*`, `/.data/*`, `/server.ts`, `/package.json`, `/docs/*`, `*.map`, etc.) with uniform `404`, `Cache-Control: no-store`, and `X-Robots-Tag: noindex, nofollow`.
- Rate limiting, strict input validation, salted `scrypt` password hashing, and server-side RBAC on protected endpoints.

---

## Documentation

Additional engineering, security, performance, and audit reports live in [`/docs`](./docs):
- [`docs/ALL_SKILLS_IMPLEMENTATION_REPORT.md`](./docs/ALL_SKILLS_IMPLEMENTATION_REPORT.md) — Consolidated before/after/impact summary across all uploaded skills
- [`docs/SECURITY_ASVS_L2.md`](./docs/SECURITY_ASVS_L2.md) — Security hardening notes
- [`docs/ACCESSIBILITY_WCAG_22_AA.md`](./docs/ACCESSIBILITY_WCAG_22_AA.md) — Accessibility audit notes
- [`docs/PERFORMANCE_REPORT.md`](./docs/PERFORMANCE_REPORT.md) — Performance benchmark report
- [`docs/TRACEABILITY.md`](./docs/TRACEABILITY.md) — Requirements traceability matrix
