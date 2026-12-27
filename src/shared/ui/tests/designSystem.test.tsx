import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  Button,
  Container,
  DESIGN_TOKENS,
  Footer,
  FormField,
  Header,
  Modal,
  ProductCard,
  ResponsiveGrid,
  SelectInput,
  TextArea,
  TextInput,
  formatPaise,
} from '../index.ts';

const NAV_ITEMS = [
  { id: 'home', label: 'Home', href: '#home' },
  { id: 'shop', label: 'Shop', href: '#shop' },
  { id: 'tailors', label: 'Tailors', href: '#tailors' },
  { id: 'sellers', label: 'Sellers', href: '#sellers' },
];

const SAMPLE_PRODUCTS = [
  {
    id: 1,
    title: 'Ivory Garden Anarkali',
    shopName: 'Kala Heritage',
    pricePaise: 249000,
    mrpPaise: 299000,
    ratingLabel: '4.8',
    imageUrl: '/src/assets/images/product_ivory_anarkali_1798021844844.jpg',
    stitchingAvailable: true,
    wishlisted: true,
  },
  {
    id: 2,
    title: 'Rosewood Festive Lehenga',
    shopName: 'Shree Looms',
    pricePaise: 485000,
    ratingLabel: '4.9',
    imageUrl: null,
    stitchingAvailable: false,
    wishlisted: false,
  },
];

const noop = () => undefined;

function renderViewportShell(widthPx: number) {
  return renderToStaticMarkup(
    <div data-viewport-width={widthPx} style={{ width: `${widthPx}px` }}>
      <Header
        navItems={NAV_ITEMS}
        activeNavId="shop"
        actionLabel="Bag (1)"
        onAction={noop}
        initialMenuOpen={widthPx <= DESIGN_TOKENS.breakpoints.phoneSmall}
      />
      <main>
        <Container className="py-8">
          <ResponsiveGrid columns={4} testId="catalogue-grid">
            {SAMPLE_PRODUCTS.map((product) => (
              <ProductCard
                key={product.id}
                {...product}
                onToggleWishlist={noop}
                onViewDetails={noop}
                onAddToCart={noop}
                onBuyNow={noop}
              />
            ))}
          </ResponsiveGrid>
        </Container>
      </main>
      <Footer
        links={[
          { label: 'Shop', href: '#shop' },
          { label: 'Tailors', href: '#tailors' },
          { label: 'Become a Seller', href: '#sellers' },
        ]}
      />
    </div>,
  );
}

describe('Stage 13: Frontend design system', () => {
  it('UNIT-DS-01: keeps design tokens aligned with the HTML prototype and formats paise accurately', () => {
    expect(DESIGN_TOKENS.colors.wine).toBe('#722f37');
    expect(DESIGN_TOKENS.colors.deep).toBe('#4a292f');
    expect(DESIGN_TOKENS.colors.sage).toBe('#87977b');
    expect(DESIGN_TOKENS.colors.sageLight).toBe('#e6e9de');
    expect(DESIGN_TOKENS.colors.cream).toBe('#fff8f0');
    expect(DESIGN_TOKENS.colors.canvas).toBe('#fff8f0');
    expect(DESIGN_TOKENS.colors.surface).toBe('#ffffff');
    expect(DESIGN_TOKENS.colors.modal).toBe('#fff8f0');
    expect(DESIGN_TOKENS.colors.footer).toBe('#4a292f');
    expect(DESIGN_TOKENS.colors.ink).toBe('#4a292f');
    expect(DESIGN_TOKENS.colors.line).toBe('#e5ddd3');
    expect(DESIGN_TOKENS.fonts.display).toContain('Playfair Display');
    expect(DESIGN_TOKENS.fonts.body).toContain('Poppins');
    expect(DESIGN_TOKENS.breakpoints).toEqual({
      phoneSmall: 390,
      phone: 680,
      tablet: 900,
      desktop: 1180,
    });

    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    expect(css).toContain('--color-wine: #722f37');
    expect(css).toContain('--color-deep: #4a292f');
    expect(css).toContain('--color-canvas: #fff8f0');
    expect(css).toContain('--color-footer: #4a292f');
    expect(css).toContain("--font-display: 'Playfair Display'");
    expect(css).toContain("--font-sans: 'Poppins'");
    expect(css).toContain('prefers-reduced-motion: reduce');

    expect(formatPaise(249000)).toBe('₹2,490');
    expect(formatPaise(19950)).toBe('₹199.50');
    expect(formatPaise(0)).toBe('₹0');
  });

  it('UI-DS-01: renders Header desktop bar and mobile drawer snapshots', () => {
    const desktopHtml = renderToStaticMarkup(
      <Header navItems={NAV_ITEMS} activeNavId="shop" actionLabel="Sign in" onAction={noop} />,
    );
    expect(desktopHtml).toContain('aria-current="page"');
    expect(desktopHtml).toContain('aria-expanded="false"');
    expect(desktopHtml).not.toContain('id="mobile-nav-drawer"');
    expect(desktopHtml).toMatchSnapshot('header-desktop-closed');

    const mobileOpenHtml = renderToStaticMarkup(
      <Header
        navItems={NAV_ITEMS}
        activeNavId="home"
        actionLabel="Bag (2)"
        onAction={noop}
        initialMenuOpen
      />,
    );
    expect(mobileOpenHtml).toContain('aria-expanded="true"');
    expect(mobileOpenHtml).toContain('id="mobile-nav-drawer"');
    expect(mobileOpenHtml).toMatchSnapshot('header-mobile-open');
  });

  it('UI-DS-02: renders Footer snapshot with links and copyright', () => {
    const html = renderToStaticMarkup(
      <Footer
        links={[
          { label: 'Shop', href: '#shop' },
          { label: 'Custom Studio', href: '#studio' },
          { label: 'Support', href: '#support' },
        ]}
        copyrightYear={2026}
      />,
    );
    expect(html).toContain('My Style Closet');
    expect(html).toContain('bg-footer');
    expect(html).toContain('© 2026 My Style Closet. All rights reserved.');
    expect(html).toMatchSnapshot('footer');
  });

  it('UI-DS-03: renders ProductCard snapshots with photo and missing-photo fallback', () => {
    const withPhotoHtml = renderToStaticMarkup(
      <ProductCard
        {...SAMPLE_PRODUCTS[0]}
        onToggleWishlist={noop}
        onViewDetails={noop}
        onAddToCart={noop}
        onBuyNow={noop}
      />,
    );
    expect(withPhotoHtml).toContain('₹2,490');
    expect(withPhotoHtml).toContain('₹2,990');
    expect(withPhotoHtml).toContain('Custom stitching available');
    expect(withPhotoHtml).toContain('aria-pressed="true"');
    expect(withPhotoHtml).toContain('referrerPolicy="no-referrer"');
    expect(withPhotoHtml).toMatchSnapshot('product-card-with-photo');

    const fallbackHtml = renderToStaticMarkup(
      <ProductCard
        {...SAMPLE_PRODUCTS[1]}
        onToggleWishlist={noop}
        onViewDetails={noop}
        onAddToCart={noop}
      />,
    );
    expect(fallbackHtml).toContain('Photo coming soon');
    expect(fallbackHtml).toContain('aria-pressed="false"');
    expect(fallbackHtml).not.toContain('Buy now');
    expect(fallbackHtml).toMatchSnapshot('product-card-fallback');
  });

  it('UI-DS-04: renders Button variants and FormFields snapshots', () => {
    const buttonsHtml = renderToStaticMarkup(
      <div>
        <Button variant="primary">Primary</Button>
        <Button variant="outline">Outline</Button>
        <Button variant="soft">Soft</Button>
        <Button variant="danger" size="sm">
          Delete
        </Button>
        <Button variant="light" fullWidth disabled>
          Unavailable
        </Button>
      </div>,
    );
    expect(buttonsHtml).toContain('bg-wine');
    expect(buttonsHtml).toContain('border-wine');
    expect(buttonsHtml).toContain('bg-sage-light');
    expect(buttonsHtml).toContain('bg-danger');
    expect(buttonsHtml).toContain('bg-cream');
    expect(buttonsHtml).toContain('w-full');
    expect(buttonsHtml).toContain('disabled=""');
    expect(buttonsHtml).toMatchSnapshot('button-variants');

    const formHtml = renderToStaticMarkup(
      <form>
        <FormField label="Full name" htmlFor="name" required hint="As shown on delivery label">
          <TextInput id="name" placeholder="Ananya Rao" />
        </FormField>
        <FormField label="Category" htmlFor="cat" error="Please choose a category">
          <SelectInput id="cat" defaultValue="anarkali">
            <option value="anarkali">Anarkali</option>
            <option value="lehenga">Lehenga</option>
          </SelectInput>
        </FormField>
        <FormField label="Notes" htmlFor="notes">
          <TextArea id="notes" placeholder="Optional fit preferences" />
        </FormField>
      </form>,
    );
    expect(formHtml).toContain('role="alert"');
    expect(formHtml).toContain('Please choose a category');
    expect(formHtml).toContain('As shown on delivery label');
    expect(formHtml).toMatchSnapshot('form-fields');
  });

  it('UI-DS-05: renders Modal open and closed snapshots', () => {
    const closedHtml = renderToStaticMarkup(
      <Modal open={false} title="Hidden" onClose={noop}>
        <p>Body</p>
      </Modal>,
    );
    expect(closedHtml).toBe('');

    const openHtml = renderToStaticMarkup(
      <Modal
        open
        title="Ivory Garden Anarkali"
        onClose={noop}
        footer={<Button variant="outline">Close</Button>}
      >
        <p>Tailored silk-blend anarkali from Kala Heritage.</p>
      </Modal>,
    );
    expect(openHtml).toContain('role="dialog"');
    expect(openHtml).toContain('aria-modal="true"');
    expect(openHtml).toContain('aria-label="Close dialog"');
    expect(openHtml).toMatchSnapshot('modal-open');
  });

  it('UI-DS-06: matches responsive layout snapshots at phone (390px), tablet (768px), and desktop (1280px)', () => {
    const viewports = [
      { label: 'phone-390px', width: 390 },
      { label: 'tablet-768px', width: 768 },
      { label: 'desktop-1280px', width: 1280 },
    ];

    for (const vp of viewports) {
      const html = renderViewportShell(vp.width);
      expect(html).toContain('grid-cols-1');
      expect(html).toContain('min-[391px]:grid-cols-2');
      expect(html).toContain('md:grid-cols-3');
      expect(html).toContain('lg:grid-cols-4');
      expect(html).toContain('max-w-[1180px]');
      expect(html).toMatchSnapshot(`responsive-shell-${vp.label}`);
    }
  });
});
