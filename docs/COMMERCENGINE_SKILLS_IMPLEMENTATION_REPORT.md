# MY STYLE CLOSET — Commerce Engine Skills (`ce-ai` / WebMCP) Implementation & Impact Report

> **Skill Source:** `public/assets/aistudio/SKILL__4__804506b5.md` (`ce-ai` v1.2.0 — Commerce Engine Agent Tools / WebMCP)  
> **Related Uploaded Skill Context:** Security hardening & systematic debugging/review principles cross-referenced against `SKILL__1__6be50d69.md` (Recon & OSINT), `SKILL__2__ca028baa.md` (`debug-api`), and `SKILL__3__0f4806fa.md` (`review-core`).  
> **Target Application:** MY STYLE CLOSET (React SPA + Vite + Express + PostgreSQL/Drizzle multi-vendor women's fashion & custom tailoring marketplace)

---

## 1. Executive Summary

The uploaded Commerce Engine skill (`ce-ai`) defines how storefronts expose structured commerce capabilities to browser AI agents via **WebMCP** (`document.modelContext` with fallback to `navigator.modelContext`), while keeping payment settlement, address submission, password/OTP entry, and final order confirmation strictly human-controlled.

Following the skill specification, MY STYLE CLOSET now implements a modular WebMCP integration layer (`src/modules/ai/webmcp/`), shared origin-validated bidirectional routing (`defineCommerceSeoConfig`), storefront mount lifecycle management with React Strict Mode serialization and `AbortController` cancellation (`StorefrontApp.tsx`), development diagnostics, crawler/agent discovery endpoints (`/llms.txt`, `/robots.txt`, `/.well-known/security.txt`), and dedicated automated tests (`src/modules/ai/tests/webmcp.test.ts`).

---

## 2. What Was Earlier (Baseline State Before Skill Implementation)

Before implementing `ce-ai` and its accompanying hardening updates:

| Area | Earlier Implementation |
| --- | --- |
| **AI Module (`src/modules/ai/`)** | Contained only three internal modules: hybrid recommendation scoring (`recommendationService.ts`), conversational shopping assistant logic (`chatbotService.ts`, `aiService.ts`), and an in-page floating/full-screen widget (`AiChatbotWidget.tsx`). There was **no** `webmcp/` module and no integration with `document.modelContext` or `navigator.modelContext`. |
| **Browser AI Agent Interoperability** | External browser agents had to scrape or guess DOM selectors in `StorefrontApp.tsx`. There were no typed tool schemas, no `readOnlyHint` annotations, and no standardized cart mutation bounds or capability gating. |
| **URL & Origin Governance** | Navigation used direct hash calls (`window.location.hash = ...` and `navigateTo(...)`). There was no single shared `defineCommerceSeoConfig` validator rejecting malformed origins (non-`http:`/`https:`, embedded credentials, query strings, sub-paths) or enforcing an explicit external origin allowlist. |
| **Bidirectional Route Resolution** | Product links (`#products/:id`) were constructed inline across UI handlers without an inbound `resolveProductRoute()` resolver to map URLs/hashes back to catalog product IDs cleanly before querying `/api/v1/products/:id`. |
| **Crawler & Agent Metadata (`src/app.ts`)** | Backend served REST API endpoints (`/api/v1/*`) and `/health`, without machine-readable agent/crawler policy manifests (`/llms.txt`), crawler directives (`/robots.txt`), or security contact metadata (`/.well-known/security.txt`). |
| **Security & Validation Baselines** | Rate limiting (`src/shared/rateLimit.ts`), security headers (`src/shared/securityHeaders.ts`), URL/input validation (`src/shared/validation.ts`), auth crypto/services, and seller/review/dashboard error-path guards existed in earlier stages without the stricter prototype-pollution keys check, header hardening (`X-Permitted-Cross-Domain-Policies`, `Origin-Agent-Cluster`, `Cache-Control: no-store` on sensitive API paths), or WebMCP tool boundary tests. |

---

## 3. What Was Implemented After Skills

### 3.1 Modular WebMCP Architecture (`src/modules/ai/webmcp/`)

1. **`src/modules/ai/webmcp/commerceSeoRoutes.ts` (`defineCommerceSeoConfig`)**
   - **Strict `siteUrl` Origin Validation (`normalizeSiteOrigin`):** Validates protocol (`http:` / `https:` only), rejects embedded credentials (`user:pass@`), rejects query parameters and fragments, and rejects sub-paths (throwing `RangeError` at configuration time so bad origins never propagate into tool URLs).
   - **Allowlisted External Origins:** Enforces an explicit `allowedExternalOrigins` set; external navigation permission is never inferred from `siteUrl`.
   - **Shared Route Declarations:** Exposes canonical route helpers (`home`, `catalog`, `categories`, `tailors`, `studio`, `cart`, `orders`, `login`, `product`) shared between UI adapters and crawler manifests.
   - **Bidirectional Inbound Resolution (`resolveProductRoute`):** Safely resolves `#products/:id`, `/products/:id`, and full URLs matching `siteOrigin` or `allowedExternalOrigins`, while returning `null` for unmapped or untrusted URLs (failing cleanly with `route_not_found` instead of hitting catalog APIs or leaking redirects).
   - **Navigation Guard (`isAllowedNavigationTarget`):** Blocks protocol-relative (`//`), `javascript:`, whitespace-injected, and unapproved external origins.

2. **`src/modules/ai/webmcp/registerWebMcp.ts` (`registerCommerceWebMcp`)**
   - **Feature Detection:** Prefers `document.modelContext` and falls back to `navigator.modelContext`. When neither exists, returns `null` cleanly (never throws) and emits an `unsupported` diagnostic event.
   - **Capability Gating (Max 15 Tools):** Registers only tools whose capabilities and adapters are configured:
     - *Catalog (4):* `search_products`, `get_product`, `browse_store`, `get_variant`
     - *Cart & Session (5):* `get_cart`, `add_to_cart`, `set_cart_item_quantity`, `remove_from_cart`, `get_session_state`
     - *Hosted Cart / Checkout / Auth Screens (3):* `open_cart`, `open_checkout`, `open_login`
     - *Navigation & Orders (2):* `open_product`, `manage_orders`
     - *Policies & FAQs (1):* `search_shop_policies_and_faqs` (covers custom stitching 50% advance/balance rules, COD limits, returns/rework, verified buyer reviews, and multi-vendor split shipments)
   - **Enforced Safety Boundaries (Human-in-the-Loop):**
     - Prohibited actions (`place_order`, `submit_checkout`, `initiate_payment`, `complete_payment`, `set_shipping_address`, `login_with_password`, `verify_otp`) are **never** registered.
     - `open_checkout` returns `{ opened, requiresHumanConfirmation: true }`.
     - `open_login` returns `{ opened, requiresHumanCredentials: true }` and explicitly states in its tool description never to ask the shopper for a password, PIN, or one-time verification code (OTP).
   - **Cart Semantics & Bounds:**
     - `add_to_cart` enforces **additive** quantities bounded between `1` and `10` (`RangeError` otherwise).
     - `set_cart_item_quantity` enforces **absolute** quantities between `0` and `20`, where `0` removes the item.
   - **Strict Mode Serialization & Dual Cancellation Signals:**
     - Serializes concurrent `registerCommerceWebMcp` passes via a promise queue (`registrationQueue`) so overlapping React Strict Mode dev mounts cannot collide with `InvalidStateError: Duplicate tool name`.
     - Supports both pre-completion cancellation (`config.signal` / `AbortController`, throwing `CommerceWebMcpAbortError`) and post-registration teardown (`registration.abort()`), performing full rollback (`unregister` / `unregisterTool`) if aborted mid-pass or if any tool registration throws.
   - **Diagnostics:** Supports `diagnostics` (and `onDiagnostic` alias), emitting structured events:
     - `unsupported` (with message)
     - `registered` (per tool, with `event.tool`)
     - `registered:N` (summary pass count)
     - `rollback` (on partial registration failure, with message)
     - `aborted` (on cancellation/teardown, with message)

3. **`src/modules/ai/webmcp/index.ts`**
   - Clean public barrel exporting `defineCommerceSeoConfig`, `registerCommerceWebMcp`, `CommerceWebMcpAbortError`, and TypeScript contracts.

### 3.2 Storefront Wiring (`src/modules/storefront/components/StorefrontApp.tsx`)

- Mounts WebMCP inside a dedicated lifecycle `useEffect` with `AbortController` cleanup (`controller.abort()` and `registration?.abort()`).
- Instantiates a single shared `seoConfig = defineCommerceSeoConfig({ siteUrl: siteOrigin })` so `searchProducts` URLs (`seoConfig.routes.product({ id: item.id })`) and navigation resolvers remain consistent.
- Uses `webMcpStateRef` so registered tools always read live session, cart, tailor directory, and navigation handlers without forcing unnecessary tool unregistration/re-registration churn on every state change.
- Wires `diagnostics` in development mode (`import.meta.env.DEV`) to log `[commerce-ai]` events cleanly in the browser console.

### 3.3 Express Agent & Crawler Discovery + Security Alignment

- **`src/app.ts`:** Added public plain-text endpoints:
  - `GET /robots.txt` — allows storefront crawling while disallowing `/api/` and `/#admin`.
  - `GET /.well-known/security.txt` — provides security contact and canonical reference.
  - `GET /llms.txt` — exposes storefront discovery routes (`/#products`, `/#categories`, `/#tailors`, `/#studio`) and explicit agent safety boundaries aligned with `ce-ai`.
- **Hardening & Test Alignment (`src/shared/` & `src/modules/`):**
  - Updated security headers (`src/shared/securityHeaders.ts`) with `X-Permitted-Cross-Domain-Policies: none`, `Origin-Agent-Cluster: ?1`, `X-XSS-Protection: 0`, API `Content-Security-Policy`, and `Cache-Control: no-store` on `/api/v1/auth`, `/api/v1/payments`, and `/api/v1/customer`.
  - Strengthened rate limiter LRU/bucket eviction (`src/shared/rateLimit.ts`) and prototype-pollution guardrails (`FORBIDDEN_KEYS` in `src/shared/validation.ts`).
  - Added `src/modules/ai/tests/webmcp.test.ts` (`UNIT-WEBMCP-01` through `UNIT-WEBMCP-04`) verifying origin validation, bidirectional route resolution, 15-tool registration + safety exclusions, per-tool diagnostic emission, cart bounds, `AbortController` cancellation, Strict Mode remount serialization, rollback on partial error, and graceful `null` fallback when `modelContext` is unavailable.
  - Fixed proxy header handling in `API-INFRA-04b` (`src/shared/tests/infrastructure.test.ts`) by enabling `trust proxy` on the isolated test Express app.

---

## 4. How It Is Impacting the Application

| Dimension | Impact on MY STYLE CLOSET |
| --- | --- |
| **Customer & Agent Experience** | Browser AI agents can search dresses, inspect size/colour variants, check custom stitching eligibility and store policies, update bags within bounded limits, and open product/cart/checkout views reliably via structured SDK contracts instead of brittle DOM scraping—all while keeping existing customer UX, floating chatbot (`AiChatbotWidget`), and tailoring flows unchanged. |
| **Security & Trust Boundaries** | Strict architectural enforcement ensures agents **cannot** submit addresses, enter passwords/OTPs, trigger payments, or finalize orders. `siteUrl` origin checks, `allowedExternalOrigins`, `no-store` headers on auth/payment/customer routes, and prototype-pollution guards reduce SSRF, open-redirect, and credential-leakage risks. |
| **SEO & Crawler Consistency** | Sharing `defineCommerceSeoConfig` routes between WebMCP tools and `/llms.txt` + `/robots.txt` eliminates URL drift between crawlers, AI assistants, and human shoppers. |
| **Runtime Stability (React Strict Mode)** | Serialized registration (`registrationQueue`), `AbortController` mid-flight cancellation, and automatic rollback prevent `Duplicate tool name` crashes during React Strict Mode double-mounts or route transitions, and gracefully no-op (`return null`) in browsers without WebMCP flags enabled. |
| **Developer Observability & Maintainability** | Development diagnostics (`[commerce-ai] registered`, `registered:15`, `unsupported`, `rollback`, `aborted`) make tool lifecycle immediately visible in DevTools. Decoupling WebMCP adapters under `src/modules/ai/webmcp/` preserves strict separation from backend services and PostgreSQL/Drizzle repositories. |
| **Verification & Test Footprint** | All WebMCP behaviors, security headers, rate limiting, and existing marketplace modules remain covered by automated Vitest unit/integration tests, TypeScript checks, ESLint, and Prettier verification. |
