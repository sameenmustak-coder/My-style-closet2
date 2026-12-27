import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WishlistPageView } from '../components/WishlistPage.tsx';
import type { WishlistItemView } from '../schema/wishlist.schema.ts';

const NAV_ITEMS = [
  { id: 'home', label: 'Home', href: '#home' },
  { id: 'products', label: 'Shop', href: '#products' },
  { id: 'wishlist', label: 'Wishlist', href: '#wishlist' },
  { id: 'account', label: 'Account', href: '#account' },
];

const noop = () => undefined;

const ITEMS: WishlistItemView[] = [
  {
    id: 1,
    product_id: 101,
    added_at: '2026-12-23T00:00:00.000Z',
    available: true,
    unavailable_reason: null,
    in_stock: true,
    title: 'Ivory Garden Anarkali',
    shop_name: 'Meera Thread Studio',
    price_paise: 249_000,
    mrp_paise: 299_000,
    primary_image_url: '/api/v1/media/ivory.jpg',
    stitching_available: true,
  },
  {
    id: 2,
    product_id: 102,
    added_at: '2026-12-23T00:01:00.000Z',
    available: true,
    unavailable_reason: null,
    in_stock: false,
    title: 'Sage Cotton Kurti',
    shop_name: 'Gokak Loom House',
    price_paise: 99_900,
    mrp_paise: 99_900,
    primary_image_url: 'javascript:alert(1)',
    stitching_available: false,
  },
  {
    id: 3,
    product_id: 103,
    added_at: '2026-12-23T00:02:00.000Z',
    available: false,
    unavailable_reason: 'hidden',
    in_stock: false,
    title: 'Rosewood Festive Lehenga',
    shop_name: 'Meera Thread Studio',
    price_paise: 429_000,
    mrp_paise: 499_000,
    primary_image_url: null,
    stitching_available: false,
  },
  {
    id: 4,
    product_id: 104,
    added_at: '2026-12-23T00:03:00.000Z',
    available: false,
    unavailable_reason: 'removed',
    in_stock: false,
    title: 'Unavailable product',
    shop_name: null,
    price_paise: null,
    mrp_paise: null,
    primary_image_url: null,
    stitching_available: false,
  },
  {
    id: 5,
    product_id: 105,
    added_at: '2026-12-23T00:04:00.000Z',
    available: false,
    unavailable_reason: 'seller_unavailable',
    in_stock: false,
    title: 'Marigold Silk Blouse',
    shop_name: 'Paused Boutique',
    price_paise: 149_000,
    mrp_paise: 179_000,
    primary_image_url: null,
    stitching_available: false,
  },
];

describe('Stage 17: Wishlist page UI views (CUS-06)', () => {
  it('UI-WISH-01: renders available, out-of-stock, hidden, seller-unavailable, and removed items clearly and blocks unsafe URLs', () => {
    const html = renderToStaticMarkup(
      <WishlistPageView
        navItems={NAV_ITEMS}
        items={ITEMS}
        isSignedIn
        cartCount={1}
        onNavigate={noop}
        onOpenAccount={noop}
        onOpenSignIn={noop}
        onBrowseProducts={noop}
        onOpenProduct={noop}
        onRemoveItem={noop}
        onAddToCart={noop}
      />,
    );

    expect(html).toContain('Your wishlist');
    expect(html).toContain('5 saved pieces');
    expect(html).toContain('Ivory Garden Anarkali');
    expect(html).toContain('Custom stitching available');
    expect(html).toContain('Currently out of stock');
    expect(html).toContain('Unavailable');
    expect(html).toContain('This product is currently unavailable.');
    expect(html).toContain('This product is no longer available.');
    expect(html).toContain('This shop is currently unavailable.');
    expect(html).toContain('data-available="true"');
    expect(html).toContain('data-available="false"');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('Remove Unavailable product from wishlist');
  });

  it('UI-WISH-02: renders signed-out prompt, loading state, error alert, and empty wishlist state', () => {
    const signedOutHtml = renderToStaticMarkup(
      <WishlistPageView
        navItems={NAV_ITEMS}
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
    expect(signedOutHtml).toContain('Login to view your wishlist');

    const emptyHtml = renderToStaticMarkup(
      <WishlistPageView
        navItems={NAV_ITEMS}
        items={[]}
        isSignedIn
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
    expect(emptyHtml).toContain('Your wishlist is empty');
    expect(emptyHtml).toContain('Browse designs');

    const loadingHtml = renderToStaticMarkup(
      <WishlistPageView
        navItems={NAV_ITEMS}
        items={[]}
        isSignedIn
        loading
        error="Temporary error"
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
    expect(loadingHtml).toContain('Loading your saved pieces...');
    expect(loadingHtml).toContain('Temporary error');
    expect(loadingHtml).toContain('role="alert"');
  });
});
