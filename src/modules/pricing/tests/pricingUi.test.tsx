import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CartPageView } from '../../cart/components/CartPage.tsx';
import type { CartView } from '../../cart/schema/cart.schema.ts';
import { DEFAULT_PRICING_SETTINGS, type PriceCalculationResult } from '../schema/pricing.schema.ts';

const SAMPLE_CART: CartView = {
  cart_id: 1,
  items: [
    {
      id: 1,
      variant_id: 10,
      product_id: 1,
      shop_id: 1,
      shop_name: 'Gokak Threads',
      title: 'Cotton Anarkali Kurti',
      size: 'M',
      colour: 'Sage',
      sku: 'GOK-M-SAG',
      primary_image_url: '/api/v1/media/kurti.jpg',
      quantity: 1,
      unit_price_paise: 80_000,
      mrp_paise: 100_000,
      line_total_paise: 80_000,
      current_stock: 4,
      stitching_available: false,
      available: true,
      exceeds_stock: false,
      issue: null,
    },
  ],
  seller_groups: [
    {
      shop_id: 1,
      shop_name: 'Gokak Threads',
      subtotal_paise: 80_000,
      items: [
        {
          id: 1,
          variant_id: 10,
          product_id: 1,
          shop_id: 1,
          shop_name: 'Gokak Threads',
          title: 'Cotton Anarkali Kurti',
          size: 'M',
          colour: 'Sage',
          sku: 'GOK-M-SAG',
          primary_image_url: '/api/v1/media/kurti.jpg',
          quantity: 1,
          unit_price_paise: 80_000,
          mrp_paise: 100_000,
          line_total_paise: 80_000,
          current_stock: 4,
          stitching_available: false,
          available: true,
          exceeds_stock: false,
          issue: null,
        },
      ],
    },
  ],
  distinct_item_count: 1,
  item_count: 1,
  subtotal_paise: 80_000,
  mrp_total_paise: 100_000,
  savings_paise: 20_000,
  has_issues: false,
  can_checkout: true,
};

const noop = () => undefined;

describe('Stage 20: Order summary tax, delivery, and total UI', () => {
  it('UI-PRC-01: displays delivery charge, per-item GST, coupon discount, and exact order total', () => {
    const breakdown: PriceCalculationResult = {
      items: [
        {
          product_id: 1,
          shop_id: 1,
          category_id: 1,
          title: 'Cotton Anarkali Kurti',
          quantity: 1,
          unit_price_paise: 80_000,
          line_subtotal_paise: 80_000,
          allocated_discount_paise: 8_000,
          taxable_paise: 72_000,
          gst_percent: 5,
          tax_paise: 3_600,
          line_total_with_tax_paise: 75_600,
        },
      ],
      subtotal_paise: 80_000,
      discount_paise: 8_000,
      base_delivery_paise: 4_900,
      delivery_discount_paise: 0,
      delivery_paise: 4_900,
      stitching_paise: 0,
      stitching_discount_paise: 0,
      final_stitching_paise: 0,
      tax_paise: 3_600,
      total_paise: 80_500,
      cod_allowed: true,
      applied_offer: {
        coupon_id: 1,
        code: 'SAVE10',
        type: 'percent',
        value: 10,
        value_kind: 'percent',
        is_automatic: false,
        funded_by: 'platform',
        funded_shop_id: null,
        discount_paise: 8_000,
        order_discount_paise: 8_000,
        delivery_discount_paise: 0,
        stitching_discount_paise: 0,
        description: null,
      },
      rejected_coupon: null,
      funded_by: 'platform',
      funded_shop_id: null,
      offer_type: 'percent',
      rates: DEFAULT_PRICING_SETTINGS,
    };

    const html = renderToStaticMarkup(
      <CartPageView
        navItems={[{ id: 'cart', label: 'Cart', href: '#cart' }]}
        cart={SAMPLE_CART}
        isSignedIn
        priceBreakdown={breakdown}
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

    expect(html).toContain('Delivery charge');
    expect(html).toContain('₹49');
    expect(html).toContain('GST (per-item rate)');
    expect(html).toContain('₹36');
    expect(html).toContain('Coupon (SAVE10)');
    expect(html).toContain('Order total');
    expect(html).toContain('₹805');
  });
});
