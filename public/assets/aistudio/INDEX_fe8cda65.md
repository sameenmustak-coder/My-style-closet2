# INDEX — My Style Closet Documentation

> **Read this file first.** It lists every document, what each one answers, and the shared names used across all of them. When you need information, find the topic below, then open only the listed file and section.

## 1. Project Summary
My Style Closet is a multi-vendor women's clothing marketplace. It connects local clothing shops, independent tailors and boutique sellers with customers. Customers can buy ready-made dresses and order custom stitching. The owner earns from commission, own products, stitching charges, delivery charges and seller promotions. Launch city: Gokak, Karnataka (proposed).

## 2. Document Map
| ID | File | Answers questions about | Read when you need |
|---|---|---|---|
| MSC-PRD-001 | `01_PRD.md` | What the product does and for whom | Features, user roles, customer/seller/admin requirements, offers, payment rules, image slots |
| MSC-TECH-002 | `02_Technical_Specification.md` | How it is built | Technologies, architecture, security, testing, deployment, system requirements |
| MSC-WF-003 | `03_Workflow_Document.md` | How processes run step by step | Registration/login, customer, stitching, seller, admin, order tracking flows |
| MSC-DB-004 | `04_Database_Design.md` | How data is stored | Tables, fields, relationships, ER diagrams, data rules |

## 3. Topic Finder
| Topic | File | Section |
|---|---|---|
| Product vision, goals, scope, revenue model | 01_PRD.md | 1 |
| User roles | 01_PRD.md | 2 |
| Customer features | 01_PRD.md | 3 |
| Seller and tailor features | 01_PRD.md | 4 |
| Admin features | 01_PRD.md | 5 |
| Payments, tax notes, order statuses, offers and discounts | 01_PRD.md | 6 |
| Non-functional requirements | 01_PRD.md | 7 |
| Technology stack (frontend, backend, database, Python, image storage) | 02_Technical_Specification.md | 1 |
| Architecture diagrams, modular layers | 02_Technical_Specification.md | 2 |
| Security design | 02_Technical_Specification.md | 3 |
| System requirements | 02_Technical_Specification.md | 5 |
| Environments, delivery pipeline | 02_Technical_Specification.md | 6 |
| Testing strategy | 02_Technical_Specification.md | 7 |
| Registration and login | 03_Workflow_Document.md | 1 |
| Customer shopping, checkout, return and refund | 03_Workflow_Document.md | 2 |
| Custom stitching flow | 03_Workflow_Document.md | 3 |
| Seller and product listing flow | 03_Workflow_Document.md | 4 |
| Admin operations | 03_Workflow_Document.md | 5 |
| Order tracking | 03_Workflow_Document.md | 6 |
| User management tables | 04_Database_Design.md | 3 |
| Customer management tables | 04_Database_Design.md | 4 |
| Seller and shop tables | 04_Database_Design.md | 5 |
| Product tables | 04_Database_Design.md | 6 |
| Orders, payments, offers, delivery tables | 04_Database_Design.md | 7 |
| Stitching tables | 04_Database_Design.md | 8 |

## 4. Shared Definitions (single source of truth)
All documents must use these exact names.

**Roles:** `guest`, `customer`, `seller`, `tailor`, `admin`.

**Seller / tailor approval status:** `pending`, `approved`, `rejected`, `suspended`.

**Order status:** `PLACED`, `CONFIRMED`, `PACKED`, `SHIPPED`, `OUT_FOR_DELIVERY`, `DELIVERED`, `CANCELLED`, `RETURN_REQUESTED`, `RETURNED`, `REFUNDED`.

**Stitching status:** `QUOTE_REQUESTED`, `QUOTED`, `ACCEPTED`, `CUTTING`, `STITCHING`, `QUALITY_CHECK`, `READY` (then follows the normal shipping statuses).

**Payment status:** `pending`, `paid`, `failed`, `refunded`. **Payment methods:** `upi`, `card`, `netbanking`, `cod`.

**Quotation status:** `sent`, `accepted`, `declined`, `expired`.

**Offer types:** percentage coupon, flat coupon, first-order offer, free delivery, seasonal sale, stitching offer. Funded by `platform` or `seller`.

**Money:** stored in paise (integers). **Time:** stored in UTC.

## 5. Conventions
- Requirement IDs: `CUS-nn` (customer), `SEL-nn` and `TAI-nn` (seller, tailor), `ADM-nn` (admin), `G1–G5` (goals).
- Every diagram has a stated purpose directly under its title.
- Standards followed: ISO/IEC/IEEE 29148 (requirements), ISO/IEC/IEEE 42010 (architecture), ISO/IEC/IEEE 29119 (testing), OWASP ASVS Level 2, WCAG 2.2 Level AA.
- No source code appears in these documents.
- Development rule: data access goes through a repository layer; the database is connected at the final stage using the structure in `04_Database_Design.md`.

## 6. Document Status
| File | Version | Date |
|---|---|---|
| INDEX.md | 1.0 | 23 Dec 2026 |
| 01_PRD.md | 1.0 | 23 Dec 2026 |
| 02_Technical_Specification.md | 1.0 | 23 Dec 2026 |
| 03_Workflow_Document.md | 1.0 | 23 Dec 2026 |
| 04_Database_Design.md | 1.0 | 23 Dec 2026 |
