# Performance Report — Stage 37

**References:** `02_Technical_Specification.md` §4 (`TECH 4`), `01_PRD.md` §7 (`PRD 7`).  
**Date:** 2026-12-24  
**Scope:** API latency budgets, caching headers, pagination enforcement, image optimisation, production bundle sizes, and concurrent load tests on browse, search, and checkout.

---

## 1. Performance Budgets

| Area | Target Budget | Source | Status |
| --- | --- | --- | --- |
| Home browse API (`GET /api/v1/home`, 30 concurrent) | p95 < 200 ms, 0% errors | `TECH 4` | **PASS** (149.82 ms p95) |
| Product search API (`GET /api/v1/products/search`, 30 concurrent) | p95 < 200 ms, 0% errors | `TECH 4` | **PASS** (89.07 ms p95) |
| Checkout flow (`POST /cart/items` + `POST /orders`, 15 sequential) | p95 < 300 ms, 0% errors | `TECH 4` | **PASS** (19.67 ms p95) |
| Page load on 4G mobile | < 3.0 s | `PRD 7`, `TECH 4` | **Gzipped JS+CSS 193.64 kB** (see §4 & §6) |
| Catalogue pagination | Default 20 items/page, hard cap 100 | `TECH 4` | **PASS** (`DEFAULT_PAGE_SIZE=20`, `MAX_PAGE_SIZE=100`) |
| Mobile photo upload resize | Max width 1080 px, quality 0.82 | `TECH 4` | **PASS** (`getResizedImageDimensions`) |
| Public media / API caching | CDN-cacheable public responses, `no-store` private | `TECH 4` | **PASS** (see §2) |

---

## 2. Caching Headers

| Endpoint | `Cache-Control` Header | Rationale |
| --- | --- | --- |
| `GET /api/v1/home` | `public, max-age=60, stale-while-revalidate=120` | Storefront shelf tolerates short staleness |
| `GET /api/v1/categories`, `/flat`, `/:id` | `public, max-age=300, stale-while-revalidate=600` | Taxonomy changes infrequently |
| `GET /api/v1/products/search`, `/`, `/:id` | `public, max-age=30, stale-while-revalidate=60` | Keeps stock/price reasonably fresh under bursts |
| `GET /api/v1/media/:filename` | `public, max-age=31536000, immutable` | Content-addressed uploaded images |
| All authenticated routes (`requireAuth`) | `no-store` | Prevents caching of private user, cart, order, and account data |

Verified by `PERF-CACHE-01` in `src/shared/tests/performance.test.ts`.

---

## 3. Image Optimisation & Pagination

- **Lazy & async decoding:** Added `decoding="async"` alongside existing `loading="lazy"` on product and storefront imagery in:
  - `src/shared/ui/components/ProductCard.tsx`
  - `src/modules/storefront/components/CategoryTiles.tsx`
  - `src/modules/storefront/components/OfferBanners.tsx`
  - `src/modules/wishlist/components/WishlistPage.tsx`
- **Mobile upload sizing (`mobile/src/api/client.ts`):**
  - `RECOMMENDED_IMAGE_MAX_WIDTH_PX = 1080`
  - `RECOMMENDED_IMAGE_QUALITY = 0.82`
  - `getResizedImageDimensions(width, height, maxWidth)` preserves aspect ratio and avoids upscaling smaller images.
  - Verified by `PERF-IMG-01` (`4000×3000 → 1080×810`, `2160×2880 → 1080×1440`, `800×600 → 800×600`).
- **Pagination (`src/modules/catalogue/schema/search.schema.ts`):**
  - Enforces `DEFAULT_PAGE_SIZE = 20` and rejects `limit > 100` (`MAX_PAGE_SIZE`) with HTTP `400`.
  - Verified by `PERF-PAG-01` across 45 seeded products (page 1 = 20 items, page 3 = 5 items, `limit=500` → `400`).

---

## 4. Production Bundle Sizes (`npm run build`)

| Asset | Raw Size | Gzip Size |
| --- | --- | --- |
| `dist/index.html` | 1.40 kB | 0.60 kB |
| `dist/assets/index-DUl28Who.css` | 40.20 kB | 8.18 kB |
| `dist/assets/index-BPleKTYS.js` | 692.76 kB | 184.86 kB |
| **Total CSS + JS** | **732.96 kB** | **193.04 kB** |

**Deviation / Recommendation:** Vite warns that the single JavaScript bundle exceeds 500 kB uncompressed (`692.76 kB` raw / `184.86 kB` gzip). Because the gzipped payload is `193.64 kB` total (including HTML), transfer time over 4G remains well under the 3-second budget. Route-level lazy code-splitting (`React.lazy` + `Suspense`) is deferred as a post-launch optimization because the current UI test suite renders page components synchronously via `renderToStaticMarkup`.

---

## 5. Optimisations Applied & Load-Test Results (`PERF-LOAD-01`)

### Bottlenecks Identified & Fixed
During load-test profiling against 45 seeded active products (30 concurrent browse/search requests bound to a single ephemeral `127.0.0.1` HTTP server), two N+1 query loops and unnecessary cloning were identified and eliminated:

1. **`HomeService.getHomeData()` (`src/modules/storefront/service/home.service.ts`):** Replaced 135 per-product repository queries (`product_images`, `product_variants`, `reviews`) per request with 3 batched `findAll()` lookups indexed by `product_id`.
2. **`SearchService.searchProducts()` (`src/modules/catalogue/service/search.service.ts`):** Replaced per-product variant/image repository queries inside the filter loop with batched `findAll()` lookups and only hydrated sorted images for the returned page slice (20 items).
3. **`InMemoryEntityRepository.findWhere()` (`src/shared/repository/inMemory.ts`):** Evaluated the filter predicate before cloning matched records, avoiding `structuredClone` overhead on non-matching rows.

### Measured Latency (Before vs. After)

| Flow | Concurrency | Error Rate | Before p50 / p95 / p99 | After p50 / p95 / p99 | Budget (p95) | Speedup (p95) |
| --- | --- | --- | --- | --- | --- | --- |
| Browse (`GET /api/v1/home`) | 30 concurrent | 0% | 199.93 / 327.58 / 338.23 ms | **95.46 / 149.82 / 152.59 ms** | < 200 ms | **2.19×** |
| Search (`GET /api/v1/products/search?q=Saree&page=1&limit=20`) | 30 concurrent | 0% | 259.48 / 272.03 / 272.42 ms | **77.63 / 89.07 / 89.42 ms** | < 200 ms | **3.05×** |
| Checkout (`POST /cart/items` + `POST /orders`) | 15 sequential | 0% | 5.46 / 19.67 / 19.67 ms | **5.61 / 19.67 / 19.67 ms** | < 300 ms | **Within budget** |

---

## 6. Known Deviations & Follow-Up Decisions

1. **In-memory repository baseline:** Load tests executed against the in-memory repository backend. Re-run `PERF-LOAD-01` (or a dedicated k6/autocannon suite) against PostgreSQL with indexes once the live database adapter is wired in a later stage.
2. **Uncompressed JS chunk size (`692.76 kB`):** Gzipped total is `193.64 kB`; approve whether to keep a single bundle or adopt route-level code-splitting in a later release (with async test harness updates).
3. **Real-device 4G / Lighthouse verification:** Synthetic bundle and API timings pass budgets; run a real-device Lighthouse mobile audit against the deployed CDN origin before public launch.
