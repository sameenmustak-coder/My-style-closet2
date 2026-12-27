# MY STYLE CLOSET — Consolidated Skills Implementation & Impact Report

> **Application:** MY STYLE CLOSET (`my-style-closet-api` + React SPA storefront)  
> **Scope:** Master consolidation of all **4 distinct uploaded skills** (5 uploaded files in `/public/assets/aistudio/`, with `SKILL_6be50d69.md` and `SKILL__1__6be50d69.md` being identical uploads of the same skill).  
> **Companion Reports:** Every metric, finding, line reference, and verification result in this document is consolidated directly from the four detailed individual reports in `/docs/`.

---

## 1. Uploaded Skills Inventory & Status

| # | Uploaded File(s) in `/public/assets/aistudio/` | Skill Name & Version | Execution Mode | Status / Gate | Detailed Individual Report |
| --- | --- | --- | --- | --- | --- |
| 1 | `SKILL_6be50d69.md` & `SKILL__1__6be50d69.md` *(duplicate upload)* | **Reconnaissance & OSINT Automation** v3.1.0 | Defensive local attack-surface assessment & perimeter hardening | **Implemented & Verified** *(local workspace scope; external Python scripts/wordlists absent)* | [`/docs/RECON_OSINT_SKILL_REPORT.md`](./RECON_OSINT_SKILL_REPORT.md) |
| 2 | `SKILL__2__ca028baa.md` | **API Expert (`debug-api`)** | Systematic debugging (`Reproduce -> Isolate -> Hypothesize -> Test -> Confirm -> Fix -> Verify`) | **Implemented & Verified** *(external reference docs absent; executed directly against live Express + PGlite/PostgreSQL)* | [`/docs/API_EXPERT_DEBUG_SKILL_REPORT.md`](./API_EXPERT_DEBUG_SKILL_REPORT.md) |
| 3 | `SKILL__3__0f4806fa.md` | **Code Review (`review-core` v3.5.2)** | Strict read-only codebase audit (zero application source edits) | **`REVIEW INCOMPLETE`** *(no `.git` diff target; companion `rules/*`, `templates/*`, and `review-*` mini-skills not installed; static read-only audit returned **0 P0 \| 2 P1 \| 7 P2**)* | [`/docs/CODE_REVIEW_SKILL_REPORT.md`](./CODE_REVIEW_SKILL_REPORT.md) |
| 4 | `SKILL__4__804506b5.md` | **Commerce Engine Agent Tools (`ce-ai` v1.2.0 / WebMCP)** | Browser AI agent integration & storefront security/discovery alignment | **Implemented & Verified** | [`/docs/COMMERCENGINE_SKILLS_IMPLEMENTATION_REPORT.md`](./COMMERCENGINE_SKILLS_IMPLEMENTATION_REPORT.md) |

---

## 2. Executive Comparison Matrix (All 4 Skills)

| Skill | What Was Earlier | What Was Implemented After Skill | Primary Impact on Application |
| --- | --- | --- | --- |
| **Reconnaissance & OSINT Automation v3.1.0** | Direct HTTP `200 OK` exposure of `/server.ts`, `/package.json`, `/tsconfig.json`, `/vitest.config.ts`, `/docker-compose.yml`, `/.gitignore`, and `/assets/aistudio/*`; `403` on `/.env.example`; HTML fallback on `/sitemap.xml`; invalid `/#admin` rule in `robots.txt`; missing RFC 9116 `Expires:` in `security.txt`; `404` on `/favicon.ico`; missing `X-Robots-Tag` / `no-store` on private API paths; unconstrained `vite.config.ts`; missing CI `permissions:`. | Pre-Vite/pre-static exposure guard in `src/app.ts` returning uniform `404 NOT_FOUND` (`no-store`, `noindex`); valid `/robots.txt`, `/sitemap.xml`, `/favicon.ico`, and RFC 9116 `security.txt`; `X-Robots-Tag` and private `Cache-Control: no-store` headers in `src/shared/securityHeaders.ts`; `build.sourcemap: false`, `server.fs.deny`, and `dist/assets/aistudio` cleanup in `vite.config.ts`; `/health/*` fallback exclusion in `server.ts`; least-privilege `permissions: { contents: read }` in `.github/workflows/ci-cd.yml`; regression tests (`SEC-SURF-01`, `SEC-RECON-01`). | Eliminates source/config/doc leakage over HTTP and from `dist/`, prevents search indexing and proxy caching of sensitive APIs, aligns crawler & security disclosure endpoints with standards, and hardens CI token scope with zero impact on storefront routes. |
| **API Expert (`debug-api`)** | Double rate-limit charging (`-2` per request) on unmatched `/api/v1/*` routes; N+1 and duplicate SQL queries across catalogue, admin, dashboard, and tailor endpoints (`products`: 43, `admin/overview`: 57, `dashboard/seller`: 29, `dashboard/tailor`: 17, `tailors`: 31–33); unbounded `pg.Pool` with no error listener or timeouts; monitoring blind spot on client-aborted requests. | Per-limiter `WeakSet<Request>` guard in `src/shared/rateLimit.ts`; batched/concurrent hydration in `product.service.ts`, `admin.service.ts`, `dashboard.service.ts`, and `tailor.service.ts`; `PoolPgClient` bounds (`max: 20`, `idleTimeoutMillis: 30_000`, `connectionTimeoutMillis: 5_000`, `statement_timeout: 15_000`) and `pool.on('error')` in `src/shared/db/pgClient.ts`; one-shot `finalize(aborted)` recording aborted disconnects as `499` in `src/shared/monitoring/metrics.ts`; regression tests (`API-INFRA-04c`, `PERF-NPLUS1-01`). | Cuts SQL query counts by **39.1%–90.3%** across 10 benchmarked endpoints ($O(N) \to O(1)$ for listings/directories), prevents premature `429` throttling, protects Node.js against idle pool crashes and hung SQL, and surfaces aborted disconnects in `/api/v1/health/metrics`. |
| **Code Review (`review-core` v3.5.2)** | Ad-hoc stage-wise reviews without standardized `P0 / P1 / P2` severity classification, strict read-only separation, or an explicit `REVIEW INCOMPLETE` gate when Git diffs or companion checklists were missing. | Executed strict read-only protocol against high-risk auth, dashboard, review, seller, catalogue image, validation, header, and WebMCP source files (zero source files edited); documented honest `REVIEW INCOMPLETE` decision gate; delivered evidence-backed **0 P0 \| 2 P1 \| 7 P2** findings with exact file/line references and recommended fixes. | Establishes disciplined review governance with zero regression risk during audit, surfaces 2 concrete P1 issues (in-memory refresh token replay map; duplicate/pre-delivery seller payout generation) and 7 targeted P2 backlog items, and identifies exact prerequisites (`.git` + companion files) for automated gating. |
| **Commerce Engine (`ce-ai` v1.2.0 / WebMCP)** | Only internal recommendation scoring, chatbot logic, and floating widget existed under `src/modules/ai/`; no `webmcp/` module or `document.modelContext`/`navigator.modelContext` support; inline hash routing without shared origin validation; no `/llms.txt`, `/robots.txt`, or `/.well-known/security.txt`. | Added modular `src/modules/ai/webmcp/` (`commerceSeoRoutes.ts`, `registerWebMcp.ts`, `index.ts`) with strict origin validation, bidirectional `resolveProductRoute`, capability-gated registration (max 15 tools), human-in-the-loop exclusions, bounded cart tools, Strict Mode serialization queue + `AbortController` rollback, and diagnostics; wired into `StorefrontApp.tsx`; added `/llms.txt`, `/robots.txt`, `/.well-known/security.txt` and header/validation hardening; added `src/modules/ai/tests/webmcp.test.ts`. | Enables structured, safe browser AI agent interactions without DOM scraping while prohibiting autonomous checkout, payment, address submission, or credential collection; prevents URL drift and Strict Mode duplicate-tool crashes; degrades cleanly (`return null`) when WebMCP is unsupported. |

---

## 3. Detailed Skill-by-Skill Breakdown

### 3.1 Reconnaissance & OSINT Automation v3.1.0
- **Source Files:** `/public/assets/aistudio/SKILL_6be50d69.md` & `/public/assets/aistudio/SKILL__1__6be50d69.md` (duplicate uploads)
- **Full Report:** [`/docs/RECON_OSINT_SKILL_REPORT.md`](./RECON_OSINT_SKILL_REPORT.md)
- **Companion Asset Note:** Referenced external scripts (`scripts/subdomain_enum.py`, `scripts/dns_recon.py`, `scripts/tech_fingerprint.py`) and wordlists (`resources/common_subdomains.txt`) were absent; execution was performed natively and defensively against the local `127.0.0.1:3000` workspace only.

**What Was Earlier**
- Vite dev middleware served root workspace and backend files with `200 OK`: `/server.ts` (`6194 B`), `/package.json` (`1719 B`), `/tsconfig.json` (`531 B`), `/vitest.config.ts` (`2019 B`), `/docker-compose.yml` (`950 B`), `/.gitignore` (`488 B`), and `/assets/aistudio/01_PRD_f9b863aa.md` (`11977 B`). `/.env.example` leaked a `403` Vite error instead of uniform `404`.
- `vite.config.ts` lacked explicit `build: { sourcemap: false }` and `server.fs.deny` guards, and `public/assets/aistudio/*` was copied into `dist/`.
- `/sitemap.xml` returned `200 text/html` (`index.html`), `/robots.txt` used invalid fragment syntax (`Disallow: /#admin`) and omitted `/health`, `/.well-known/`, and `Sitemap:`, `/.well-known/security.txt` omitted RFC 9116 `Expires:`, and `/favicon.ico` returned `404`.
- `/api/*`, `/health*`, and `/.well-known/*` lacked `X-Robots-Tag: noindex, nofollow`, and authenticated API namespaces (`/admin`, `/seller`, `/orders`, `/dashboard`, `/stitching`, `/notifications`) lacked middleware-enforced `no-store` caching headers.
- `server.ts` production SPA fallback excluded `/health` literally (not `/health/*`), and `.github/workflows/ci-cd.yml` lacked a top-level least-privilege `permissions:` block.

**What Was Implemented After Skills**
- Added pre-Vite / pre-static exposure guard in `/src/app.ts` (lines 317–353) rejecting probes for root backend/manifest/container files, dotfiles, internal workspace folders (`/assets/aistudio/*`, `/docs/*`, `/deploy/*`, `/scripts/*`, `/mobile/*`, `/web/*`), `*.map` files, and unapproved `/.well-known/*` paths with uniform `404 NOT_FOUND` (`Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`).
- Fixed `/robots.txt`, added valid XML `/sitemap.xml`, added RFC 9116 `Expires: 2027-12-31T23:59:59.000Z` to `/.well-known/security.txt`, and added a branded SVG `/favicon.ico` (`/src/app.ts`, lines 355–425).
- Hardened `/src/shared/securityHeaders.ts` (lines 20–45) with `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store, no-cache, must-revalidate, private` + `Pragma: no-cache` on privileged/private API routes.
- Locked down `/vite.config.ts` (lines 15–85) with `build: { sourcemap: false }`, `server.fs.deny`, and `closeBundle` stripping of `dist/assets/aistudio` while preserving `public/assets/aistudio/` on disk.
- Excluded `/health` and `/health/*` from the SPA fallback in `/server.ts` (lines 30–39) and added `permissions: { contents: read }` to `/.github/workflows/ci-cd.yml` (lines 3–4).
- Updated `SEC-SURF-01` and added `SEC-RECON-01` (17 recon probes) in `/src/shared/tests/security.test.ts` (lines 596–666).

**How It Impacts the Application**
- Zero source/config/doc disclosure on live HTTP probes (`404 NOT_FOUND` on `/server.ts`, `/package.json`, `/tsconfig.json`, `/vitest.config.ts`, `/docker-compose.yml`, `/.env.example`, `/assets/aistudio/*`).
- Zero `.map` files and no `dist/assets/aistudio` directory in production builds.
- Standards-compliant crawler and vulnerability-disclosure endpoints (`/robots.txt`, `/sitemap.xml`, `/.well-known/security.txt`, `/favicon.ico`) with zero browser `404` noise and no impact on `/` or `/src/main.tsx`.
- Verified in report: `57` test files / `282` tests passed, live `127.0.0.1:3000` probe verification, `compile_applet`, and `lint_applet`.

---

### 3.2 API Expert (`debug-api`)
- **Source File:** `/public/assets/aistudio/SKILL__2__ca028baa.md`
- **Full Report:** [`/docs/API_EXPERT_DEBUG_SKILL_REPORT.md`](./API_EXPERT_DEBUG_SKILL_REPORT.md)
- **Companion Asset Note:** External plugin reference docs (`references/performance-caching.md`, `observability.md`) were absent; debugging hypotheses (H1–H5) were tested directly against the live Express server and PGlite/PostgreSQL layer.

**What Was Earlier**
- `apiRateLimiter` ran twice on unmatched `/api/v1/*` routes (falling through to `/api`), decrementing `X-RateLimit-Remaining` by **2** per request and halving effective quota.
- N+1 and redundant SQL queries drove linear query amplification across catalogue, admin, dashboard, and tailor reads (`products`: 43, `seller/products`: 45, `products/:id`: 19, `admin/disputes`: 23, `admin/commission`: 15, `admin/overview`: 57, `dashboard/seller`: 29, `dashboard/tailor`: 17, `tailors`: 31, `admin/tailors`: 33).
- `PoolPgClient` (`src/shared/db/pgClient.ts`) lacked `max`, `idleTimeoutMillis`, `connectionTimeoutMillis`, `statement_timeout`, and `pool.on('error')`.
- `MonitoringCollector.middleware()` (`src/shared/monitoring/metrics.ts`) hooked only `res.on('finish')`, ignoring client-aborted requests in `/api/v1/health/metrics`.

**What Was Implemented After Skills**
- Added per-limiter `processedRequests = new WeakSet<Request>()` in `/src/shared/rateLimit.ts` (lines 24–31) so each limiter charges a request object at most once.
- Added `hydrateProductsBatch`, deduplicated reviewer lookups, and parallel `getVariantDisplayMap` in `/src/modules/catalogue/service/product.service.ts`.
- Batched/parallelized `getCommissionSettings`, `listDisputes`, and single-pass `getOverview` (loading all 17 collections once via `Promise.all`) in `/src/modules/admin/service/admin.service.ts`.
- Batched `buildSellerDashboard`, `getSellerPackingSlip`, and `getTailorDashboard` in `/src/modules/dashboard/service/dashboard.service.ts`, and `buildViewsBatch` in `/src/modules/tailors/service/tailor.service.ts`.
- Configured `PoolPgClient` (`max: 20`, `idleTimeoutMillis: 30_000`, `connectionTimeoutMillis: 5_000`, `statement_timeout: 15_000`) and `pool.on('error', () => undefined)` in `/src/shared/db/pgClient.ts` (lines 50–60).
- Added one-shot `finalize(aborted)` across `finish` and `close` in `/src/shared/monitoring/metrics.ts` (lines 41–58), recording pre-completion disconnects as synthetic status `499`.
- Added regression tests `API-INFRA-04c` (`/src/shared/tests/infrastructure.test.ts`) and `PERF-NPLUS1-01` (`/src/shared/tests/performance.test.ts`).

**How It Impacts the Application**
- **Query Count Reductions (`PGlite` benchmark):**
  - `GET /api/v1/products`: **43 -> 5** (`-88.4%`, $O(N) \to O(1)$)
  - `GET /api/v1/seller/products`: **45 -> 7** (`-84.4%`, $O(N) \to O(1)$)
  - `GET /api/v1/products/:id`: **19 -> 10** (`-47.4%`)
  - `GET /api/v1/admin/disputes`: **23 -> 14** (`-39.1%`)
  - `GET /api/v1/admin/commission`: **15 -> 5** (`-66.7%`, $O(C) \to O(1)$)
  - `GET /api/v1/admin/overview`: **57 -> 19** (`-66.7%`)
  - `GET /api/v1/dashboard/seller`: **29 -> 10** (`-65.5%`, $O(N+O) \to O(1)$)
  - `GET /api/v1/dashboard/tailor`: **17 -> 8** (`-52.9%`, $O(R) \to O(1)$)
  - `GET /api/v1/tailors`: **31 -> 3** (`-90.3%`, $O(T) \to O(1)$)
  - `GET /api/v1/admin/tailors`: **33 -> 5** (`-84.8%`, $O(T) \to O(1)$)
- Live `curl` probes verified `-1` per request rate-limit accounting on `404` sub-routes while preserving independent `/api/v1/auth` brute-force protection.
- Verified in report: `57` test files / `282` tests passed (including `PERF-LOAD-01` browse/search p95 < 200ms, checkout p95 < 300ms), Prettier check, `compile_applet`, and `lint_applet`.

---

### 3.3 Code Review (`review-core` v3.5.2)
- **Source File:** `/public/assets/aistudio/SKILL__3__0f4806fa.md`
- **Full Report:** [`/docs/CODE_REVIEW_SKILL_REPORT.md`](./CODE_REVIEW_SKILL_REPORT.md)
- **Decision Gate:** **`REVIEW INCOMPLETE`** (formally required because `/app/applet` has no `.git` repository diff target and companion `rules/*`, `templates/*`, and `review-*` mini-skills are not installed).

**What Was Earlier**
- Code checks were performed ad-hoc during feature work without a unified `P0 / P1 / P2` defect taxonomy, without strict read-only separation between defect discovery and inline editing, and without explicit `REVIEW INCOMPLETE` integrity gates.

**What Was Implemented After Skills**
- Followed `review-core` anti-fabrication and read-only rules strictly: audited high-risk source files (`app.ts`, `auth`, `dashboard`, `reviews`, `sellers`, `catalogue/image`, `securityHeaders.ts`, `rateLimit.ts`, `validation.ts`, `webmcp/`, `StorefrontApp.tsx`) without editing any application source file or simulating uninstalled mini-skills.
- Recorded **0 P0 | 2 P1 | 7 P2** verified findings:
  - **P1-1:** In-memory `activeRefreshJtiBySessionId` map (`src/modules/auth/service/auth.service.ts`) resets on server restart or across instances, weakening refresh-token replay protection.
  - **P1-2:** Seller payout generation (`dashboard.service.ts`, `dashboard.routes.ts`) allows duplicate pending payouts and unvalidated `Boolean(req.body?.include_all_eligible)` coercion (`"false"` evaluates to `true`).
  - **P2-1:** `verifyPassword` (`crypto.ts`) does not validate `keyHex` length/format before `scryptSync`.
  - **P2-2:** Timing discrepancy in `loginWithPassword` (`auth.service.ts`) skipping `scryptSync` when no user record exists *(recorded prior to the later email-primary auth migration)*.
  - **P2-3:** `ReviewService.reportAbuse` (`review.service.ts`) discards `dto.reason` and reporter `userId`.
  - **P2-4:** Seller status transition history (`seller.service.ts`) stored only in process memory (`Map`).
  - **P2-5:** Ad-hoc body parsing instead of `validateBody(...)` on seller payout/promotion routes (`dashboard.routes.ts`).
  - **P2-6:** Missing HTML document `Content-Security-Policy` header on storefront routes (`securityHeaders.ts`).
  - **P2-7:** Misleading error text in `validateAttachImageUrl` (`image.schema.ts`) and unfiltered loopback/link-local hosts in external URL checks (`validation.ts`).
- Also documented verified positive controls in `ce-ai` WebMCP, input/media magic-byte validation, security headers, and rate limiting.

**How It Impacts the Application**
- Zero regressions introduced during review (100% read-only audit).
- Produced a concrete, line-referenced remediation backlog (2 P1 + 7 P2) without overstating completeness.
- Defined the path to full automated `review-core` gating: initializing `.git` tracking and installing the missing `rules/`, `templates/`, and `review-*` companion files.

---

### 3.4 Commerce Engine Agent Tools (`ce-ai` v1.2.0 / WebMCP)
- **Source File:** `/public/assets/aistudio/SKILL__4__804506b5.md`
- **Full Report:** [`/docs/COMMERCENGINE_SKILLS_IMPLEMENTATION_REPORT.md`](./COMMERCENGINE_SKILLS_IMPLEMENTATION_REPORT.md)

**What Was Earlier**
- `src/modules/ai/` contained only internal recommendation scoring (`recommendationService.ts`), shopping assistant logic (`chatbotService.ts`, `aiService.ts`), and `AiChatbotWidget.tsx`.
- No `webmcp/` module, no `document.modelContext` / `navigator.modelContext` integration, no shared `defineCommerceSeoConfig` origin validator or inbound `resolveProductRoute()` resolver, and no `/llms.txt`, `/robots.txt`, or `/.well-known/security.txt` endpoints.

**What Was Implemented After Skills**
- Created `/src/modules/ai/webmcp/commerceSeoRoutes.ts` (`defineCommerceSeoConfig`): strict `http:`/`https:` origin validation, explicit `allowedExternalOrigins`, canonical shared route helpers, bidirectional `resolveProductRoute()`, and `isAllowedNavigationTarget` guard.
- Created `/src/modules/ai/webmcp/registerWebMcp.ts` (`registerCommerceWebMcp`):
  - Feature detection (`document.modelContext` with `navigator.modelContext` fallback; clean `null` return when unsupported).
  - Capability-gated registration (max 15 tools across Catalog, Cart & Session, Hosted Screens, Navigation & Orders, and Policies & FAQs).
  - Human-in-the-loop safety exclusions: `place_order`, `submit_checkout`, `initiate_payment`, `complete_payment`, `set_shipping_address`, `login_with_password`, and `verify_otp` are never registered; `open_checkout` returns `requiresHumanConfirmation: true` and `open_login` returns `requiresHumanCredentials: true`.
  - Bounded cart rules: `add_to_cart` additive `1..10`, `set_cart_item_quantity` absolute `0..20` (`0` removes).
  - React Strict Mode serialization queue (`registrationQueue`), `AbortController` rollback/teardown, and development diagnostics (`unsupported`, `registered`, `registered:N`, `rollback`, `aborted`).
- Created `/src/modules/ai/webmcp/index.ts` barrel export and wired lifecycle mount + live `webMcpStateRef` in `/src/modules/storefront/components/StorefrontApp.tsx`.
- Added `/llms.txt`, `/robots.txt`, and `/.well-known/security.txt` in `/src/app.ts` *(later further hardened by Recon & OSINT)*, aligned header/rate-limit/prototype-pollution protections in `src/shared/`, added `/src/modules/ai/tests/webmcp.test.ts` (`UNIT-WEBMCP-01` through `UNIT-WEBMCP-04`), and enabled `trust proxy` in `API-INFRA-04b`.

**How It Impacts the Application**
- Browser AI agents can browse, inspect variants/policies, manage bags within safe bounds, and navigate to checkout/login views via structured SDK contracts instead of brittle DOM scraping.
- Preserves strict human control over payments, addresses, passwords/OTPs, and final order placement.
- Eliminates URL drift between WebMCP tools and crawler manifests, prevents React Strict Mode duplicate-tool crashes, and gracefully no-ops in unsupported browsers.

---

## 4. Known Companion-Asset & Governance Limitations

To maintain accurate traceability across all four skill executions:
1. **Duplicate Upload:** `SKILL_6be50d69.md` and `SKILL__1__6be50d69.md` are both **Reconnaissance & OSINT Automation v3.1.0** (covered under Section 3.1).
2. **External Referenced Files Not Uploaded:** Companion scripts, wordlists, reference guides, rules, templates, and mini-skills referenced by the Recon & OSINT, `debug-api`, and `review-core` skill files were not present in `/public/assets/aistudio/`. No missing companion file or mini-skill was fabricated or simulated.
3. **Git Diff Target Missing for `review-core`:** Because `/app/applet` has no `.git` repository, `review-core` formally holds a **`REVIEW INCOMPLETE`** gate even though the static read-only audit completed and documented actionable findings.
4. **Open Review Backlog:** The `2 P1` and `7 P2` findings recorded by `review-core` were intentionally left untouched during the read-only review execution and remain documented for targeted remediation.

---

## 5. Appendix — Separate Non-Skill Changes Completed Afterwards

The following feature and design updates were completed separately *after* the four uploaded skill executions and are noted here only so this master report reflects the current application state without conflating them with skill deliverables:
- **Email-Primary Authentication:** Replaced mobile number with validated email address across Login, Sign Up, Forgot Password, role-based access (Admin, Seller, Customer), and backend/database schemas, including distinct 401 messaging and `sessionStorage` session mirroring.
- **Seller Dashboard Product Image Upload:** Added multi-image upload (`JPG`, `JPEG`, `PNG`, `WEBP`, up to 8 images / 5 MB each), image previews, primary image selection, remove/replace (`PUT /:id/images/:imageId`), upload progress indicator, and Edit Product image management.
- **Cohesive Motion System:** Added shared luxury motion tokens/animations (`src/shared/ui/motion.ts` and component transitions) with SSR and `prefers-reduced-motion` guards across storefront, account, cart, wishlist, stitching, dashboard, and admin views.
