import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CartPageView } from '../../cart/components/CartPage.tsx';
import type { CartView } from '../../cart/schema/cart.schema.ts';
import type { OfferEvaluationResult } from '../schema/offer.schema.ts';

const SAMPLE_ITEM = {
  id: 11,
  variant_id: 101,
  product_id: 1,
  shop_id: 1,
  shop_name: 'Meera Thread Studio',
  title: 'Cotton Anarkali Kurti',
  size: 'M',
  colour: 'Sage',
  sku: 'KUR-M-SAG',
  primary_image_url: '/api/v1/media/kurti.jpg',
  quantity: 1,
  unit_price_paise: 99999,
  mrp_paise: 149900,
  line_total_paise: 99999,
  current_stock: 5,
  stitching_available: true,
  available: true,
  exceeds_stock: false,
  issue: null,
};

const SAMPLE_CART: CartView = {
  cart_id: 1,
  items: [SAMPLE_ITEM],
  seller_groups: [
    {
      shop_id: 1,
      shop_name: 'Meera Thread Studio',
      subtotal_paise: 99999,
      items: [SAMPLE_ITEM],
    },
  ],
  distinct_item_count: 1,
  item_count: 1,
  subtotal_paise: 99999,
  mrp_total_paise: 149900,
  savings_paise: 49901,
  has_issues: false,
  can_checkout: true,
};

const noop = () => {};

describe('Stage 19: Cart coupon & offer summary UI', () => {
  it('UI-OFF-01: renders applied seller-funded coupon discount and estimated total', () => {
    const evalResult: OfferEvaluationResult = {
      subtotal_paise: 99999,
      delivery_paise: 0,
      stitching_paise: 0,
      discount_paise: 10000,
      order_discount_paise: 10000,
      delivery_discount_paise: 0,
      stitching_discount_paise: 0,
      final_delivery_paise: 0,
      final_stitching_paise: 0,
      final_payable_paise: 89999,
      funded_by: 'seller',
      funded_shop_id: 1,
      applied_offer: {
        coupon_id: 5,
        code: 'MEERA100',
        type: 'flat',
        value: 10000,
        value_kind: 'flat',
        is_automatic: false,
        funded_by: 'seller',
        funded_shop_id: 1,
        discount_paise: 10000,
        order_discount_paise: 10000,
        delivery_discount_paise: 0,
        stitching_discount_paise: 0,
        description: null,
      },
      rejected_coupon: null,
      evaluated_at: '2026-12-23T12:00:00.000Z',
    };

    const html = renderToStaticMarkup(
      <CartPageView
        navItems={[{ id: 'cart', label: 'Cart', href: '#cart' }]}
        cart={SAMPLE_CART}
        isSignedIn
        couponInput="MEERA100"
        offerEvaluation={evalResult}
        onNavigate={noop}
        onOpenAccount={noop}
        onOpenSignIn={noop}
        onBrowseProducts={noop}
        onOpenProduct={noop}
        onUpdateQuantity={noop}
        onRemoveItem={noop}
        onClearCart={noop}
        onProceedToCheckout={noop}
        onCouponInputChange={noop}
        onApplyCoupon={noop}
        onRemoveCoupon={noop}
      />,
    );

    expect(html).toContain('Coupon (MEERA100)');
    expect(html).toContain('Funded by seller');
    expect(html).toContain('Estimated total');
    expect(html).toContain('899.99');
    expect(html).toContain('Remove');
  });

  it('UI-OFF-02: renders exact rejection message when an entered coupon fails validation', () => {
    const evalResult: OfferEvaluationResult = {
      subtotal_paise: 99999,
      delivery_paise: 0,
      stitching_paise: 0,
      discount_paise: 0,
      order_discount_paise: 0,
      delivery_discount_paise: 0,
      stitching_discount_paise: 0,
      final_delivery_paise: 0,
      final_stitching_paise: 0,
      final_payable_paise: 99999,
      funded_by: null,
      funded_shop_id: null,
      applied_offer: null,
      rejected_coupon: {
        code: 'MIN1500',
        reason: 'MIN_ORDER_NOT_MET',
        message: 'Minimum order value of ₹1500.00 not met.',
      },
      evaluated_at: '2026-12-23T12:00:00.000Z',
    };

    const html = renderToStaticMarkup(
      <CartPageView
        navItems={[{ id: 'cart', label: 'Cart', href: '#cart' }]}
        cart={SAMPLE_CART}
        isSignedIn
        couponInput="MIN1500"
        offerEvaluation={evalResult}
        onNavigate={noop}
        onOpenAccount={noop}
        onOpenSignIn={noop}
        onBrowseProducts={noop}
        onOpenProduct={noop}
        onUpdateQuantity={noop}
        onRemoveItem={noop}
        onClearCart={noop}
        onProceedToCheckout={noop}
        onCouponInputChange={noop}
        onApplyCoupon={noop}
      />,
    );

    expect(html).toContain('data-testid="cart-coupon-rejection"');
    expect(html).toContain('MIN1500: Minimum order value of ₹1500.00 not met.');
    expect(html).not.toContain('data-testid="cart-offer-discount"');
  });
});
