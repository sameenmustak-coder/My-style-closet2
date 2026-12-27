import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PublicProductDetail } from '../../catalogue/schema/product.schema.ts';
import { ProductDetailView } from '../components/ProductDetailPage.tsx';
import { ProductListingView } from '../components/ProductListingPage.tsx';

const NAV_ITEMS = [
  { id: 'home', label: 'Home', href: '#home' },
  { id: 'products', label: 'Shop', href: '#products' },
  { id: 'studio', label: 'Custom Studio', href: '#studio' },
];

const DETAIL_SAMPLE: PublicProductDetail = {
  id: 1,
  shop_id: 10,
  category_id: 1,
  title: 'Ivory Garden Anarkali',
  description: 'Flowing cotton-silk Anarkali with delicate tonal floral embroidery.',
  price_paise: 249_000,
  mrp_paise: 299_000,
  gst_percent: 5,
  stitching_available: true,
  status: 'active',
  created_at: '2026-12-20T10:00:00.000Z',
  updated_at: '2026-12-20T10:00:00.000Z',
  category: { id: 1, name: 'Anarkali Suits', slug: 'anarkali-suits' },
  shop: { id: 10, name: 'Meera Thread Studio', city: 'Gokak' },
  seller: { id: 5, legal_name: 'Meera Thread Studio' },
  rating_avg: 4.8,
  rating_count: 1,
  reviews: [
    {
      id: 1,
      rating: 5,
      comment: 'Soft fabric and lovely drape.',
      reviewer_name: 'Ananya Rao',
      created_at: '2026-12-21T08:00:00.000Z',
    },
  ],
  delivery_estimate: {
    min_days: 2,
    max_days: 4,
    label: 'Estimated delivery in 2–4 business days',
    note: 'Ready-to-wear estimate. Custom stitching timelines are confirmed by your tailor.',
  },
  images: [
    {
      id: 1,
      product_id: 1,
      url: '/src/assets/images/product_ivory_anarkali_1798021844844.jpg',
      position: 0,
      created_at: '2026-12-20T10:00:00.000Z',
      updated_at: '2026-12-20T10:00:00.000Z',
    },
    {
      id: 2,
      product_id: 1,
      url: '/src/assets/images/hero_festive_editorial_1798021845747.jpg',
      position: 1,
      created_at: '2026-12-20T10:00:00.000Z',
      updated_at: '2026-12-20T10:00:00.000Z',
    },
  ],
  variants: [
    {
      id: 11,
      product_id: 1,
      size: 'M',
      colour: 'Ivory',
      sku: 'IV-M',
      stock: 10,
      created_at: '2026-12-20T10:00:00.000Z',
      updated_at: '2026-12-20T10:00:00.000Z',
    },
    {
      id: 12,
      product_id: 1,
      size: 'L',
      colour: 'Ivory',
      sku: 'IV-L',
      stock: 2,
      created_at: '2026-12-20T10:00:00.000Z',
      updated_at: '2026-12-20T10:00:00.000Z',
    },
    {
      id: 13,
      product_id: 1,
      size: 'XL',
      colour: 'Ivory',
      sku: 'IV-XL',
      stock: 0,
      created_at: '2026-12-20T10:00:00.000Z',
      updated_at: '2026-12-20T10:00:00.000Z',
    },
  ],
};

const noop = () => undefined;

describe('Stage 15: Product listing & detail UI views (CUS-03, CUS-04, CUS-05)', () => {
  it('UI-PLP-01: renders filters, sort dropdown, product grid, and pagination controls', () => {
    const html = renderToStaticMarkup(
      <ProductListingView
        navItems={NAV_ITEMS}
        products={[
          {
            id: 1,
            shop_id: 10,
            shop_name: 'Meera Thread Studio',
            category_id: 1,
            category_name: 'Anarkali Suits',
            title: 'Ivory Garden Anarkali',
            description: 'Festive anarkali',
            price_paise: 249_000,
            mrp_paise: 299_000,
            stitching_available: true,
            primary_image_url: '/src/assets/images/product_ivory_anarkali_1798021844844.jpg',
            rating_avg: 4.8,
            rating_count: 1,
            in_stock: true,
            created_at: '2026-12-20T10:00:00.000Z',
          },
        ]}
        meta={{
          page: 1,
          limit: 12,
          total: 24,
          totalPages: 2,
          hasNext: true,
          hasPrev: false,
        }}
        categories={[{ id: 1, name: 'Anarkali Suits', slug: 'anarkali-suits' }]}
        availableSizes={['S', 'M', 'L', 'XL']}
        availableColours={['Ivory', 'Burgundy']}
        filters={{
          q: 'anarkali',
          categoryId: 1,
          minPriceRupees: '1000',
          maxPriceRupees: '3000',
          size: 'M',
          colour: 'Ivory',
          stitchingOnly: true,
          sort: 'price_asc',
          page: 1,
        }}
        cartCount={1}
        wishlistIds={[1]}
        initialFiltersOpen
        onNavigate={noop}
        onOpenAccount={noop}
        onFilterChange={noop}
        onApplySearch={noop}
        onClearFilters={noop}
        onOpenProduct={noop}
        onToggleWishlist={noop}
        onAddToCart={noop}
      />,
    );

    expect(html).toContain('Shop collections');
    expect(html).toContain('24 designs found');
    expect(html).toContain('Sort by');
    expect(html).toContain('Price: Low to High');
    expect(html).toContain('id="filter-category"');
    expect(html).toContain('id="filter-min-price"');
    expect(html).toContain('id="filter-max-price"');
    expect(html).toContain('id="filter-size"');
    expect(html).toContain('id="filter-colour"');
    expect(html).toContain('Clear all');
    expect(html).toContain('Ivory Garden Anarkali');
    expect(html).toContain('Page 1 of 2');
    expect(html).toContain('aria-label="Pagination"');
  });

  it('UI-PLP-02: renders clean empty state when no products match filters', () => {
    const html = renderToStaticMarkup(
      <ProductListingView
        navItems={NAV_ITEMS}
        products={[]}
        meta={{ page: 1, limit: 12, total: 0, totalPages: 0, hasNext: false, hasPrev: false }}
        categories={[]}
        availableSizes={[]}
        availableColours={[]}
        filters={{
          q: 'nonexistent',
          categoryId: null,
          minPriceRupees: '',
          maxPriceRupees: '',
          size: '',
          colour: '',
          stitchingOnly: false,
          sort: 'newest',
          page: 1,
        }}
        cartCount={0}
        wishlistIds={[]}
        onNavigate={noop}
        onOpenAccount={noop}
        onFilterChange={noop}
        onApplySearch={noop}
        onClearFilters={noop}
        onOpenProduct={noop}
        onToggleWishlist={noop}
        onAddToCart={noop}
      />,
    );

    expect(html).toContain('No designs match your selected filters.');
    expect(html).toContain('Clear all filters');
  });

  it('UI-PDP-01: renders gallery, size picker, stock status, seller, rating, reviews, delivery estimate, and stitching button', () => {
    const html = renderToStaticMarkup(
      <ProductDetailView
        navItems={NAV_ITEMS}
        product={DETAIL_SAMPLE}
        cartCount={0}
        wishlisted
        selectedImageIndex={0}
        selectedColour="Ivory"
        selectedSize="L"
        onSelectImage={noop}
        onSelectColour={noop}
        onSelectSize={noop}
        onNavigate={noop}
        onBackToListing={noop}
        onOpenAccount={noop}
        onToggleWishlist={noop}
        onAddToCart={noop}
        onRequestStitching={noop}
      />,
    );

    expect(html).toContain('Ivory Garden Anarkali');
    expect(html).toContain('aria-label="Product photo gallery"');
    expect(html).toContain('View image 1 of 2');
    expect(html).toContain('View image 2 of 2');
    expect(html).toContain('₹2,490');
    expect(html).toContain('₹2,990');
    expect(html).toContain('17% off');
    expect(html).toContain('Inclusive of 5% GST');
    expect(html).toContain('Low stock — only 2 left');
    expect(html).toContain('disabled=""');
    expect(html).toContain('Sold by Meera Thread Studio');
    expect(html).toContain('Estimated delivery in 2–4 business days');
    expect(html).toContain('4.8');
    expect(html).toContain('Ananya Rao');
    expect(html).toContain('Soft fabric and lovely drape.');
    expect(html).toContain('Request custom stitching');
  });

  it('UI-PDP-02: hides custom stitching button when disabled and shows out-of-stock state cleanly', () => {
    const noStitchProduct: PublicProductDetail = {
      ...DETAIL_SAMPLE,
      stitching_available: false,
      images: [],
      reviews: [],
      rating_avg: null,
      rating_count: 0,
      variants: DETAIL_SAMPLE.variants.map((v) => ({ ...v, stock: 0 })),
    };

    const html = renderToStaticMarkup(
      <ProductDetailView
        navItems={NAV_ITEMS}
        product={noStitchProduct}
        cartCount={0}
        wishlisted={false}
        selectedImageIndex={0}
        selectedColour="Ivory"
        selectedSize="M"
        onSelectImage={noop}
        onSelectColour={noop}
        onSelectSize={noop}
        onNavigate={noop}
        onBackToListing={noop}
        onOpenAccount={noop}
        onToggleWishlist={noop}
        onAddToCart={noop}
        onRequestStitching={noop}
      />,
    );

    expect(html).not.toContain('Request custom stitching');
    expect(html).toContain('Photo coming soon');
    expect(html).toContain('Currently out of stock');
    expect(html).toContain('No reviews yet');
    expect(html).toContain('No customer reviews yet for this design.');
  });
});
