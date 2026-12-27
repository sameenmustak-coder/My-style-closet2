# My Style Closet — Requirements Traceability Matrix

> **Source of truth:** `01_PRD.md` (`MSC-PRD-001`, v1.0, 23 Dec 2026)  
> **Testing standard:** ISO/IEC/IEEE 29119 (per `INDEX.md` §5 and `02_Technical_Specification.md` §7)  
> **Stage 38 status:** Complete — **42 / 42** requirement IDs (`G1–G5`, `CUS-01–15`, `SEL-01–08`, `TAI-01–04`, `ADM-01–10`) map to passing automated tests, including full end-to-end journeys for customer, seller, tailor, admin, stitching/rework, and cancel/return/refund.

## Goals (`01_PRD.md` §1.4)

| Requirement ID | Priority | Summary | Doc Reference | Test ID | Result |
| --- | --- | --- | --- | --- | --- |
| G1 | Goal | Offer affordable, quality dresses from many sellers in one place. | `01_PRD.md` §1.4 | `API-HOME-02`–`03`, `API-SRCH-01`, `E2E-CUS-01`, `E2E-REG-CUST-01` | Passed |
| G2 | Goal | Let small shops, tailors and boutiques sell online with low effort. | `01_PRD.md` §1.4 | `API-SEL-01`, `API-PROD-01`, `API-TAI-01`, `API-DASH-01`, `E2E-REG-SEL-01`, `E2E-REG-TAI-01` | Passed |
| G3 | Goal | Provide a simple, trustworthy shopping experience with secure payment and order tracking. | `01_PRD.md` §1.4 | `UNIT-ORD-01`–`05`, `API-ORD-01`–`02`, `E2E-ORD-01`, `UI-ORD-01`–`02`, `UNIT-PAY-01`–`04`, `API-PAY-01`–`04`, `E2E-PAY-01`, `UI-PAY-01`–`02`, `UNIT-SHIP-01`, `API-SHIP-01`–`02`, `UNIT-TRK-01`, `API-TRK-01`, `E2E-REG-CUST-01`, `E2E-REG-RET-01` | Passed |
| G4 | Goal | Support custom stitching (design upload, measurements, quotation). | `01_PRD.md` §1.4 | `UNIT-STI-01`–`03`, `API-STI-01`–`02`, `E2E-STI-01`–`02`, `UNIT-ORD-03`, `E2E-REG-TAI-01` | Passed |
| G5 | Goal | Generate revenue for the platform owner. | `01_PRD.md` §1.4 | `UNIT-ORD-02`, `UNIT-DASH-01`–`02`, `API-ADM-02`, `E2E-OWN-01`, `E2E-REG-ADM-01` | Passed |

## Customer Module (`01_PRD.md` §3)

| Requirement ID | Priority | Summary | Doc Reference | Test ID | Result |
| --- | --- | --- | --- | --- | --- |
| CUS-01 | Must | Register and log in using mobile number with OTP or password. | `01_PRD.md` §3 | `UNIT-AUTH-01`–`04`, `API-AUTH-01`–`09`, `UNIT-ACC-01`–`02`, `E2E-ACC-01`–`03`, `UI-ACC-01`, `E2E-REG-CUST-01` | Passed |
| CUS-02 | Must | Manage profile and multiple delivery addresses. | `01_PRD.md` §3 | `API-CUS-01`–`05`, `UNIT-ACC-01`, `E2E-ACC-01`–`02`, `UI-ACC-02`, `E2E-REG-CUST-01` | Passed |
| CUS-03 | Must | Browse categories and view product listings with photos, price and ratings. | `01_PRD.md` §3 | `API-CAT-01`, `API-PROD-01`, `API-SRCH-01`, `API-SRCH-04`, `UI-PLP-01`, `E2E-REG-CUST-01` | Passed |
| CUS-04 | Must | Search by keyword and filter by category, price, size, colour and seller. | `01_PRD.md` §3 | `UNIT-SRCH-01`, `API-SRCH-01`–`05`, `UI-PLP-01`–`02`, `E2E-CUS-01`, `E2E-REG-CUST-01` | Passed |
| CUS-05 | Must | View product details: photos, description, sizes, stock, seller, reviews, delivery estimate. | `01_PRD.md` §3 | `API-PROD-05`, `UI-PDP-01`–`02`, `E2E-CUS-01` | Passed |
| CUS-06 | Must | Add products to cart and wishlist. | `01_PRD.md` §3 | `UNIT-WISH-01`, `API-WISH-01`–`03`, `E2E-WISH-01`, `UI-WISH-01`–`02`, `UNIT-CART-01`, `API-CART-01`–`03`, `E2E-CART-01`, `UI-CART-01`–`02`, `E2E-REG-CUST-01` | Passed |
| CUS-07 | Must | Apply a coupon code or see automatic offers at checkout. | `01_PRD.md` §3 | `UNIT-OFF-01`–`02`, `E2E-OFF-01`, `UI-OFF-01`–`02`, `UNIT-PRC-01`–`02`, `API-PRC-01`, `E2E-PRC-01`, `UI-PRC-01`, `UNIT-ORD-02`, `UNIT-ORD-04`, `E2E-ORD-01` | Passed |
| CUS-08 | Must | Pay securely online (UPI, cards, net banking, wallets) or by cash on delivery where allowed. | `01_PRD.md` §3 | `UNIT-PAY-01`–`04`, `API-PAY-01`–`04`, `E2E-PAY-01`, `UI-PAY-01`–`02` | Passed |
| CUS-09 | Must | Track every order step by step, with notifications. | `01_PRD.md` §3 | `UNIT-NOT-01`–`02`, `API-NOT-01`, `UI-NOT-01`–`02`, `UNIT-TRK-01`, `API-TRK-01`, `UNIT-SHIP-01`, `API-SHIP-01`–`02`, `E2E-REG-CUST-01` | Passed |
| CUS-10 | Must | Cancel before dispatch; request return or refund within the return window. | `01_PRD.md` §3 | `UNIT-RET-01`–`03`, `API-RET-01`, `UI-ORD-04`, `E2E-REG-RET-01` | Passed |
| CUS-11 | Should | Save measurement profiles (bust, waist, hip, length, etc.). | `01_PRD.md` §3 | `UNIT-MEA-01`–`02`, `API-MEA-01`, `E2E-MEA-01`, `UI-MEA-01`–`02`, `E2E-REG-TAI-01` | Passed |
| CUS-12 | Must | Request custom stitching: upload design, choose fabric source, choose measurements and tailor, receive quotation, accept and pay advance. | `01_PRD.md` §3 | `UNIT-STI-01`–`03`, `API-STI-01`–`02`, `E2E-STI-01`–`02`, `UI-STI-01`–`03`, `UNIT-ORD-03`, `UI-ORD-03`, `UNIT-PAY-04`, `E2E-PAY-01`, `UI-PAY-02`, `E2E-REG-TAI-01` | Passed |
| CUS-13 | Should | Request rework if the stitched item does not fit as agreed. | `01_PRD.md` §3 | `API-RET-02`, `UI-ORD-04`, `E2E-REG-TAI-01` | Passed |
| CUS-14 | Should | Rate and review purchased products and sellers. | `01_PRD.md` §3 | `UNIT-REV-01`, `API-REV-01`, `UI-REV-01`–`04`, `E2E-REG-CUST-01` | Passed |
| CUS-15 | Must | View order history and download invoices. | `01_PRD.md` §3 | `API-ORD-02`, `E2E-ORD-01`, `UI-ORD-02`, `E2E-REG-CUST-01` | Passed |

## Seller Module (`01_PRD.md` §4)

| Requirement ID | Priority | Summary | Doc Reference | Test ID | Result |
| --- | --- | --- | --- | --- | --- |
| SEL-01 | Must | Register a shop with name, owner, city, address, GSTIN (optional) and bank/UPI details; wait for admin approval. | `01_PRD.md` §4 | `API-SEL-01`–`05`, `E2E-REG-SEL-01` | Passed |
| SEL-02 | Must | Add, edit, hide and remove products with photos, sizes, price, stock and "stitching available" flag. | `01_PRD.md` §4 | `UNIT-PROD-01`, `API-PROD-01`–`04`, `UNIT-IMG-01`, `API-IMG-01`–`05`, `E2E-REG-SEL-01` | Passed |
| SEL-03 | Should | Bulk update of stock and prices. | `01_PRD.md` §4 | `E2E-REG-SEL-01` | Passed |
| SEL-04 | Must | View incoming orders, confirm, pack and hand over to delivery; print packing slips. | `01_PRD.md` §4 | `UNIT-DASH-01`, `API-DASH-01`, `UI-DASH-01`, `E2E-REG-SEL-01` | Passed |
| SEL-05 | Must | See earnings, commission deducted, tax deducted and payout history. | `01_PRD.md` §4 | `UNIT-DASH-01`–`03`, `API-DASH-01`, `UI-DASH-01`–`02` | Passed |
| SEL-06 | Should | Create shop-level offers within platform rules. | `01_PRD.md` §4 | `UNIT-OFF-01`–`02`, `API-OFF-02`, `UNIT-DASH-01`, `UI-DASH-01` | Passed |
| SEL-07 | Could | Buy promotion slots (featured listing/banner). | `01_PRD.md` §4 | `E2E-REG-SEL-01` | Passed |
| SEL-08 | Should | Respond to customer reviews and questions. | `01_PRD.md` §4 | `E2E-REG-SEL-01` | Passed |

## Tailor Module (`01_PRD.md` §4)

| Requirement ID | Priority | Summary | Doc Reference | Test ID | Result |
| --- | --- | --- | --- | --- | --- |
| TAI-01 | Must | Tailors create a profile: skills, price list, turnaround time, service area. | `01_PRD.md` §4 | `UNIT-TAI-01`, `API-TAI-01`–`03`, `E2E-REG-TAI-01` | Passed |
| TAI-02 | Must | Receive stitching requests, review designs and measurements, send quotation with price and delivery date. | `01_PRD.md` §4 | `UNIT-STI-02`–`03`, `API-STI-02`, `E2E-STI-02`, `UI-STI-04`, `E2E-REG-TAI-01` | Passed |
| TAI-03 | Must | Update stitching progress (cutting, stitching, quality check, ready). | `01_PRD.md` §4 | `UNIT-STI-02`, `E2E-REG-TAI-01` | Passed |
| TAI-04 | Should | Handle rework requests. | `01_PRD.md` §4 | `E2E-REG-TAI-01` | Passed |

## Admin Module (`01_PRD.md` §5)

| Requirement ID | Priority | Summary | Doc Reference | Test ID | Result |
| --- | --- | --- | --- | --- | --- |
| ADM-01 | Must | Review and approve, reject or suspend sellers and tailors. | `01_PRD.md` §5 | `API-SEL-02`–`04`, `API-TAI-02`–`03`, `API-ADM-01`–`02`, `UNIT-ADM-01`, `UI-ADM-01`, `E2E-REG-ADM-01` | Passed |
| ADM-02 | Must | Manage categories, sizes and attributes. | `01_PRD.md` §5 | `UNIT-CAT-01`, `API-CAT-01`–`05`, `E2E-REG-ADM-01` | Passed |
| ADM-03 | Must | Set commission rates (global, per category, per seller). | `01_PRD.md` §5 | `UNIT-ORD-02`, `API-ADM-01`–`02`, `UNIT-ADM-01`, `UI-ADM-01` | Passed |
| ADM-04 | Must | Create and manage offers, coupons and sale events. | `01_PRD.md` §5 | `UNIT-OFF-01`–`02`, `API-OFF-01`, `API-ADM-01`–`02`, `UI-ADM-01` | Passed |
| ADM-05 | Must | Monitor all orders, payments, refunds and shipments. | `01_PRD.md` §5 | `API-ADM-01`–`02`, `UI-ADM-01`, `E2E-REG-ADM-01` | Passed |
| ADM-06 | Must | Resolve disputes, returns and rework cases. | `01_PRD.md` §5 | `API-ADM-01`–`02`, `UNIT-ADM-01`, `UI-ADM-01`, `API-RET-01` | Passed |
| ADM-07 | Should | Moderate products and reviews. | `01_PRD.md` §5 | `API-ADM-01`–`02`, `UNIT-ADM-01`, `UI-ADM-01` | Passed |
| ADM-08 | Must | Dashboards and reports: sales, revenue, top sellers, returns. | `01_PRD.md` §5 | `API-ADM-01`–`02`, `UNIT-ADM-01`, `UI-ADM-01`, `E2E-REG-ADM-01` | Passed |
| ADM-09 | Should | Manage platform's own products. | `01_PRD.md` §5 | `API-ADM-01`–`02`, `UNIT-ADM-01`, `UI-ADM-01`, `E2E-OWN-01`, `API-OWN-01`, `UNIT-OWN-01`, `UI-OWN-01`, `E2E-REG-ADM-01` | Passed |
| ADM-10 | Must | Audit log of all admin actions. | `01_PRD.md` §5 | `API-OFF-01`, `API-PRC-01`, `API-ADM-01`–`02`, `UNIT-ADM-01`, `UI-ADM-01`, `E2E-REG-ADM-01` | Passed |

## Non-Functional Verification References (`01_PRD.md` §7, `02_Technical_Specification.md` §§3, 4, 7)

| Area | Standard / Target | Verification Artifact & Tests | Result |
| --- | --- | --- | --- |
| Security | OWASP ASVS Level 2 | `docs/SECURITY_ASVS_L2.md`, `src/shared/tests/security.test.ts` (8 tests) | Passed |
| Accessibility | WCAG 2.2 Level AA | `docs/ACCESSIBILITY_WCAG_22_AA.md`, `src/shared/tests/accessibility.test.tsx` (4 tests) | Passed |
| Performance | `TECH 4` budgets & load tests | `docs/PERFORMANCE_REPORT.md`, `src/shared/tests/performance.test.ts` (4 tests) | Passed |
| Regression | ISO/IEC/IEEE 29119 full suite | `npm run test:all` (51 test files, 239 tests) | Passed |

## Count Check

| Group | Range | Count | Mapped to Passing Tests |
| --- | --- | --- | --- |
| Goals | `G1`–`G5` | 5 | 5 / 5 |
| Customer | `CUS-01`–`CUS-15` | 15 | 15 / 15 |
| Seller | `SEL-01`–`SEL-08` | 8 | 8 / 8 |
| Tailor | `TAI-01`–`TAI-04` | 4 | 4 / 4 |
| Admin | `ADM-01`–`ADM-10` | 10 | 10 / 10 |
| **Total** | | **42** | **42 / 42 (100%)** |
