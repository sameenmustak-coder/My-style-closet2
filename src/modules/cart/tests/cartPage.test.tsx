import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CartPageView, EMPTY_CART_VIEW } from '../components/CartPage.tsx';
import type { CartView } from '../schema/cart.schema.ts';

const NAV_ITEMS = [
  { id: 'home', label: 'Home', href: '#home' },
  { id: 'products', label: 'Shop', href: '#products' },
  { id: 'cart', label: 'Cart', href: '#cart' },
  { id: 'account', label: 'Account', href: '#account' },
];

const noop = () => undefined;

const SAMPLE_CART: CartView = {
  cart_id: 1,
  distinct_item_count: 3,
  item_count: 5,
  subtotal_paise: 747_000,
  mrp_total_paise: 897_000,
  savings_paise: 150_000,
  has_issues: true,
  can_checkout: false,
  items: [],
  seller_groups: [
    {
      shop_id: 10,
      shop_name: 'Meera Thread Studio',
      subtotal_paise: 747_000,
      items: [
        {
          id: 1,
          variant_id: 101,
          product_id: 1,
          shop_id: 10,
          shop_name: 'Meera Thread Studio',
          title: 'Ivory Garden Anarkali',
          size: 'M',
          colour: 'Ivory',
          sku: 'SKU-1',
          quantity: 3,
          current_stock: 2,
          unit_price_paise: 249_000,
          mrp_paise: 299_000,
          line_total_paise: 747_000,
          primary_image_url: '/api/v1/media/ivory.jpg',
          stitching_available: true,
          available: true,
          exceeds_stock: true,
          issue: 'insufficient_stock',
        },
      ],
    },
    {
      shop_id: 20,
      shop_name: 'Gokak Loom House',
      subtotal_paise: 0,
      items: [
        {
          id: 2,
          variant_id: 202,
          product_id: 2,
          shop_id: 20,
          shop_name: 'Gokak Loom House',
          title: 'Rosewood Festive Lehenga',
          size: 'L',
          colour: 'Rosewood',
          sku: 'SKU-2',
          quantity: 1,
          current_stock: 0,
          unit_price_paise: 429_000,
          mrp_paise: 499_000,
          line_total_paise: null,
          primary_image_url: 'javascript:alert(1)',
          stitching_available: false,
          available: true,
          exceeds_stock: true,
          issue: 'out_of_stock',
        },
      ],
    },
    {
      shop_id: null,
      shop_name: 'Unavailable items',
      subtotal_paise: 0,
      items: [
        {
          id: 3,
          variant_id: 303,
          product_id: null,
          shop_id: null,
          shop_name: null,
          title: 'Unavailable product',
          size: null,
          colour: null,
          sku: null,
          quantity: 1,
          current_stock: 0,
          unit_price_paise: null,
          mrp_paise: null,
          line_total_paise: null,
          primary_image_url: null,
          stitching_available: false,
          available: false,
          exceeds_stock: true,
          issue: 'removed',
        },
      ],
    },
  ],
};

describe('Stage 18: Cart page UI views (CUS-06)', () => {
  it('UI-CART-01: renders multi-seller groups, stock warnings, quick update action, blocked checkout, and blocks unsafe URLs', () => {
    const html = renderToStaticMarkup(
      <CartPageView
        navItems={NAV_ITEMS}
        cart={{
          ...SAMPLE_CART,
          items: SAMPLE_CART.seller_groups.flatMap((g) => g.items),
        }}
        isSignedIn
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

    expect(html).toContain('Meera Thread Studio');
    expect(html).toContain('Gokak Loom House');
    expect(html).toContain('Ivory Garden Anarkali');
    expect(html).toContain('Only 2 left in stock. Reduce quantity to continue.');
    expect(html).toContain('Update to 2');
    expect(html).toContain('Out of stock. Remove this item to continue to checkout.');
    expect(html).toContain('This product is no longer available. Remove it to continue.');
    expect(html).toContain('Resolve cart issues to checkout');
    expect(html).toContain('Order summary');
    expect(html).toContain('Savings vs MRP');
    expect(html).toContain('5 items across 3 shops');
    expect(html).not.toContain('javascript:');
  });

  it('UI-CART-02: renders signed-out prompt, loading state, error alert, and empty cart state', () => {
    const signedOutHtml = renderToStaticMarkup(
      <CartPageView
        navItems={NAV_ITEMS}
        cart={EMPTY_CART_VIEW}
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
    expect(signedOutHtml).toContain('Login to view your cart');

    const emptyHtml = renderToStaticMarkup(
      <CartPageView
        navItems={NAV_ITEMS}
        cart={EMPTY_CART_VIEW}
        isSignedIn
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
    expect(emptyHtml).toContain('Your cart is empty');
    expect(emptyHtml).toContain('Browse designs');

    const loadingHtml = renderToStaticMarkup(
      <CartPageView
        navItems={NAV_ITEMS}
        cart={EMPTY_CART_VIEW}
        isSignedIn
        loading
        error="Unable to refresh cart"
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
    expect(loadingHtml).toContain('Loading your shopping bag...');
    expect(loadingHtml).toContain('Unable to refresh cart');
    expect(loadingHtml).toContain('role="alert"');
  });
});
