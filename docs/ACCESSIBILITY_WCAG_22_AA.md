# Stage 36 — WCAG 2.2 Level AA & Responsive Audit Report

**Reference:** `01_PRD.md` §7 (`PRD 7` — Non-Functional Requirements)  
**Standards:** WCAG 2.2 Level AA; ISO/IEC/IEEE 29119

## Audit Findings & Fixes

| ID | Criterion | Severity | Finding | Fix Applied | Re-Test ID | Status |
| --- | --- | --- | --- | --- | --- | --- |
| A11Y-01 | 2.4.1 Bypass Blocks | Medium | Pages lacked a skip-to-content link and `#main-content` target. | Added `.skip-link` in `src/index.css` & `Header.tsx` and `id="main-content" tabIndex={-1}` on `<main>` across all 12 page components. | `A11Y-LANDMARK-01` | Fixed |
| A11Y-02 | 1.4.11 Non-text Contrast / 2.4.13 Focus Appearance | Medium | Focus rings used `sage` (`#8d9b83`, `2.94:1` on white — below `3:1`). | Replaced all `focus-visible:outline-sage` and added global `:focus-visible` rule using `wine` (`#722f37`, `9.49:1` on surface). | `A11Y-CONTRAST-01`, `A11Y-STATIC-01` | Fixed |
| A11Y-03 | 2.4.7 Focus Visible | Medium | `SearchBar` input used `focus-visible:outline-none`; `CartPage` coupon & UPI inputs used `focus:outline-none`. | Restored high-contrast `2px` `wine` focus rings on all three inputs. | `A11Y-STATIC-01` | Fixed |
| A11Y-04 | 1.4.3 Contrast (Minimum) | Low | Input placeholders used `placeholder:text-muted/80` reducing contrast on light backgrounds. | Changed to full-opacity `placeholder:text-muted` (`6.15:1` on surface) in `FormFields.tsx` and `SearchBar.tsx`. | `A11Y-CONTRAST-01`, `A11Y-STATIC-01` | Fixed |
| A11Y-05 | 2.4.3 Focus Order | Medium | `Modal` handled `Escape` but did not move focus into the dialog on open or restore focus on close. | Added `dialogRef` auto-focus on open and restored `previousFocus` on cleanup in `Modal.tsx`. | `A11Y-KB-01` | Fixed |
| A11Y-06 | 4.1.3 Status Messages | Low | `AdminPanelPage` success status banner lacked a live region role. | Added `role="status" aria-live="polite"` to the banner. | `A11Y-LANDMARK-01` | Fixed |

## Responsive & Keyboard Pass Summary

- **Breakpoints verified:** Phone small (`390px`), phone (`680px`), tablet (`900px`), desktop (`1180px`). Global `overflow-x: hidden` on `html`/`body` and `overflow-x-auto` wrappers around data tables in `SellerDashboardPage.tsx`.
- **Keyboard journey verified:**
  1. `Tab` lands on `Skip to main content` -> `Enter` moves focus to `<main id="main-content">`.
  2. `Tab` traverses Brand -> Primary Nav links (`aria-current="page"`) -> Bag/Sign-in button -> Mobile menu button (`aria-expanded`, `aria-controls="mobile-nav-drawer"`).
  3. Opening `Modal` shifts focus inside `role="dialog" aria-modal="true"`; `Escape` closes and restores focus to the trigger control.
  4. `AdminPanelPage` tabs expose `role="tablist"`, `role="tab"`, and `aria-selected`.
- **Known gap:** Automated contrast, DOM landmark, dialog semantics, and static hygiene checks run in Vitest; interactive real-device screen-reader testing (TalkBack/NVDA/VoiceOver) and visual browser resize snapshots across physical phones/tablets are recommended before public launch.
