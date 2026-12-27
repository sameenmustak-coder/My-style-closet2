# Stage 35 — OWASP ASVS Level 2 Security Hardening Report

**Reference:** `02_Technical_Specification.md` §3 (`TECH 3`)  
**Standard:** OWASP ASVS Level 2  
**Dependency Audit:** `bun audit` — **0 vulnerabilities** across 382 packages.  
**Open High / Medium Findings:** **0**

## Findings, Fixes & Re-Tests

| ID | Area | Severity | Finding | Fix Applied | Re-Test ID | Status |
| --- | --- | --- | --- | --- | --- | --- |
| ASVS-01 | Access Control / Webhooks | High | `POST /api/v1/shipping/events` accepted unauthenticated courier callbacks, allowing forged delivery transitions. | Added `COURIER_WEBHOOK_SECRET` loader (`loadShippingConfig`), HMAC-SHA256 verification (`x-courier-signature`) using `crypto.timingSafeEqual`, and `.env.example` placeholder. | `SEC-WH-01` | Fixed |
| ASVS-02 | Access Control (IDOR) | High | `GET /api/v1/shipping/orders/:orderId` returned shipment data to any authenticated user regardless of order ownership. | Enforced owner-customer, owning-seller, or admin check in `ShippingService.getShipmentForOrder`; missing shipments return `404`. | `SEC-IDOR-01` | Fixed |
| ASVS-03 | Injection / Validation | Medium | `validateObject` used `key in schema`, allowing inherited `Object.prototype` keys (`toString`, `constructor`, `__proto__`). | Explicitly blocked `__proto__`, `constructor`, and `prototype`; switched unknown-field check to `Object.prototype.hasOwnProperty.call`. | `SEC-INJ-01` | Fixed |
| ASVS-04 | Logging of Sensitive Data | Medium | `redactMeta` did not redact PII/financial keys (`phone`, `email`, `gstin`, `ifsc`, `account`, `address`, `signature`, `refresh`, `hash`) or recurse into arrays. | Expanded `REDACTED_KEY_PATTERN` and added recursive array/object redaction in `src/shared/logger.ts`. | `SEC-LOG-01` | Fixed |
| ASVS-05 | Auth / Token Integrity | Medium | `verifySignedToken` did not pin the JWT header segment to `{"alg":"HS256","typ":"JWT"}`. | Added timing-safe comparison pinning `header === TOKEN_HEADER` before verifying payload and signature. | `SEC-JWT-01` | Fixed |
| ASVS-06 | Rate Limiting | Medium | `/api/v1/auth/login`, `/otp/request`, `/otp/verify`, and `/register` shared only the general API rate limiter. | Added dedicated `authRateLimiter` (15 requests / 15 min in non-test environments) on auth endpoints. | `SEC-RL-01` | Fixed |
| ASVS-07 | Session Storage | Medium | `sessionStore.ts` stored bearer access and refresh tokens in `window.sessionStorage`. | Migrated `sessionStore.ts` to module-scoped in-memory storage only (no browser web storage of tokens). | `SEC-SES-01` | Fixed |

## Verified Existing Safeguards

| Area | Verification | Test ID | Status |
| --- | --- | --- | --- |
| Password hashing & OTP | `scrypt` with per-user 16-byte random salt; HMAC-SHA256 OTP hashing; timing-safe comparisons. | Existing auth suite | Verified |
| Role escalation & RBAC | Public registration restricts roles to `customer`, `seller`, `tailor`; all `/admin/*` routes enforce `requireAuth` + `requireRole('admin')`. | `SEC-UPL-01` | Verified |
| File uploads & path confinement | Magic-byte MIME checks (JPEG/PNG/WebP), strict UUID filename regex, `path.resolve` + `path.sep` boundary checks, platform storage URL allowlist. | `SEC-UPL-01` | Verified |
| Payment callbacks | HMAC-SHA256 signature verification via `x-payment-signature` with idempotency protection; no card data stored. | Existing payments suite | Verified |
| HTTP security headers | `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `CSP default-src 'none'` on API, HSTS in production, `X-Powered-By` disabled. | Existing infra suite | Verified |
| Dependency vulnerabilities | `bun audit`: 0 vulnerabilities across 382 packages. | `bun audit` | Verified |
