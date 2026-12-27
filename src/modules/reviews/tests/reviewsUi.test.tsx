import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PublicProductDetail } from '../../catalogue/schema/product.schema.ts';
import { ProductDetailView } from '../../storefront/components/ProductDetailPage.tsx';

const NAV = [
  { id: 'home', label: 'Home', href: '#home' },
  { id: 'products', label: 'Shop', href: '#products' },
  { id: 'cart', label: 'Cart', href: '#cart' },
  { id: 'account', label: 'Account', href: '#account' },
];

const TS = '2026-12-23T10:00:00.000Z';

const PRODUCT_WITH_REVIEWS: PublicProductDetail = {
  id: 1,
  shop_id: 10,
  category_id: 1,
  title: 'Kanjivaram Silk Kurti',
  description: 'Handcrafted pure silk kurti with zari accents.',
  price_paise: 249_000,
  mrp_paise: 299_000,
  gst_percent: 5,
  stitching_available: true,
  status: 'active',
  created_at: TS,
  updated_at: TS,
  category: { id: 1, name: 'Kurtis', slug: 'kurtis' },
  shop: { id: 10, name: 'Silk Looms Atelier', city: 'Gokak' },
  seller: { id: 5, legal_name: 'Silk Looms Atelier' },
  rating_avg: 4.8,
  rating_count: 2,
  reviews: [
    {
      id: 101,
      rating: 5,
      comment: 'Exquisite silk texture and perfect fit!',
      reviewer_name: 'Ananya Rao',
      created_at: TS,
      verified_buyer: true,
      abuse_reported: false,
    },
    {
      id: 102,
      rating: 4,
      comment: 'Vibrant color and prompt delivery.',
      reviewer_name: 'Meera Desai',
      created_at: TS,
      verified_buyer: true,
      abuse_reported: false,
    },
  ],
  delivery_estimate: {
    min_days: 2,
    max_days: 4,
    label: 'Estimated delivery in 2–4 business days',
    note: 'Ready-to-wear estimate.',
  },
  images: [],
  variants: [
    {
      id: 1,
      product_id: 1,
      size: 'M',
      colour: 'Maroon',
      sku: 'SILK-M-MAR',
      stock: 5,
      created_at: TS,
      updated_at: TS,
    },
  ],
};

const PRODUCT_NO_REVIEWS: PublicProductDetail = {
  ...PRODUCT_WITH_REVIEWS,
  id: 2,
  rating_avg: null,
  rating_count: 0,
  reviews: [],
};

const noop = () => {};

describe('Stage 29: Reviews and ratings UI (CUS-14, DB 6)', () => {
  it('UI-REV-01: renders rating breakdown, distribution bars, verified reviews, and abuse reporting button', () => {
    const html = renderToStaticMarkup(
      <ProductDetailView
        navItems={NAV}
        product={PRODUCT_WITH_REVIEWS}
        cartCount={0}
        wishlisted={false}
        selectedImageIndex={0}
        selectedColour="Maroon"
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

    // Section title and counts
    expect(html).toContain('Customer reviews');
    expect(html).toContain('4.8');
    expect(html).toContain('Based on 2 customer reviews');
    expect(html).toContain('Verified purchases only · One review per buyer');

    // Rating distribution
    expect(html).toContain('5 star');
    expect(html).toContain('4 star');
    expect(html).toContain('3 star');
    expect(html).toContain('2 star');
    expect(html).toContain('1 star');

    // Individual reviews
    expect(html).toContain('Ananya Rao');
    expect(html).toContain('Exquisite silk texture and perfect fit!');
    expect(html).toContain('✓ Verified Buyer');
    expect(html).toContain('Report abuse');

    expect(html).toContain('Meera Desai');
    expect(html).toContain('Vibrant color and prompt delivery.');
  });

  it('UI-REV-02: renders review submission form with star rating picker and comment input for authenticated buyer', () => {
    const session = {
      accessToken: 'sample-buyer-token',
      user: { id: 2, name: 'Ananya Rao' },
    };

    const html = renderToStaticMarkup(
      <ProductDetailView
        navItems={NAV}
        product={PRODUCT_WITH_REVIEWS}
        cartCount={1}
        wishlisted={false}
        selectedImageIndex={0}
        selectedColour="Maroon"
        selectedSize="M"
        session={session}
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

    expect(html).toContain('Write a review');
    expect(html).toContain('Rating:');
    expect(html).toContain('Review rating');
    expect(html).toContain('5 / 5');
    expect(html).toContain('Review comments:');
    expect(html).toContain('Tell us about the fabric quality');
    expect(html).toContain('Submit review');
  });

  it('UI-REV-03: displays prompt to sign in for unauthenticated guests wishing to write a review', () => {
    const html = renderToStaticMarkup(
      <ProductDetailView
        navItems={NAV}
        product={PRODUCT_WITH_REVIEWS}
        cartCount={0}
        wishlisted={false}
        selectedImageIndex={0}
        selectedColour="Maroon"
        selectedSize="M"
        session={null}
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

    expect(html).toContain('Write a review');
    expect(html).toContain('Purchased this piece? Login to share your verified review.');
    expect(html).toContain('Login to review');
  });

  it('UI-REV-04: renders empty state when product has no reviews yet', () => {
    const html = renderToStaticMarkup(
      <ProductDetailView
        navItems={NAV}
        product={PRODUCT_NO_REVIEWS}
        cartCount={0}
        wishlisted={false}
        selectedImageIndex={0}
        selectedColour="Maroon"
        selectedSize="M"
        session={null}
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

    expect(html).toContain('Customer reviews');
    expect(html).toContain('No customer reviews yet for this design.');
  });
});
