# My Style Closet — Workflow Document

| Field | Value |
|---|---|
| Document ID | MSC-WF-003 |
| Version | 1.0 (Draft for review) |
| Date | 23 December 2026 |
| Notation | Flowcharts and UML sequence diagrams (Mermaid) |
| Related documents | MSC-PRD-001, MSC-TECH-002, MSC-DB-004, INDEX.md |

Each workflow lists its steps, a diagram, and the purpose of the diagram. Statuses use the exact names defined in INDEX.md.

---

## 1. User Registration and Login Workflow

**Steps (customer):** enter mobile number → receive OTP → verify → set name and password → account created.
**Steps (seller/tailor):** register account → submit shop or tailor details → status PENDING → admin reviews → APPROVED or REJECTED → seller is notified.

### Diagram 1.1 — Registration and login
*Purpose: shows how any user gets into the system and how sellers need approval.*

```mermaid
flowchart TD
    A[Open app or website] --> B{Has account?}
    B -- Yes --> C[Enter mobile and password or OTP]
    C --> D{Valid?}
    D -- No --> E[Show error, limit attempts]
    E --> C
    D -- Yes --> F[Open role home page]
    B -- No --> G{Register as?}
    G -- Customer --> H[Enter mobile number]
    H --> I[Receive and verify OTP]
    I --> J[Set name and password]
    J --> F
    G -- Seller or Tailor --> K[Enter personal and shop details]
    K --> L[Status = PENDING]
    L --> M[Admin reviews documents]
    M --> N{Decision}
    N -- Approve --> O[Status = APPROVED, notify seller]
    N -- Reject --> P[Status = REJECTED, send reason]
    O --> F
```

### Diagram 1.2 — Login sequence
*Purpose: shows the messages between the app, server and SMS provider.*

```mermaid
sequenceDiagram
    participant U as User
    participant A as App
    participant S as Server
    participant M as SMS provider
    U->>A: Enter mobile number
    A->>S: Request OTP
    S->>M: Send OTP
    M-->>U: SMS with OTP
    U->>A: Enter OTP
    A->>S: Verify OTP
    S-->>A: Signed session token
    A-->>U: Show home page
```

---

## 2. Customer Workflow

**Steps:** browse or search → open product → choose size → add to cart → apply offer → choose address → pay → track order → receive → review, or return.

### Diagram 2.1 — Customer shopping journey
*Purpose: the main path from discovery to delivery.*

```mermaid
flowchart TD
    A[Browse or search] --> B[View product details]
    B --> C{Custom stitching wanted?}
    C -- No --> D[Select size and add to cart]
    C -- Yes --> S[Go to stitching workflow]
    D --> E[Review cart]
    E --> F[Apply coupon or automatic offer]
    F --> G[Choose delivery address]
    G --> H[Choose payment: online or COD]
    H --> I{Payment successful?}
    I -- No --> J[Order not placed, retry payment]
    J --> H
    I -- Yes --> K[Order PLACED, notify customer and seller]
    K --> L[Track order status]
    L --> M[DELIVERED]
    M --> N{Satisfied?}
    N -- Yes --> O[Write review]
    N -- No --> P[Request return within window]
```

### Diagram 2.2 — Checkout and payment sequence
*Purpose: shows how payment is confirmed safely before an order is accepted.*

```mermaid
sequenceDiagram
    participant C as Customer app
    participant S as Server
    participant G as Payment gateway
    participant DB as Database
    C->>S: Checkout request (cart, address, coupon)
    S->>DB: Check stock and price, reserve items
    S->>G: Create payment order
    G-->>C: Payment page
    C->>G: Pay
    G->>S: Payment result (signed callback)
    S->>S: Verify signature, ignore duplicates
    S->>DB: Mark PAID, create order PLACED, reduce stock
    S-->>C: Order confirmation
```

### 2.3 Cancellation, return and refund
| Case | Rule |
|---|---|
| Cancel | Allowed until the order is PACKED; automatic refund if already paid. |
| Return | Allowed within the return window after DELIVERED for eligible items; custom-stitched items are eligible only for rework unless defective. |
| Refund | Sent to the original payment method after the returned item is received and checked. |

### Diagram 2.4 — Return and refund
*Purpose: defines how a return is approved and money is returned.*

```mermaid
flowchart TD
    A[Customer requests return with reason and photos] --> B{Within return window and eligible?}
    B -- No --> C[Request rejected with reason]
    B -- Yes --> D[Status RETURN_REQUESTED]
    D --> E[Pickup arranged]
    E --> F[Item received and checked]
    F --> G{Condition acceptable?}
    G -- Yes --> H[Status RETURNED, refund started]
    H --> I[Status REFUNDED, notify customer]
    G -- No --> J[Admin reviews dispute]
```

---

## 3. Custom Stitching Workflow

**Steps:** customer uploads design → selects measurement profile → chooses fabric source (customer sends fabric, or seller supplies) → chooses tailor → tailor sends quotation → customer accepts and pays advance → cutting → stitching → quality check → ready → delivery → balance payment → review or rework.

### Diagram 3.1 — Stitching request to delivery
*Purpose: the platform's unique feature, with quotation, advance payment and rework.*

```mermaid
flowchart TD
    A[Customer uploads design photos] --> B[Select or enter measurements]
    B --> C[Choose fabric source and tailor]
    C --> D[Status QUOTE_REQUESTED]
    D --> E[Tailor reviews design and measurements]
    E --> F{Tailor can do it?}
    F -- No --> G[Decline, customer picks another tailor]
    F -- Yes --> H[Send quotation: price and date]
    H --> I[Status QUOTED]
    I --> J{Customer accepts before expiry?}
    J -- No --> K[Quote expires or is declined]
    J -- Yes --> L[Pay advance 50 percent, status ACCEPTED]
    L --> M[Cutting]
    M --> N[Stitching]
    N --> O[Quality check]
    O --> P[Status READY]
    P --> Q[Customer pays balance, shipment created]
    Q --> R[DELIVERED]
    R --> S{Fits as agreed?}
    S -- Yes --> T[Review]
    S -- No --> U[Rework request to tailor]
    U --> N
```

---

## 4. Seller Workflow

**Steps:** register and get approved → create shop profile → add products → receive order → confirm → pack → hand to courier → delivered → payout.

### Diagram 4.1 — Seller order handling
*Purpose: shows what a seller does from receiving an order to getting paid.*

```mermaid
flowchart TD
    A[Seller approved] --> B[Add products and stock]
    B --> C[Order received, notification]
    C --> D{Can fulfil?}
    D -- No --> E[Reject, customer refunded, stock corrected]
    D -- Yes --> F[Confirm order]
    F --> G[Pack item, print slip]
    G --> H[Status PACKED, courier pickup]
    H --> I[SHIPPED, OUT_FOR_DELIVERY, DELIVERED]
    I --> J[Return window ends]
    J --> K[Payout = sale - commission - tax deductions]
    K --> L[Seller views earnings statement]
```

### Diagram 4.2 — Product listing workflow
*Purpose: shows the checks a new product passes before customers see it.*

```mermaid
flowchart LR
    A[Seller adds product details and photos] --> B[Automatic checks: required fields, image rules]
    B --> C{Valid?}
    C -- No --> D[Show errors]
    D --> A
    C -- Yes --> E{Moderation needed?}
    E -- Yes --> F[Admin reviews]
    F --> G[Published]
    E -- No --> G
    G --> H[Visible in search and listings]
```

---

## 5. Admin Workflow

**Steps:** approve sellers → manage catalogue rules → run offers → monitor orders → handle disputes → review reports.

### Diagram 5.1 — Admin operations
*Purpose: gives admins a clear daily checklist as a process.*

```mermaid
flowchart TD
    A[Admin logs in] --> B[Dashboard]
    B --> C[Pending approvals]
    B --> D[Orders and payments monitor]
    B --> E[Disputes and returns]
    B --> F[Offers and coupons]
    B --> G[Commission settings]
    B --> H[Reports]
    C --> I[Approve, reject or suspend]
    E --> J[Decide refund, rework or reject]
    F --> K[Create, schedule, pause]
    I --> L[Action recorded in audit log]
    J --> L
    K --> L
    G --> L
```

---

## 6. Order Tracking Workflow

### Diagram 6.1 — Tracking updates
*Purpose: shows how every status change reaches the customer.*

```mermaid
sequenceDiagram
    participant Se as Seller
    participant S as Server
    participant Co as Courier
    participant Cu as Customer
    Se->>S: Mark order PACKED
    S-->>Cu: Notification
    S->>Co: Create shipment
    Co-->>S: Tracking number and status updates
    S-->>Cu: SHIPPED, OUT_FOR_DELIVERY notifications
    Co-->>S: Delivered
    S-->>Cu: DELIVERED and review request
```

## 7. Offer and Discount Workflow
The evaluation steps are in PRD Diagram 6.2. Admin or seller creates the offer → sets rules and dates → system validates at checkout → the funding party is saved on the order → seller payout reflects the discount.
