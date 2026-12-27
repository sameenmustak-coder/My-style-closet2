# My Style Closet — Database Design Document

| Field | Value |
|---|---|
| Document ID | MSC-DB-004 |
| Version | 1.0 (Draft for review) |
| Date | 23 December 2026 |
| Database | PostgreSQL (relational) |
| Notation | Entity-Relationship diagrams (Mermaid) |
| Related documents | MSC-PRD-001, MSC-TECH-002, MSC-WF-003, INDEX.md |

The database is connected at the final development stage. Until then the repository layer (see MSC-TECH-002 section 2.3) keeps data in memory using the same entity names and rules written here.

## 1. Design Rules
| Rule | Meaning |
|---|---|
| Naming | Tables plural, lower case, words joined by underscore. |
| Keys | Every table has a unique numeric `id`; relationships use `<table>_id`. |
| Money | Stored as whole paise (integer) to avoid rounding errors. |
| Time | Stored in UTC with `created_at` and `updated_at`. |
| Deleting | Business records are deactivated, not erased, so history stays correct. |
| Prices on orders | Copied into the order at purchase time so later price changes do not alter old orders. |
| Status values | Exactly as defined in INDEX.md. |

## 2. Overall Entity Relationship
### Diagram 2.1 — High-level ER diagram
*Purpose: shows how the major parts connect before the detail sections.*

```mermaid
erDiagram
    USERS ||--o| CUSTOMER_PROFILES : has
    USERS ||--o| SELLERS : owns
    USERS ||--o| TAILORS : is
    USERS ||--o{ ADDRESSES : saves
    SELLERS ||--|{ SHOPS : runs
    SHOPS ||--o{ PRODUCTS : lists
    CATEGORIES ||--o{ PRODUCTS : groups
    PRODUCTS ||--|{ PRODUCT_VARIANTS : has
    PRODUCTS ||--o{ PRODUCT_IMAGES : shows
    USERS ||--o{ ORDERS : places
    ORDERS ||--|{ ORDER_ITEMS : contains
    PRODUCT_VARIANTS ||--o{ ORDER_ITEMS : bought_as
    ORDERS ||--o{ PAYMENTS : paid_by
    ORDERS ||--o{ SHIPMENTS : delivered_by
    ORDERS }o--o| COUPONS : uses
    ORDERS ||--o{ STITCH_REQUESTS : includes
    TAILORS ||--o{ STITCH_REQUESTS : receives
    STITCH_REQUESTS ||--o{ QUOTATIONS : gets
```

---

## 3. User Management
Purpose: one account table for every person, with the role deciding what they can do.

### Diagram 3.1 — User management ER
*Purpose: shows accounts, login security and sessions.*

```mermaid
erDiagram
    USERS ||--o{ OTP_CODES : requests
    USERS ||--o{ SESSIONS : opens
    USERS ||--o{ AUDIT_LOGS : performs
    USERS {
        bigint id PK
        text role "customer, seller, tailor, admin"
        text name
        text phone UK
        text email
        text password_hash
        text status "active, blocked"
        timestamptz created_at
    }
    OTP_CODES {
        bigint id PK
        bigint user_id FK
        text code_hash
        timestamptz expires_at
        int attempts
    }
    SESSIONS {
        bigint id PK
        bigint user_id FK
        text device
        timestamptz expires_at
        boolean revoked
    }
    AUDIT_LOGS {
        bigint id PK
        bigint user_id FK
        text action
        text entity
        bigint entity_id
        timestamptz created_at
    }
```

| Table | Purpose |
|---|---|
| users | All accounts; phone number is unique. |
| otp_codes | Short-lived login codes stored as hashes with attempt limits. |
| sessions | Active logins, so a user or admin can sign out a device. |
| audit_logs | Who did what, mainly for admin actions. |

## 4. Customer Management
### Diagram 4.1 — Customer management ER
*Purpose: shows customer data used for delivery, fitting and shopping.*

```mermaid
erDiagram
    USERS ||--|| CUSTOMER_PROFILES : has
    USERS ||--o{ ADDRESSES : saves
    USERS ||--o{ MEASUREMENT_PROFILES : stores
    USERS ||--o{ WISHLIST_ITEMS : saves
    USERS ||--o| CARTS : owns
    CARTS ||--o{ CART_ITEMS : holds
    CUSTOMER_PROFILES {
        bigint id PK
        bigint user_id FK
        date birth_date
        text preferred_language
    }
    ADDRESSES {
        bigint id PK
        bigint user_id FK
        text label
        text line1
        text city
        text state
        text pincode
        boolean is_default
    }
    MEASUREMENT_PROFILES {
        bigint id PK
        bigint user_id FK
        text label
        jsonb measurements "bust, waist, hip, length"
        text unit "inch or cm"
    }
    CARTS {
        bigint id PK
        bigint user_id FK
    }
    CART_ITEMS {
        bigint id PK
        bigint cart_id FK
        bigint variant_id FK
        int quantity
    }
    WISHLIST_ITEMS {
        bigint id PK
        bigint user_id FK
        bigint product_id FK
    }
```

| Table | Purpose |
|---|---|
| customer_profiles | Extra buyer details. |
| addresses | Multiple delivery addresses with one default. |
| measurement_profiles | Saved body measurements reused for stitching. |
| carts, cart_items | Items waiting for checkout; price is read live, not stored. |
| wishlist_items | Saved products. |

## 5. Seller and Shop Management
### Diagram 5.1 — Seller and shop ER
*Purpose: shows seller approval, shops, tailors and money owed to them.*

```mermaid
erDiagram
    USERS ||--o| SELLERS : owns
    SELLERS ||--|{ SHOPS : runs
    USERS ||--o| TAILORS : is
    TAILORS ||--o{ TAILOR_SERVICES : offers
    SELLERS ||--o{ PAYOUTS : receives
    SELLERS ||--o| BANK_ACCOUNTS : uses
    SELLERS {
        bigint id PK
        bigint user_id FK
        text legal_name
        text gstin
        text pan
        text status "pending, approved, rejected, suspended"
        numeric commission_percent
    }
    SHOPS {
        bigint id PK
        bigint seller_id FK
        text name
        text city
        text address
        text logo_url
        boolean active
    }
    TAILORS {
        bigint id PK
        bigint user_id FK
        text status "pending, approved, rejected, suspended"
        int turnaround_days
        text service_area
        numeric rating_avg
    }
    TAILOR_SERVICES {
        bigint id PK
        bigint tailor_id FK
        text garment_type
        int base_price_paise
    }
    BANK_ACCOUNTS {
        bigint id PK
        bigint seller_id FK
        text account_ref
        text upi_id
    }
    PAYOUTS {
        bigint id PK
        bigint seller_id FK
        int gross_paise
        int commission_paise
        int tax_deducted_paise
        int net_paise
        text status "pending, paid"
    }
```

| Table | Purpose |
|---|---|
| sellers | Business identity, approval status and commission rate. |
| shops | One or more storefronts per seller. |
| tailors, tailor_services | Tailor profile and what they stitch, with base prices. |
| bank_accounts | Where payouts go; sensitive, access restricted. |
| payouts | Money owed to sellers after commission and statutory deductions. |

## 6. Product Management
### Diagram 6.1 — Product management ER
*Purpose: shows how products, sizes, stock, images and categories relate.*

```mermaid
erDiagram
    CATEGORIES ||--o{ CATEGORIES : parent_of
    CATEGORIES ||--o{ PRODUCTS : groups
    SHOPS ||--o{ PRODUCTS : lists
    PRODUCTS ||--|{ PRODUCT_VARIANTS : has
    PRODUCTS ||--o{ PRODUCT_IMAGES : shows
    PRODUCTS ||--o{ REVIEWS : receives
    USERS ||--o{ REVIEWS : writes
    CATEGORIES {
        bigint id PK
        bigint parent_id FK
        text name
        text slug UK
    }
    PRODUCTS {
        bigint id PK
        bigint shop_id FK
        bigint category_id FK
        text title
        text description
        int price_paise
        int mrp_paise
        int gst_percent
        boolean stitching_available
        text status "draft, active, hidden"
    }
    PRODUCT_VARIANTS {
        bigint id PK
        bigint product_id FK
        text size
        text colour
        text sku UK
        int stock
    }
    PRODUCT_IMAGES {
        bigint id PK
        bigint product_id FK
        text url
        int position
    }
    REVIEWS {
        bigint id PK
        bigint product_id FK
        bigint user_id FK
        int rating
        text comment
    }
```

| Table | Purpose |
|---|---|
| categories | Tree of categories (for example Ethnic → Kurti). |
| products | The listing: title, price, MRP, tax rate, stitching flag. |
| product_variants | Size and colour combinations; **stock is tracked here**. |
| product_images | Ordered photos (maximum 8). |
| reviews | One review per verified purchase. |

## 7. Orders, Payments, Offers and Delivery
### Diagram 7.1 — Orders and payments ER
*Purpose: shows the money and delivery side, including discounts and tracking.*

```mermaid
erDiagram
    USERS ||--o{ ORDERS : places
    ORDERS ||--|{ ORDER_ITEMS : contains
    ORDERS ||--o{ PAYMENTS : paid_by
    PAYMENTS ||--o{ REFUNDS : may_have
    ORDERS ||--o{ SHIPMENTS : shipped_as
    SHIPMENTS ||--o{ SHIPMENT_EVENTS : tracks
    COUPONS ||--o{ COUPON_REDEMPTIONS : used_in
    ORDERS ||--o| COUPON_REDEMPTIONS : applies
    ORDERS {
        bigint id PK
        bigint user_id FK
        bigint address_id FK
        text status "see INDEX.md"
        int subtotal_paise
        int discount_paise
        int delivery_paise
        int tax_paise
        int total_paise
    }
    ORDER_ITEMS {
        bigint id PK
        bigint order_id FK
        bigint variant_id FK
        bigint shop_id FK
        int quantity
        int unit_price_paise
        int commission_paise
    }
    PAYMENTS {
        bigint id PK
        bigint order_id FK
        text method "upi, card, netbanking, cod"
        text status "pending, paid, failed, refunded"
        text gateway_ref UK
        int amount_paise
    }
    REFUNDS {
        bigint id PK
        bigint payment_id FK
        int amount_paise
        text reason
        text status
    }
    SHIPMENTS {
        bigint id PK
        bigint order_id FK
        text courier
        text tracking_no
        text status
    }
    SHIPMENT_EVENTS {
        bigint id PK
        bigint shipment_id FK
        text status
        timestamptz at
    }
    COUPONS {
        bigint id PK
        text code UK
        text type "percent or flat"
        int value
        int max_discount_paise
        int min_order_paise
        timestamptz valid_from
        timestamptz valid_to
        int usage_limit
        text funded_by "platform or seller"
    }
    COUPON_REDEMPTIONS {
        bigint id PK
        bigint coupon_id FK
        bigint user_id FK
        bigint order_id FK
    }
```

## 8. Custom Stitching
### Diagram 8.1 — Stitching ER
*Purpose: shows how a stitching job links design, measurements, tailor and price.*

```mermaid
erDiagram
    USERS ||--o{ STITCH_REQUESTS : creates
    TAILORS ||--o{ STITCH_REQUESTS : assigned
    MEASUREMENT_PROFILES ||--o{ STITCH_REQUESTS : used_in
    STITCH_REQUESTS ||--o{ STITCH_DESIGN_IMAGES : has
    STITCH_REQUESTS ||--o{ QUOTATIONS : receives
    STITCH_REQUESTS ||--o{ STITCH_PROGRESS : logs
    STITCH_REQUESTS {
        bigint id PK
        bigint user_id FK
        bigint tailor_id FK
        bigint measurement_id FK
        text fabric_source "customer or seller"
        text status "QUOTE_REQUESTED to READY"
    }
    QUOTATIONS {
        bigint id PK
        bigint stitch_request_id FK
        int price_paise
        date promised_date
        timestamptz expires_at
        text status "sent, accepted, declined, expired"
    }
    STITCH_DESIGN_IMAGES {
        bigint id PK
        bigint stitch_request_id FK
        text url
    }
    STITCH_PROGRESS {
        bigint id PK
        bigint stitch_request_id FK
        text stage "cutting, stitching, quality check, ready"
        timestamptz at
    }
```

## 9. Other Supporting Tables
| Table | Purpose |
|---|---|
| notifications | Messages sent (SMS, email, push) and their delivery state. |
| banners / promotions | Paid or admin-controlled banner and featured placements. |
| return_requests | Return reason, photos, decision and linked refund. |
| settings | Platform-wide values: default commission, return window days, COD limit. |

## 10. Key Business Rules in Data
1. A product cannot be shown unless its shop and seller are `approved`.
2. Stock never goes below zero; reduction happens in the same step as order creation.
3. One review per user per purchased product.
4. A coupon cannot be used more than its limit or per-customer limit.
5. An order's totals equal the sum of its items, minus discount, plus delivery and tax.
6. Payout equals sale value minus commission minus tax deductions, and is created only after the return window.

## 11. Indexing and Data Protection
- Indexes on: `products(category_id, price_paise)`, text search on product title, `orders(user_id, created_at)`, `variants(product_id)`, `payments(gateway_ref)`.
- Hash OTPs and passwords; restrict bank details; no card data stored.
- Daily backups and a tested restore.
