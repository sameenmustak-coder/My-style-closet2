# MY STYLE CLOSET — Code Review (`review-core` v3.5.2) Execution & Impact Report

> **Skill Source:** `public/assets/aistudio/SKILL__3__0f4806fa.md` (`review-core` v3.5.2 — Read-only code review)  
> **Decision Gate:** **`REVIEW INCOMPLETE`** (Formal Git-diff gate cannot pass because `/app/applet` has no `.git` repository and the companion `rules/*` & `templates/*` files are not installed; read-only static codebase audit completed below with verified file/line evidence.)  
> **Mode:** `intent` (Read-only codebase audit + documentation of before/after/impact; zero application source files modified)  
> **Target Application:** MY STYLE CLOSET (React SPA + Vite + Express + PostgreSQL/Drizzle multi-vendor women's fashion & custom tailoring marketplace)

---

## 1. Executive Summary

The uploaded **`review-core` (v3.5.2)** skill defines a strict, read-only engineering review workflow built around:
1. Target resolution against a Git diff (`base..HEAD`, staged, unstaged, untracked) or GitHub PR (`gh`),
2. Mandatory loading of companion rules/templates (`rules/safety.md`, `rules/reasoning.md`, `rules/findings.md`, `templates/report.md`, `templates/result.schema.json`),
3. Non-simulation of uninstalled `review-*` mini-skills, and
4. Evidence-backed **P0 / P1 / P2** defect reporting paired with a single mechanical decision (`REVIEW INCOMPLETE` whenever target diffs or required rules cannot be read).

Because this workspace contains only the `SKILL__3__0f4806fa.md` entry file (without a `.git` repository, without `rules/*.md` or `templates/*`, and without installed `review-*` mini-skills), this execution strictly follows `review-core`'s anti-fabrication rule: it **records `REVIEW INCOMPLETE` openly**, **does not simulate missing mini-skills or rule files**, **keeps all application source code untouched (read-only)**, and delivers an evidence-backed **P0 / P1 / P2** review of the live MY STYLE CLOSET codebase.

---

## 2. What Was Earlier (Baseline Review Process Before `review-core`)

Prior to adopting `review-core` (`SKILL__3__0f4806fa.md`), quality and security checks in MY STYLE CLOSET operated through ad-hoc stage-wise reviews and build/test checks:

| Dimension | Earlier State (Before `review-core`) |
| --- | --- |
| **Review Structure & Taxonomy** | Issues were discovered opportunistically during feature implementation or debugging (`debug-api`, ASVS notes in `docs/SECURITY_ASVS_L2.md`), without a single standardized **P0 (blocker) / P1 (high-risk) / P2 (medium/hygiene)** classification tied to exact file paths and line numbers. |
| **Read-Only Discipline** | Audits frequently blended inspection with immediate inline edits, making it harder to separate unbiased defect discovery from implementation changes or generate an auditable pre-fix review snapshot. |
| **Completeness & Integrity Gates** | There was no explicit `REVIEW INCOMPLETE` failure state when a Git diff (`base..HEAD`), PR metadata, or companion checklist was missing—risking false confidence from partial checks. |
| **Specialized Check Boundaries** | Security, backend, frontend, requirements, and runtime verification concerns were handled informally without explicit scope boundaries or transparency on which specialized checks actually ran vs. were skipped. |
| **Cross-Module Defect Visibility** | Hardening improvements implemented alongside recent stages (`ce-ai` WebMCP, `securityHeaders.ts`, `rateLimit.ts`, `validation.ts`, `crypto.ts`, `dashboard`, `reviews`, `sellers`) had passing Vitest tests, yet subtle persistence, state-restart, and validation-bypass edge cases remained undocumented. |

---

## 3. What Was Implemented & Executed After Skills (`review-core` v3.5.2)

### 3.1 Skill Protocol & Completeness Verification

Following `SKILL__3__0f4806fa.md` (`## Files`, `## Additional expertise`, `## Procedure` Steps 1–9):

1. **Workspace & Companion File Audit (`## Files`):**
   - Checked workspace for `rules/safety.md`, `rules/reasoning.md`, `rules/findings.md`, `templates/report.md`, and `templates/result.schema.json`: **None present** in the workspace.
   - Checked installed `review-*` mini-skills (`review-publish-github`, `review-requirements`, `review-deep-investigation`, `review-suggestions`, `review-security`, `review-backend`, `review-frontend`, `review-runtime-check`): **None installed**. Per `SKILL__3__0f4806fa.md` lines 63–64 (*"If a mini-skill is not installed, say so in the report and do not simulate it."*), these mini-skills are explicitly marked unexecuted rather than simulated.
2. **Target Resolution (`Procedure` Step 1):**
   - Checked Git state (`git status -s` in `/app/applet`): **`fatal: not a git repository`** (no `.git` metadata exists; no GitHub PR URL/number provided).
   - Under `Procedure` Step 1 (`"If the target or its diff cannot be fully read, stop: the run is REVIEW INCOMPLETE"`), the formal Git-diff gate resolves to **`REVIEW INCOMPLETE`**.
3. **Read-Only Codebase Audit Conducted:**
   - Inspected high-risk security, financial, persistence, and AI modules in full directly from source files (zero source files edited):
     - `src/app.ts`
     - `src/modules/auth/routes/auth.routes.ts`, `src/modules/auth/schema/auth.schema.ts`, `src/modules/auth/service/auth.service.ts`, `src/modules/auth/service/crypto.ts`
     - `src/modules/dashboard/routes/dashboard.routes.ts`, `src/modules/dashboard/schema/dashboard.schema.ts`, `src/modules/dashboard/service/dashboard.service.ts`
     - `src/modules/reviews/routes/review.routes.ts`, `src/modules/reviews/service/review.service.ts`
     - `src/modules/sellers/service/seller.service.ts`
     - `src/modules/catalogue/routes/image.routes.ts`, `src/modules/catalogue/schema/image.schema.ts`, `src/modules/catalogue/service/image.service.ts`
     - `src/shared/securityHeaders.ts`, `src/shared/rateLimit.ts`, `src/shared/validation.ts`
     - `src/modules/ai/webmcp/commerceSeoRoutes.ts`, `src/modules/ai/webmcp/registerWebMcp.ts`, `src/modules/storefront/components/StorefrontApp.tsx`

---

### 3.2 Code Review Findings (Evidence-Backed)

- **Decision:** **`REVIEW INCOMPLETE`** *(Missing `.git` repository diff target and uninstalled `rules/*` / `templates/*` files; static read-only findings below are verified against current workspace files.)*
- **Severity Summary:** **0 P0** | **2 P1** | **7 P2**

#### P0 — Critical / Production Blockers
*None identified in the audited source files.*

#### P1 — High-Risk Security & Financial Integrity Findings

##### `[P1-1]` In-Memory Refresh Token Replay Map Resets on Server Restart / Multi-Instance Deployments
- **Location:** `src/modules/auth/service/auth.service.ts` (lines `65`, `114`, `343–349`)
- **Evidence:**
  - `activeRefreshJtiBySessionId` is declared as a process-local `Map<number, string>` (`line 65`).
  - `refreshTokens()` checks replay via `if (expectedJti && payload.jti !== expectedJti)` (`line 344`).
- **Root Cause & Impact:** When the Node.js process restarts (or when requests hit a different instance behind a load balancer), `activeRefreshJtiBySessionId.get(session.id)` returns `undefined`. Because the guard only triggers when `expectedJti` is truthy, **any previously rotated refresh token belonging to an unrevoked session becomes valid and replayable again** until the 7-day session expires.
- **Recommended Fix:** Persist the active `refresh_jti` (or hashed refresh token ID) directly on the `sessions` database record via `this.repos.sessions.update(...)` and reject any refresh token whose `payload.jti` does not match the persisted `session.refresh_jti`.

##### `[P1-2]` Seller Payout Generation Allows Duplicate Statements & Unsettled Order Payouts via Unvalidated `include_all_eligible`
- **Location:** `src/modules/dashboard/service/dashboard.service.ts` (lines `368–409`), `src/modules/dashboard/routes/dashboard.routes.ts` (lines `79–102`)
- **Evidence:**
  - `POST /api/v1/dashboard/seller/payouts/generate` (`dashboard.routes.ts:86–96`) permits role `'seller'` to invoke `generateSellerPayout(sellerId, userId, { includeAllEligibleStatuses: Boolean(req.body?.include_all_eligible) })`.
  - `generateSellerPayout()` (`dashboard.service.ts:374–399`) sums all `DELIVERED` orders (or all non-cancelled/non-returned/non-refunded orders when `includeAllEligibleStatuses` is truthy) and calls `this.repos.payouts.create(...)` without checking whether those orders were already included in an existing `pending` or `paid` payout statement.
- **Root Cause & Impact:**
  1. Calling the endpoint twice for the same seller creates duplicate `pending` payout rows covering the exact same delivered orders.
  2. Passing `{ "include_all_eligible": true }`—or even the string `"false"`, which `Boolean("false")` coerces to `true`—allows a seller to generate payout statements for unshipped/unfulfilled orders (e.g., `PLACED` / `CONFIRMED`) before delivery.
- **Recommended Fix:** Track `payout_id` (or settled `order_id`s) to exclude orders already settled or pending settlement, restrict `include_all_eligible` to `admin` callers only, and validate the request body with `validateBody(...)`.

#### P2 — Medium-Risk Bugs, Validation Gaps & Security Hygiene

##### `[P2-1]` `verifyPassword` Does Not Validate Stored `keyHex` Length or Hex Format Before `scryptSync`
- **Location:** `src/modules/auth/service/crypto.ts` (lines `27–42`)
- **Evidence:** `verifyPassword()` splits `storedHash` on `:` (`lines 28–35`), decodes `const expected = Buffer.from(keyHex, 'hex')`, and calls `crypto.scryptSync(password, salt, expected.length)` (`lines 36–37`).
- **Impact:** A malformed or corrupted `password_hash` (for example containing non-hex characters or an unexpected length) causes `expected.length` to drop to `0` (causing `scryptSync` to throw or `timingSafeEqual` on empty buffers to behave anomalously) or drives arbitrary `scryptSync` output lengths.
- **Recommended Fix:** Enforce `/^[0-9a-f]{128}$/i.test(keyHex)` (matching `SCRYPT_KEY_LENGTH = 64`) and return `false` immediately on malformed hashes.

##### `[P2-2]` Timing Discrepancy on Unknown Phone Numbers During Password Login
- **Location:** `src/modules/auth/service/auth.service.ts` (lines `295–296`)
- **Evidence:** `const valid = user ? verifyPassword(input.password, user.password_hash) : false;`
- **Impact:** `requestOtp()` deliberately protects against account enumeration (`lines 231–232`), whereas `loginWithPassword()` skips `crypto.scryptSync` entirely when no user matches `input.phone`, introducing a measurable CPU timing gap between registered and unregistered mobile numbers.
- **Recommended Fix:** Run `verifyPassword(input.password, DUMMY_SCRYPT_HASH)` in the `!user` branch so both paths execute equivalent `scrypt` work.

##### `[P2-3]` `ReviewService.reportAbuse` Drops `dto.reason` and Reporter `userId`
- **Location:** `src/modules/reviews/service/review.service.ts` (lines `17–19`, `31–33`, `191–202`)
- **Evidence:** `reportAbuseSchema` validates `reason?: string` (`maxLength: 256`), and `reportAbuse(userId, reviewId, dto)` accepts both `userId` and `dto`, yet `this.repos.reviews.update(reviewId, { abuse_reported: true })` (`lines 197–199`) discards `dto.reason` and `userId` without writing an audit log or storing the report reason.
- **Impact:** Moderators reviewing flagged reviews have no record of *why* a review was reported or *who* flagged it, and repeated abuse reports overwrite the same boolean without rate/idempotency tracking.
- **Recommended Fix:** Persist `abuse_reason` (or a review report/audit log entry with `user_id` and `reason`) and prevent duplicate reports by the same user.

##### `[P2-4]` Seller Approval/Suspension Status History Stored Only in Process Memory
- **Location:** `src/modules/sellers/service/seller.service.ts` (lines `54`, `61–65`, `248–267`)
- **Evidence:** `private readonly statusHistory = new Map<number, SellerStatusHistoryEntry[]>()` (`line 54`). When empty (e.g., after restart), `getStatusHistory()` (`lines 253–264`) returns a single synthetic entry with `reason: null`.
- **Impact:** Rejection and suspension reasons (`reason`) and multi-step transition timelines disappear on server restart or across replicas, even though `audit_logs` records the bare action name.
- **Recommended Fix:** Persist seller status transitions and reasons in the database (dedicated history table or structured `audit_logs` metadata).

##### `[P2-5]` Ad-Hoc Body Parsing & Coercion Bypass in Dashboard Routes
- **Location:** `src/modules/dashboard/routes/dashboard.routes.ts` (lines `89–96`, `142–158`)
- **Evidence:**
  - `POST /seller/payouts/generate` parses `String(req.body?.seller_id ?? '')` and `Boolean(req.body?.include_all_eligible)` manually (`"false"` becomes `true`).
  - `POST /seller/promotions` inspects `req.body` ad-hoc (`lines 142–148`) rather than using `validateBody(...)` from `src/shared/validation.ts`, bypassing `rejectUnknown: true` and `FORBIDDEN_KEYS` prototype-pollution checks applied elsewhere.
- **Recommended Fix:** Define typed `ValidationSchema` contracts in `dashboard.schema.ts` and enforce `validateBody(...)` middleware on both endpoints.

##### `[P2-6]` Missing `Content-Security-Policy` Header on HTML/Storefront Document Routes
- **Location:** `src/shared/securityHeaders.ts` (lines `20–22`)
- **Evidence:** `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` is applied only when `req.path.startsWith('/api') || req.path === '/health' || req.path.startsWith('/health/')`.
- **Impact:** Browser-rendered HTML routes (`/`) receive `X-Content-Type-Options` and `Referrer-Policy`, but receive no `Content-Security-Policy` (`script-src`, `object-src 'none'`, `base-uri 'self'`) header.
- **Recommended Fix:** Emit an explicit HTML document `Content-Security-Policy` header tailored to the SPA bundle and preview iframe policy.

##### `[P2-7]` Misleading Validation Message & Unfiltered Loopback/Link-Local Hosts in `isSafeWebUrl` Consumers
- **Location:** `src/modules/catalogue/schema/image.schema.ts` (lines `82–87`), `src/shared/validation.ts` (lines `181–206`)
- **Evidence:** `validateAttachImageUrl` throws `'Image URL must belong to platform storage and use a valid URL'` when `isSafeWebUrl` fails, even though platform-origin membership (`this.storage.isOwnedUrl`) is checked later in `ImageService.attachProductImageUrl` (`image.service.ts:107–114`). Meanwhile, `isSafeWebUrl` allows `http://127.0.0.1` or `http://169.254.169.254` for callers that permit external URLs (such as seller promotion `image_url` in `dashboard.routes.ts:149`).
- **Recommended Fix:** Clarify schema validation error wording to match syntax validation, and consider rejecting loopback/link-local hosts in external-URL validation rules where public web URLs are expected.

### 3.3 Positive Security & Architecture Controls Verified
- **`ce-ai` WebMCP (`src/modules/ai/webmcp/`):** Strict `siteUrl` origin normalization (`normalizeSiteOrigin`), `allowedExternalOrigins` allowlist, bidirectional `resolveProductRoute`, strict cart quantity bounds (`1..10` additive, `0..20` absolute), exclusion of autonomous checkout/payment/auth-credential tools, React Strict Mode serialization queue (`registrationQueue`), and `AbortController` rollback are cleanly implemented.
- **Input & Media Hardening (`src/shared/validation.ts`, `src/modules/catalogue/schema/image.schema.ts`):** Prototype-pollution key blocking (`__proto__`, `constructor`, `prototype`), unknown-field rejection by default (`rejectUnknown: true`), and binary magic-byte MIME verification (`detectImageMime`) against declared `Content-Type` are enforced.
- **Security Headers & Rate Limiting (`src/shared/securityHeaders.ts`, `src/shared/rateLimit.ts`, `src/app.ts`):** `trust proxy` is configured (`app.set('trust proxy', 1)`), sensitive auth/payment/customer APIs emit `Cache-Control: no-store`, and rate limiter buckets enforce capped LRU eviction (`maxBuckets`).

---

## 4. How It Is Impacting the Application

| Impact Area | Concrete Impact on MY STYLE CLOSET |
| --- | --- |
| **Engineering Governance & Safety** | Adopting `review-core` establishes a strict **read-only inspection boundary** paired with deterministic **P0 / P1 / P2** severity triage and explicit honesty gates (`REVIEW INCOMPLETE`), preventing silent gaps or unverified review claims when Git diffs or companion checklists are unavailable. |
| **Zero Regression Risk During Audit** | Because `review-core` prohibited unrequested source edits during inspection, all active customer, tailoring, seller, admin, payment, and WebMCP flows remain 100% intact and untouched. |
| **Actionable Security & Financial Backlog** | The review surfaced **2 concrete P1 vulnerabilities** (cross-restart refresh token replay via in-memory `activeRefreshJtiBySessionId`, and duplicate/pre-delivery seller payout generation in `DashboardService`/`dashboard.routes.ts`) alongside **7 targeted P2 improvements** (`crypto.ts`, login timing parity, review abuse reason persistence, persistent seller status history, schema validation in `dashboard.routes.ts`, storefront CSP, and URL host hygiene). |
| **Path to Full Automated `review-core` Coverage** | Initializing `.git` tracking in the workspace (so `base..HEAD` and dirty-tree diffs can be computed cleanly) and installing the `review-core` companion `rules/` + `templates/` files (plus `review-security`, `review-backend`, `review-frontend`) will move future runs from `REVIEW INCOMPLETE` to full automated pass/fail release gating. |
