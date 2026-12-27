import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HomePageView } from '../components/HomePage.tsx';
import { OfferBanners } from '../components/OfferBanners.tsx';
import type { HomePayload } from '../schema/home.schema.ts';

const SAMPLE_HOME: HomePayload = {
  categories: [
    {
      id: 1,
      name: 'Anarkali Suits',
      slug: 'anarkali-suits',
      product_count: 3,
      image_url: '/src/assets/images/product_ivory_anarkali_1798021844844.jpg',
    },
    {
      id: 2,
      name: 'Lehengas',
      slug: 'lehengas',
      product_count: 1,
      image_url: '/src/assets/images/product_rosewood_lehenga_1798021846325.jpg',
    },
  ],
  featured: [
    {
      id: 101,
      shop_id: 10,
      shop_name: 'Meera Thread Studio',
      category_id: 1,
      category_name: 'Anarkali Suits',
      title: 'Ivory Garden Anarkali',
      description: 'Flowing cotton-silk Anarkali.',
      price_paise: 249_000,
      mrp_paise: 299_000,
      stitching_available: true,
      primary_image_url: '/src/assets/images/product_ivory_anarkali_1798021844844.jpg',
      rating_avg: 4.8,
      rating_count: 12,
      in_stock: true,
      created_at: '2026-12-20T10:00:00.000Z',
    },
  ],
  new_arrivals: [
    {
      id: 102,
      shop_id: 11,
      shop_name: 'Gokak Loom House',
      category_id: 2,
      category_name: 'Lehengas',
      title: 'Rosewood Festive Lehenga',
      description: 'Hand-finished festive lehenga.',
      price_paise: 429_000,
      mrp_paise: 499_000,
      stitching_available: true,
      primary_image_url: '/src/assets/images/product_rosewood_lehenga_1798021846325.jpg',
      rating_avg: 4.9,
      rating_count: 7,
      in_stock: true,
      created_at: '2026-12-22T10:00:00.000Z',
    },
  ],
  offer_banners: [
    {
      id: 1,
      title: 'Festive Season Edit — Up to 20% off',
      image_url: '/src/assets/images/hero_festive_editorial_1798021845747.jpg',
      target_url: '#featured',
      is_paid: false,
      active: true,
    },
    {
      id: 2,
      title: 'Custom Stitching Studio — Made to measure',
      image_url: '/src/assets/images/product_rosewood_lehenga_1798021846325.jpg',
      target_url: '#new-arrivals',
      is_paid: true,
      active: true,
    },
  ],
};

const noop = () => undefined;

function renderHomeElement(overrides: Partial<Parameters<typeof HomePageView>[0]> = {}) {
  return (
    <HomePageView
      data={SAMPLE_HOME}
      searchInput=""
      appliedSearch=""
      selectedCategoryId={null}
      searchResults={null}
      activeNav="home"
      wishlistIds={[101]}
      cartCount={2}
      notice={null}
      selectedProduct={null}
      accountModalOpen={false}
      onSearchInputChange={noop}
      onSearchSubmit={noop}
      onSearchClear={noop}
      onSelectCategory={noop}
      onNavigate={noop}
      onToggleWishlist={noop}
      onAddToCart={noop}
      onSelectProduct={noop}
      onSetAccountModalOpen={noop}
      onDismissNotice={noop}
      {...overrides}
    />
  );
}

function renderHome(overrides: Partial<Parameters<typeof HomePageView>[0]> = {}) {
  return renderToStaticMarkup(renderHomeElement(overrides));
}

describe('Stage 14: Home page navigation & responsive layout', () => {
  it('UI-HOME-01: renders hero banner, search bar, category tiles, offer banners, featured, new arrivals, and mobile menu', () => {
    const html = renderHome({ initialMenuOpen: true });

    expect(html).toContain('STYLE THAT SPEAKS YOUR ELEGANCE');
    expect(html).toContain('role="search"');
    expect(html).toContain('id="categories"');
    expect(html).toContain('id="offers"');
    expect(html).toContain('id="featured"');
    expect(html).toContain('id="new-arrivals"');
    expect(html).toContain('id="footer"');
    expect(html).toContain('id="mobile-nav-drawer"');
    expect(html).toContain('Bag (2)');
    expect(html).toContain('Ivory Garden Anarkali');
    expect(html).toContain('Rosewood Festive Lehenga');
    expect(html).toContain('Festive Season Edit');
    expect(html).toContain('Custom Stitching Studio');
  });

  it('UI-HOME-02: resolves every in-page anchor link to a real rendered section ID', () => {
    const html = renderHome({ initialMenuOpen: true });
    const ids = new Set(Array.from(html.matchAll(/\bid="([^"]+)"/g), (m) => m[1]));
    const hashLinks = Array.from(html.matchAll(/\bhref="#([^"]+)"/g), (m) => m[1]);

    expect(hashLinks.length).toBeGreaterThan(10);
    for (const target of hashLinks) {
      expect(ids.has(target), `Missing target section id="${target}" for href="#${target}"`).toBe(
        true,
      );
    }
  });

  it('UI-HOME-03: blocks unsafe banner link protocols while allowing safe links', () => {
    const html = renderToStaticMarkup(
      <OfferBanners
        banners={[
          {
            id: 1,
            title: 'Unsafe Script Banner',
            image_url: '/src/assets/images/hero_festive_editorial_1798021845747.jpg',
            target_url: 'javascript:alert(1)',
            is_paid: false,
            active: true,
          },
          {
            id: 2,
            title: 'Safe Relative Banner',
            image_url: '/src/assets/images/hero_festive_editorial_1798021845747.jpg',
            target_url: '#featured',
            is_paid: true,
            active: true,
          },
        ]}
      />,
    );

    expect(html).not.toContain('javascript:');
    expect(html).toContain('href="#featured"');
    expect(html).toContain('Unsafe Script Banner');
  });

  it('UI-HOME-04: renders active category highlight and empty search state with clear filters control', () => {
    const filteredHtml = renderHome({
      searchInput: 'banarasi',
      appliedSearch: 'banarasi',
      selectedCategoryId: 1,
      searchResults: [],
    });

    expect(filteredHtml).toContain('aria-current="true"');
    expect(filteredHtml).toContain('No designs match your current search.');
    expect(filteredHtml).toContain('Clear filters');
    expect(filteredHtml).toContain('aria-label="Clear search"');
  });

  it('UI-HOME-05: matches responsive layout structure at phone (390px), tablet (768px), and desktop (1280px)', () => {
    const viewports = [
      { label: 'phone-390px', width: 390, menuOpen: true },
      { label: 'tablet-768px', width: 768, menuOpen: false },
      { label: 'desktop-1280px', width: 1280, menuOpen: false },
    ];

    for (const vp of viewports) {
      const wrapped = renderToStaticMarkup(
        <div data-viewport-width={vp.width} style={{ width: `${vp.width}px` }}>
          {renderHomeElement({ initialMenuOpen: vp.menuOpen })}
        </div>,
      );
      expect(wrapped).toContain('grid-cols-1');
      expect(wrapped).toContain('min-[391px]:grid-cols-2');
      expect(wrapped).toContain('md:grid-cols-3');
      expect(wrapped).toContain('lg:grid-cols-4');
      expect(wrapped).toContain('max-w-[1180px]');
      expect(wrapped).toMatchSnapshot(`home-${vp.label}`);
    }
  });
});
