# Reconnaissance & OSINT Automation Skill Implementation & Impact Report

**Application / Target Scope:** MY STYLE CLOSET (`http://127.0.0.1:3000`, `my-style-closet-api`) — Authorized Self-Assessment  
**Skill Executed:** `Reconnaissance & OSINT Automation` v3.1.0 (`/public/assets/aistudio/SKILL__1__6be50d69.md` & `/public/assets/aistudio/SKILL_6be50d69.md`)  
**Execution Scope:** Defensive attack-surface mapping, technology fingerprinting, HTTP header/cache analysis, source-map & config-exposure checks, static asset/CI workflow audit, and discovery endpoint hardening on the local MY STYLE CLOSET application.

> **Attachment & Asset Note:** The uploaded attachments (`/public/assets/aistudio/SKILL__1__6be50d69.md` and `/public/assets/aistudio/SKILL_6be50d69.md`) contain **Reconnaissance & OSINT Automation (v3.1.0)**. External Python scripts (`scripts/subdomain_enum.py`, `scripts/dns_recon.py`, `scripts/tech_fingerprint.py`) and wordlists (`resources/common_subdomains.txt`) referenced in the skill file were not present in `/public/assets/aistudio`. All assessment steps were executed natively and defensively against the local application workspace and live HTTP service (`127.0.0.1:3000`), with no scanning of external third-party targets.

---

## 1. What Was Earlier (Baseline Attack Surface Before Skill Execution)

During live passive/active fingerprinting and endpoint reconnaissance on the running server (`http://127.0.0.1:3000`) and built `dist/` artifacts before applying hardening changes, the application exhibited the following exposure and hygiene gaps:

1. **Unprotected Infrastructure, Manifest & Backend Source Exposure Over HTTP**
   - Because `server.ts` mounts Vite dev middleware (`vite.middlewares`) directly after Express API routers without restricting root workspace artifacts, direct HTTP requests leaked sensitive project/runtime files with **`200 OK`**:
     - `GET /server.ts` -> **`200 text/javascript` (`6194` bytes)** — exposed the Node/Express entrypoint and startup flow.
     - `GET /package.json` -> **`200 application/json` (`1719` bytes)** — exposed full dependency tree, versions, and npm scripts.
     - `GET /tsconfig.json` -> **`200 application/json` (`531` bytes)** — exposed TypeScript configuration.
     - `GET /vitest.config.ts` -> **`200 text/javascript` (`2019` bytes)** — exposed test runner setup.
     - `GET /docker-compose.yml` -> **`200 text/yaml` (`950` bytes)** — exposed container and database topology.
     - `GET /.gitignore` -> **`200 text/javascript` (`488` bytes)**.
     - `GET /.env.example` returned `403` from Vite default `.env` filtering rather than a uniform `404` non-existence response.
2. **Unconstrained Build Source-Map & Vite Filesystem Settings (`vite.config.ts`)**
   - `vite.config.ts` did not explicitly enforce `build: { sourcemap: false }` or `server.fs.deny` guards for dotfiles, infrastructure manifests, docs, scripts, or deployment files.
3. **Crawler, Sitemap & `/.well-known/security.txt` Gaps (`src/app.ts`)**
   - `GET /sitemap.xml` fell through to the SPA fallback and returned **`200 text/html`** (`index.html`) instead of a valid XML sitemap.
   - `GET /robots.txt` contained `Disallow: /#admin` (invalid syntax because HTTP clients and crawlers drop `#` URL fragments), lacked `Disallow: /health` and `Disallow: /.well-known/`, and did not advertise `Sitemap: /sitemap.xml`.
   - `GET /.well-known/security.txt` omitted the RFC 9116-mandatory `Expires:` directive.
   - `GET /favicon.ico` returned **`404 Not Found`**, generating noisy 404 responses on browser and passive favicon probes.
4. **Incomplete Crawler & Private Cache Headers (`src/shared/securityHeaders.ts`)**
   - `/api/*`, `/health*`, and `/.well-known/*` responses lacked `X-Robots-Tag: noindex, nofollow`.
   - Sensitive authenticated API namespaces (`/api/v1/admin`, `/api/v1/seller`, `/api/v1/orders`, `/api/v1/dashboard`, `/api/v1/stitching`, `/api/v1/notifications`) did not receive middleware-enforced `Cache-Control: no-store, no-cache, must-revalidate, private` and `Pragma: no-cache` headers at the security-headers layer.
5. **Public Exposure & Build Bundling of Uploaded Workspace Docs (`/assets/aistudio/*`)**
   - Because Vite serves `public/` verbatim and copies `public/` into `dist/` during production builds, internal PRD, DB design, stage specification, and skill markdown files stored in `public/assets/aistudio/` were served over HTTP (`GET /assets/aistudio/01_PRD_f9b863aa.md` -> **`200 text/markdown`**, `11977` bytes) and copied into `dist/assets/aistudio/*`, despite zero references from frontend or backend application code.
6. **Production SPA Fallback & CI Token Scope Gaps (`server.ts`, `.github/workflows/ci-cd.yml`)**
   - `server.ts` production fallback excluded `/health` literally (`req.path === '/health'`), omitting `/health/*` sub-routes (such as `/health/ready` and `/health/metrics`).
   - `.github/workflows/ci-cd.yml` lacked a top-level least-privilege `permissions:` block, relying on default repository `GITHUB_TOKEN` permissions.

---

## 2. Reconnaissance Report — MY STYLE CLOSET (`127.0.0.1:3000`)

### Executive Summary
Fingerprinting and endpoint mapping of the local MY STYLE CLOSET Express + Vite + PostgreSQL stack confirmed zero leaked credentials or private keys in source/env templates, zero permissive wildcard CORS headers (`Access-Control-Allow-Origin: *`), and strong baseline API security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `X-Permitted-Cross-Domain-Policies`, `Origin-Agent-Cluster`, strict API CSP, and stripped `X-Powered-By`). Key surface weaknesses were exposed dev/infrastructure files (`/server.ts`, `/package.json`, `/docker-compose.yml`, `/tsconfig.json`, `/vitest.config.ts`), missing `X-Robots-Tag` / `no-store` coverage on private API namespaces, missing RFC 9116 `Expires:` in `security.txt`, invalid `/#admin` rule in `robots.txt`, and `text/html` fallback on `/sitemap.xml`.

### Discovered Technology Stack & Confirmed Assets
- **HTTP / App Runtime:** Express (Node.js ESM via `tsx` / `server.ts`), `X-Powered-By` stripped
- **Frontend Stack:** React + TypeScript + Tailwind CSS v4 (Vite dev middleware in dev; bundled `dist/assets/index-*.js` + `index-*.css`, no `.map` files emitted)
- **Database Layer:** PostgreSQL / embedded PGlite (`STORAGE_MODE=postgresql` / `in-memory`)
- **Confirmed Endpoints Mapped:**
  - Storefront & Metadata: `/`, `/robots.txt`, `/sitemap.xml`, `/.well-known/security.txt`, `/llms.txt`, `/favicon.ico`
  - Public APIs (`/api/v1/*`): `/health`, `/health/ready`, `/health/metrics`, `/products`, `/products/search`, `/categories`, `/catalogue/*`, `/home`, `/tailors`, `/measurements/guide`, `/offers`, `/media/*`
  - Authenticated / Privileged APIs (`/api/v1/*`): `/auth/*`, `/customer/*`, `/cart/*`, `/wishlist/*`, `/orders/*`, `/payments/*`, `/shipping/*`, `/stitching/*`, `/dashboard/*`, `/seller/*`, `/notifications/*`, `/admin/*`
- **External DNS / Subdomain Takeover / Cloud Buckets:** Not applicable to local `127.0.0.1:3000` workspace self-assessment (no external domains or public DNS zones scanned).
- **Secrets & Repository Leak Scan:** Confirmed zero hardcoded cloud/API secret patterns (`AIza...`, `sk-...`, `ghp_...`, `AKIA...`, private keys) across `src/`, `server.ts`, and `.env.example`.

---

## 3. What Was Implemented After Skills

### A. Perimeter & Build Hardening Changes

1. **Pre-Vite / Pre-Static Exposure Guard (`/src/app.ts`, lines 317–353)**
   - Added a normalized-path perimeter middleware inside `createApp()` (executing before Vite middlewares and production static asset handlers) that rejects reconnaissance probes for:
     - Root backend/manifest/container files: `/server.ts`, `/server.js`, `/package.json`, `/package-lock.json`, `/bun.lock`, `/tsconfig.json`, `/vitest.config.ts`, `/vite.config.ts`, `/eslint.config.mjs`, `/docker-compose.yml`, `/Dockerfile`, `/metadata.json`
     - Internal dotfiles & workspace folders: `/.env*`, `/.git*`, `/.github*`, `/.gitignore`, `/.prettier*`, `/.DS_Store`, `/.vitest`, `/.aistudio`, `/assets/aistudio/*`, `/docs/*`, `/deploy/*`, `/scripts/*`, `/mobile/*`, `/web/*`
     - Source maps (`*.map` outside `/api/*`) and unapproved `/.well-known/*` paths (allowing only `/.well-known/security.txt`)
   - Returns uniform **`404 NOT_FOUND`** (`Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`) without breaking Vite browser module paths (`/src/main.tsx`, `/node_modules/.vite/...`).

2. **Discovery & Compliance Endpoints (`/src/app.ts`, lines 355–425)**
   - **`/robots.txt`**: Replaced broken fragment rule `/#admin` with `Disallow: /api/`, `Disallow: /health`, `Disallow: /.well-known/`, and `Sitemap: /sitemap.xml`.
   - **`/sitemap.xml`**: Added dedicated `application/xml; charset=utf-8` sitemap endpoint built safely from validated `APP_URL` / request host, preventing SPA HTML fallback.
   - **`/.well-known/security.txt`**: Added RFC 9116-required `Expires: 2027-12-31T23:59:59.000Z` directive alongside `Contact:`, `Preferred-Languages:`, and `Canonical:`.
   - **`/favicon.ico`**: Added clean branded `image/svg+xml` monogram icon (`Cache-Control: public, max-age=86400`) to eliminate `404` probe noise.

3. **Crawler & Private Cache Header Hardening (`/src/shared/securityHeaders.ts`, lines 20–45)**
   - Added `X-Robots-Tag: noindex, nofollow` across `/api/*`, `/health`, `/health/*`, and `/.well-known/*`.
   - Extended `Cache-Control: no-store, no-cache, must-revalidate, private` and `Pragma: no-cache` to `/api/v1/admin`, `/api/v1/seller`, `/api/v1/orders`, `/api/v1/dashboard`, `/api/v1/stitching`, and `/api/v1/notifications`.

4. **Vite Build & Dev Filesystem Lock-Down (`/vite.config.ts`, lines 15–85)**
   - Explicitly enforced `build: { sourcemap: false }` so production builds never leak TypeScript path maps.
   - Updated the `copy-unbundled-src-assets` `closeBundle` hook to strip `dist/assets/aistudio` from production builds while keeping workspace files in `public/assets/aistudio/` untouched on disk.
   - Added `server.fs.deny` rules mirroring all sensitive backend, manifest, dotfile, infrastructure, documentation, and `public/assets/aistudio/**` paths.

5. **Production Health Route Fallback & Least-Privilege CI Permissions (`/server.ts`, lines 30–39; `/.github/workflows/ci-cd.yml`, lines 3–4)**
   - Updated `server.ts` production SPA fallback to skip `/api`, `/health`, and `/health/*` routes so health sub-endpoints never fall back to `index.html`.
   - Added top-level `permissions: { contents: read }` to `.github/workflows/ci-cd.yml` to enforce least-privilege `GITHUB_TOKEN` scoping across CI jobs.

### B. Automated Regression Tests (`/src/shared/tests/security.test.ts`, lines 596–666)

- Updated **`SEC-SURF-01`** to assert `X-Robots-Tag: noindex, nofollow`, `Cache-Control: no-store` on `/api/v1/admin/overview`, valid `application/xml` on `/sitemap.xml`, RFC 9116 `Expires:` on `/.well-known/security.txt`, updated `/robots.txt` directives, and `200 image/svg+xml` on `/favicon.ico`.
- Added **`SEC-RECON-01`** asserting `404 NOT_FOUND` + `Cache-Control: no-store` + `X-Robots-Tag: noindex, nofollow` across 17 recon probes (`/server.ts`, `/package.json`, `/tsconfig.json`, `/vitest.config.ts`, `/docker-compose.yml`, `/Dockerfile`, `/.env`, `/.env.example`, `/.git/HEAD`, `/.gitignore`, `/docs/01_PRD.md`, `/assets/aistudio/01_PRD_f9b863aa.md`, `/assets/aistudio/SKILL_6be50d69.md`, `/assets/index-abc123.js.map`, `/docs/../package.json`, `/%2eenv`, `/.well-known/internal.json`).

---

## 4. How It Is Impacting the Application

### Before vs. After Live HTTP Surface Verification (`http://127.0.0.1:3000`)

| Probe Target | Before Hardening | After Hardening | Impact |
|---|---|---|---|
| `GET /server.ts` | `200 text/javascript` (`6194 B`) | **`404 NOT_FOUND`** (`no-store`, `noindex`) | Server bootstrap source no longer exposed |
| `GET /package.json` | `200 application/json` (`1719 B`) | **`404 NOT_FOUND`** (`no-store`, `noindex`) | Dependency versions & scripts hidden |
| `GET /tsconfig.json` | `200 application/json` (`531 B`) | **`404 NOT_FOUND`** (`no-store`, `noindex`) | Compiler layout hidden |
| `GET /vitest.config.ts` | `200 text/javascript` (`2019 B`) | **`404 NOT_FOUND`** (`no-store`, `noindex`) | Test configuration hidden |
| `GET /docker-compose.yml` | `200 text/yaml` (`950 B`) | **`404 NOT_FOUND`** (`no-store`, `noindex`) | Infrastructure topology hidden |
| `GET /.env.example` | `403` (Vite error leak) | **`404 NOT_FOUND`** (`no-store`, `noindex`) | Uniform non-enumeration 404 |
| `GET /sitemap.xml` | `200 text/html` (`index.html`) | **`200 application/xml`** (`284 B`) | Valid canonical XML sitemap served |
| `GET /.well-known/security.txt` | Missing `Expires:` | **RFC 9116 compliant** + `noindex` | Complete vulnerability disclosure metadata |
| `GET /robots.txt` | Invalid `Disallow: /#admin` | **Valid API/health/well-known disallows + Sitemap** | Proper crawler perimeter rules |
| `GET /favicon.ico` | `404 Not Found` | **`200 image/svg+xml`** (`244 B`) | Clean branded icon, zero 404 noise |
| `GET /api/v1/admin/overview` | No `X-Robots-Tag` | **`X-Robots-Tag: noindex, nofollow`** + `no-store` | Prevents search/proxy caching & indexing |
| `GET /assets/aistudio/01_PRD_f9b863aa.md` | `200 text/markdown` (`11977 B`) | **`404 NOT_FOUND`** (`no-store`, `noindex`) | Internal PRD/specs hidden from web probes |
| `GET /assets/aistudio/SKILL_6be50d69.md` | `200 text/markdown` | **`404 NOT_FOUND`** (`no-store`, `noindex`) | Skill manifests hidden from web probes |
| `dist/assets/aistudio` & `dist/**/*.map` | Copied into `dist/` | **Absent (`false` / `0` `.map` files)** | Workspace docs & sourcemaps omitted from prod bundle |
| `GET /src/main.tsx` & `/` | `200 OK` | **`200 OK`** | Zero impact on browser React storefront |

### Summary of Verification
- **Full Test Suite (`npm test`):** `57` test files passed, `282` tests passed (including updated `SEC-SURF-01` and expanded `SEC-RECON-01` covering `/assets/aistudio/*`).
- **Live Server Verification (`127.0.0.1:3000`):** Verified via live HTTP probes after `restart_dev_server` (`200 OK` on `/`, `/src/main.tsx`, `/robots.txt`, `/sitemap.xml`, `/.well-known/security.txt`; `404 NOT_FOUND` with `Cache-Control: no-store` and `X-Robots-Tag: noindex, nofollow` on `/assets/aistudio/*`, `/server.ts`, and `/package.json`).
- **Build & Static Analysis (`compile_applet` + `lint_applet`):** Clean TypeScript compilation, production Vite bundle (`dist/assets/aistudio` removed and `0` `.map` files while `public/assets/aistudio/` remains intact on disk), and ESLint pass.
