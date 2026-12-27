# My Style Closet — Technical Specification

| Field | Value |
|---|---|
| Document ID | MSC-TECH-002 |
| Version | 1.0 (Draft for review) |
| Date | 23 December 2026 |
| Format | Architecture described per ISO/IEC/IEEE 42010 viewpoints; diagrams in UML/C4 style |
| Related documents | MSC-PRD-001, MSC-WF-003, MSC-DB-004, INDEX.md |

---

## 1. Technology Choices

| Layer | Choice | Why |
|---|---|---|
| Website (frontend) | React.js, responsive design | Large ecosystem; one language across web, app and server. |
| Android app | React Native with Expo (current SDK; must target Android API 36 or higher for Google Play) | Shares logic with the website; one developer can maintain both. |
| Backend | Node.js with Express.js | Simple, widely supported; same language as the frontend. |
| API style | REST over HTTPS, JSON, versioned (`/api/v1`) | Easy to test and document. |
| Database | PostgreSQL | Reliable relational database, strong for orders, money and stock. |
| Image storage | Cloudflare R2 (S3-compatible object storage) with a public CDN domain | No data-transfer (egress) fees; low cost for a startup. |
| Python | Python 3 for offline utilities only: bulk product import, sales reports, image checks | Keeps the main system in one language while allowing data scripts. |
| Payments | A licensed Indian payment gateway (for example Razorpay or Cashfree) | Handles cards, UPI and net banking; platform never stores card data. |
| Notifications | SMS/OTP provider, email service, push notifications | Order updates and login OTP. |
| Delivery | Courier aggregator API (to be selected) | Shipping labels and tracking. |
| Testing | Vitest and Jest (unit), supertest (API), Playwright (end-to-end) | Covers all levels. |

*Python note:* if the owner prefers Python as the main backend language, the architecture below stays valid; only the Backend row changes.

## 2. System Architecture

### Diagram 2.1 — System context
*Purpose: shows who and what interacts with My Style Closet.*

```mermaid
flowchart LR
    Cu[Customer] --> W[My Style Closet Platform]
    Se[Seller / Tailor] --> W
    Ad[Admin] --> W
    W --> PG[Payment gateway]
    W --> SM[SMS and email provider]
    W --> CR[Courier service]
    W --> ST[Image storage and CDN]
```

### Diagram 2.2 — Container architecture
*Purpose: shows the main deployable parts and how they connect.*

```mermaid
flowchart TB
    subgraph Clients
      WEB[React website]
      APP[Android app - Expo]
      ADM[Admin and seller web console]
    end
    subgraph Server
      GW[API layer - Express REST]
      AUTH[Auth module]
      CAT[Catalogue module]
      ORD[Cart and order module]
      STI[Stitching module]
      PAY[Payment module]
      OFF[Offers module]
      SHP[Shipping and tracking module]
      NOT[Notification module]
      REP[Repository layer]
    end
    DB[(PostgreSQL)]
    OBJ[(Object storage - images)]
    WEB --> GW
    APP --> GW
    ADM --> GW
    GW --> AUTH
    GW --> CAT
    GW --> ORD
    GW --> STI
    GW --> PAY
    GW --> OFF
    GW --> SHP
    GW --> NOT
    AUTH --> REP
    CAT --> REP
    ORD --> REP
    STI --> REP
    PAY --> REP
    OFF --> REP
    SHP --> REP
    REP --> DB
    CAT -.signed upload.-> OBJ
    WEB -.images.-> OBJ
```

### 2.3 Modular design rule
Each feature is a separate module with its own routes, business rules, data-access layer and tests. Modules talk to each other only through defined service functions, never by reading each other's data directly. All data access goes through a **repository layer**: during development the repository uses in-memory storage, and at the final stage it is swapped for PostgreSQL without changing business code.

### Diagram 2.4 — Layers inside one module
*Purpose: explains the layering every module follows.*

```mermaid
flowchart LR
    R[Route / controller] --> V[Input validation]
    V --> S[Service - business rules]
    S --> RP[Repository interface]
    RP --> M[In-memory version - development]
    RP --> P[PostgreSQL version - final stage]
```

## 3. Security Design
| Topic | Design |
|---|---|
| Authentication | Mobile OTP or password; password hashing; signed tokens with expiry. |
| Authorisation | Role-based access (customer, seller, tailor, admin); sellers see only their own data. |
| Transport | HTTPS everywhere. |
| Input | Every request validated against a schema; reject unexpected fields. |
| Uploads | Only JPEG, PNG, WebP; size limit; direct-to-storage signed uploads; seller images must belong to the platform's storage domain. |
| Payments | Payment confirmation verified through gateway signature; duplicate callbacks ignored; no card data stored. |
| Abuse | Rate limiting; login attempt limits; admin action audit log. |
| Standards | OWASP ASVS Level 2 as the checklist. |
| Privacy | Collect minimum personal data; consent for notifications; deletion on request. |

## 4. Performance and Scalability
- Paginated lists (20 items per page), database indexes on category, price and text search.
- Images resized on the phone before upload (about 1080 px wide) and served through a CDN.
- Stateless API servers so more copies can be added behind a load balancer.
- Start on a single small server; scale when traffic requires it.

## 5. System Requirements
| Item | Minimum |
|---|---|
| Development machine | 8 GB RAM, Node.js LTS, Git, Docker (for local PostgreSQL), Android Studio emulator or a physical Android phone |
| Production server (launch) | 2 vCPU, 4 GB RAM, 40 GB SSD, Linux |
| Customer browsers | Latest two versions of Chrome, Edge, Safari and Firefox |
| Android | Android 7.0 or higher supported by Expo; app must target the Play Store's current API level |

## 6. Environments and Deployment
| Environment | Purpose |
|---|---|
| Local | Developer machine with in-memory data, then local PostgreSQL |
| Test | Automatic test runs on every code change |
| Staging | Copy of production with sandbox payment and fake SMS |
| Production | Live system with backups and monitoring |

### Diagram 6.1 — Delivery pipeline
*Purpose: shows how code reaches production only after tests pass.*

```mermaid
flowchart LR
    A[Code change] --> B[Lint and unit tests]
    B --> C[API tests]
    C --> D[Full regression suite]
    D --> E[Security and accessibility checks]
    E --> F{All passed?}
    F -- No --> G[Fix and repeat]
    F -- Yes --> H[Deploy to staging]
    H --> I[Manual acceptance check]
    I --> J[Deploy to production]
```

## 7. Testing Strategy (ISO/IEC/IEEE 29119)
| Level | Tool | Scope |
|---|---|---|
| Unit | Vitest / Jest | Business rules: price, discount, stock, status transitions |
| Contract | Vitest | One suite that every repository version (in-memory and PostgreSQL) must pass |
| API / integration | supertest | Every endpoint, success and failure |
| End-to-end | Playwright | Full customer, seller and admin journeys |
| Security | OWASP ASVS L2 checklist | Access control, injection, uploads |
| Accessibility | WCAG 2.2 AA checks | All pages |
| Performance | Load tests | Browsing and checkout |
| Regression | Entire suite after every stage | Proves earlier features still work |

Each stage ends with a test trace table (requirement → test → result) and a stage summary.

## 8. Monitoring and Backup
Application logs, error alerts, uptime check, daily database backup with tested restore, and storage versioning for images.

## 9. Third-party Dependencies and Risks
| Dependency | Risk | Mitigation |
|---|---|---|
| Payment gateway | Outage or failed callbacks | Retry and reconcile payments daily |
| Courier API | Delayed tracking | Manual status update option for admin |
| SMS provider | OTP delivery delay | Fallback provider or password login |
| Store policies | Google Play target-level rules change | Keep Expo SDK current |
