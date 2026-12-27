import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AdminPanelView } from '../../modules/admin/components/AdminPanelPage.tsx';
import { CartPageView } from '../../modules/cart/components/CartPage.tsx';
import { SellerDashboardView } from '../../modules/dashboard/components/SellerDashboardPage.tsx';
import { TailorDashboardView } from '../../modules/dashboard/components/TailorDashboardPage.tsx';
import { WishlistPageView } from '../../modules/wishlist/components/WishlistPage.tsx';
import { DESIGN_TOKENS, Header, Modal } from '../ui/index.ts';

function relativeLuminance(hex: string): number {
  const channels = hex
    .replace('#', '')
    .match(/../g)!
    .map((part) => parseInt(part, 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function collectTsxFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory() && entry.name !== 'tests') {
      results.push(...collectTsxFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.tsx')) {
      results.push(full);
    }
  }
  return results;
}

describe('Stage 36: Accessibility and responsive audit (WCAG 2.2 AA; PRD 7)', () => {
  it('A11Y-CONTRAST-01: verifies text contrast >= 4.5:1 and focus indicator >= 3.0:1 across design tokens', () => {
    const c = DESIGN_TOKENS.colors;
    const textPairs: Array<[string, string, string]> = [
      ['ink on canvas', c.ink, c.canvas],
      ['ink on surface', c.ink, c.surface],
      ['inkSoft on surface', c.inkSoft, c.surface],
      ['muted on canvas', c.muted, c.canvas],
      ['muted on surface', c.muted, c.surface],
      ['muted on cream', c.muted, c.cream],
      ['muted on modal', c.muted, c.modal],
      ['white on wine', c.white, c.wine],
      ['white on deep', c.white, c.deep],
      ['cream on wine', c.cream, c.wine],
      ['footerInk on footer', c.footerInk, c.footer],
      ['sageInk on sageLight', c.sageInk, c.sageLight],
      ['danger on surface', c.danger, c.surface],
      ['danger on canvas', c.danger, c.canvas],
      ['white on danger', c.white, c.danger],
      ['white on heart', c.white, c.heart],
      ['heart on surface', c.heart, c.surface],
      ['wine on surface', c.wine, c.surface],
    ];
    for (const [, fg, bg] of textPairs) {
      expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
    }

    // Focus ring color (wine) must exceed WCAG 2.2 SC 1.4.11 non-text 3:1 contrast
    for (const bg of [c.surface, c.canvas, c.cream, c.modal]) {
      expect(contrastRatio(c.wine, bg)).toBeGreaterThanOrEqual(3.0);
    }
  });

  it('A11Y-STATIC-01: verifies document semantics, CSS focus/motion rules, responsive breakpoints, and TSX hygiene', () => {
    const html = readFileSync(path.resolve('index.html'), 'utf8');
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('name="viewport"');
    expect(html).toContain('width=device-width, initial-scale=1.0');

    const css = readFileSync(path.resolve('src/index.css'), 'utf8');
    expect(css).toContain(':focus-visible');
    expect(css).toContain('.skip-link');
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain('overflow-x: hidden');

    // Phone, tablet, and desktop breakpoints are defined
    expect(DESIGN_TOKENS.breakpoints.phoneSmall).toBe(390);
    expect(DESIGN_TOKENS.breakpoints.phone).toBe(680);
    expect(DESIGN_TOKENS.breakpoints.tablet).toBe(900);
    expect(DESIGN_TOKENS.breakpoints.desktop).toBe(1180);

    const tsxFiles = collectTsxFiles(path.resolve('src'));
    for (const file of tsxFiles) {
      const content = readFileSync(file, 'utf8');
      expect(content).not.toContain('focus-visible:outline-sage');
      expect(content).not.toContain('focus:outline-none');
      expect(content).not.toMatch(/tabIndex=\{[1-9]/);
      expect(content).not.toContain('placeholder:text-muted/80');

      const imgTags = content.match(/<img\b[\s\S]*?>/g) ?? [];
      for (const tag of imgTags) {
        expect(tag).toMatch(/\balt=/);
      }
    }
  });

  it('A11Y-LANDMARK-01: renders skip link, main landmark target, tablists, and accessible status regions across key pages', () => {
    const headerHtml = renderToStaticMarkup(
      <Header
        navItems={[{ id: 'home', label: 'Home', href: '#home' }]}
        activeNavId="home"
        actionLabel="Sign in"
        onAction={() => {}}
      />,
    );
    expect(headerHtml).toContain('href="#main-content"');
    expect(headerHtml).toContain('Skip to main content');
    expect(headerHtml).toContain('aria-label="Primary"');
    expect(headerHtml).toContain('aria-current="page"');

    const navItems = [{ id: 'home', label: 'Home', href: '#home' }];
    const noop = () => {};

    const adminHtml = renderToStaticMarkup(
      <AdminPanelView
        navItems={navItems}
        activeTab="reports"
        data={null}
        loading={false}
        errorMessage={null}
        statusMessage="Saved settings"
        onNavigate={noop}
        onTabChange={noop}
      />,
    );
    expect(adminHtml).toContain('<main id="main-content" tabindex="-1">');
    expect(adminHtml).toContain('role="tablist"');
    expect(adminHtml).toContain('role="status"');

    const sellerHtml = renderToStaticMarkup(
      <SellerDashboardView
        navItems={navItems}
        dashboard={null}
        loading={false}
        onNavigate={noop}
      />,
    );
    expect(sellerHtml).toContain('<main id="main-content" tabindex="-1">');

    const tailorHtml = renderToStaticMarkup(
      <TailorDashboardView
        navItems={navItems}
        dashboard={null}
        loading={false}
        onNavigate={noop}
      />,
    );
    expect(tailorHtml).toContain('<main id="main-content" tabindex="-1">');

    const cartHtml = renderToStaticMarkup(
      <CartPageView
        navItems={navItems}
        cart={{
          cart_id: null,
          items: [],
          seller_groups: [],
          distinct_item_count: 0,
          item_count: 0,
          subtotal_paise: 0,
          mrp_total_paise: 0,
          savings_paise: 0,
          has_issues: false,
          can_checkout: false,
        }}
        isSignedIn={false}
        onNavigate={noop}
        onOpenAccount={noop}
        onOpenSignIn={noop}
        onBrowseProducts={noop}
        onOpenProduct={noop}
        onUpdateQuantity={noop}
        onRemoveItem={noop}
        onClearCart={noop}
        onProceedToCheckout={noop}
      />,
    );
    expect(cartHtml).toContain('<main id="main-content" tabindex="-1">');

    const wishlistHtml = renderToStaticMarkup(
      <WishlistPageView
        navItems={navItems}
        items={[]}
        isSignedIn={false}
        cartCount={0}
        onNavigate={noop}
        onOpenAccount={noop}
        onOpenSignIn={noop}
        onBrowseProducts={noop}
        onOpenProduct={noop}
        onRemoveItem={noop}
        onAddToCart={noop}
      />,
    );
    expect(wishlistHtml).toContain('<main id="main-content" tabindex="-1">');
  });

  it('A11Y-KB-01: renders accessible dialog attributes and mobile menu disclosure controls for keyboard navigation', () => {
    const dialogHtml = renderToStaticMarkup(
      <Modal open={true} title="Packing Slip" onClose={() => {}}>
        <p>Order #101</p>
      </Modal>,
    );
    expect(dialogHtml).toContain('role="dialog"');
    expect(dialogHtml).toContain('aria-modal="true"');
    expect(dialogHtml).toContain('tabindex="-1"');
    expect(dialogHtml).toContain('aria-label="Close dialog"');

    const headerOpenHtml = renderToStaticMarkup(
      <Header
        navItems={[
          { id: 'home', label: 'Home', href: '#home' },
          { id: 'shop', label: 'Shop', href: '#shop' },
        ]}
        actionLabel="Bag (1)"
        onAction={() => {}}
        initialMenuOpen={true}
      />,
    );
    expect(headerOpenHtml).toContain('aria-expanded="true"');
    expect(headerOpenHtml).toContain('aria-controls="mobile-nav-drawer"');
    expect(headerOpenHtml).toContain('aria-label="Mobile navigation"');
  });
});
