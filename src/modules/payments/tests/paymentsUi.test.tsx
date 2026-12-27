import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AccountDashboardView } from '../../account/components/AccountDashboard.tsx';
import { CartPageView } from '../../cart/components/CartPage.tsx';
import type {
  OrderDetailView,
  OrderPlacementResult,
  OrderPreviewResult,
} from '../../orders/schema/order.schema.ts';
import type { InitiatePaymentResult } from '../schema/payment.schema.ts';

const NAV = [
  { id: 'home', label: 'Home', href: '#home' },
  { id: 'products', label: 'Shop', href: '#products' },
  { id: 'cart', label: 'Cart', href: '#cart' },
  { id: 'account', label: 'Account', href: '#account' },
];

const TS = '2026-12-23T10:00:00.000Z';

const SAMPLE_ADDRESS = {
  id: 1,
  user_id: 2,
  label: 'Home',
  line1: '14 MG Road',
  city: 'Gokak',
  state: 'Karnataka',
  pincode: '591307',
  is_default: true,
  created_at: TS,
  updated_at: TS,
};

const CART_ITEM = {
  id: 1,
  variant_id: 55,
  product_id: 5,
  shop_id: 10,
  shop_name: 'Silk Looms Atelier',
  title: 'Kanjivaram Kurti',
  size: 'M',
  colour: 'Maroon',
  sku: 'SILK-M',
  quantity: 1,
  unit_price_paise: 120_000,
  mrp_paise: 150_000,
  line_total_paise: 120_000,
  primary_image_url: null,
  current_stock: 5,
  stitching_available: false,
  available: true,
  exceeds_stock: false,
  issue: null,
};

const CART_WITH_ITEM = {
  cart_id: 1,
  items: [CART_ITEM],
  seller_groups: [
    {
      shop_id: 10,
      shop_name: 'Silk Looms Atelier',
      subtotal_paise: 120_000,
      items: [CART_ITEM],
    },
  ],
  distinct_item_count: 1,
  item_count: 1,
  subtotal_paise: 120_000,
  mrp_total_paise: 150_000,
  savings_paise: 30_000,
  has_issues: false,
  can_checkout: true,
};

const EMPTY_CART = {
  cart_id: 1,
  items: [],
  seller_groups: [],
  distinct_item_count: 0,
  item_count: 0,
  subtotal_paise: 0,
  mrp_total_paise: 0,
  savings_paise: 0,
  has_issues: false,
  can_checkout: false,
};

describe('Stage 25 UI views: Payment selection, sandbox confirmation, and stitching balance', () => {
  it('UI-PAY-01: renders online and COD options with COD guard and sandbox payment confirmation/retry panel on CartPageView', () => {
    const blockedCodPreview: OrderPreviewResult = {
      splits: [],
      subtotal_paise: 600_000,
      discount_paise: 0,
      delivery_paise: 0,
      tax_paise: 108_000,
      total_paise: 708_000,
      cod_allowed: false,
      applied_offer: null,
      rejected_coupon: null,
      funded_by: null,
      expected_item_prices: [],
      expected_total_paise: 708_000,
    };

    const checkoutHtml = renderToStaticMarkup(
      <CartPageView
        navItems={NAV}
        isSignedIn
        cart={CART_WITH_ITEM}
        onNavigate={() => {}}
        onOpenAccount={() => {}}
        onOpenSignIn={() => {}}
        onBrowseProducts={() => {}}
        onOpenProduct={() => {}}
        onUpdateQuantity={() => {}}
        onRemoveItem={() => {}}
        onClearCart={() => {}}
        onProceedToCheckout={() => {}}
        checkoutOpen
        addresses={[SAMPLE_ADDRESS]}
        selectedAddressId={1}
        orderPreview={blockedCodPreview}
        selectedPaymentMethod="upi"
        onSelectPaymentMethod={() => {}}
        onUpiHandleChange={() => {}}
        onPlaceOrder={() => {}}
      />,
    );

    expect(checkoutHtml).toContain('data-testid="checkout-payment-methods"');
    expect(checkoutHtml).toContain('UPI');
    expect(checkoutHtml).toContain('Card (Gateway hosted)');
    expect(checkoutHtml).toContain('Netbanking');
    expect(checkoutHtml).toContain('Cash on Delivery');
    expect(checkoutHtml).toContain(
      'Unavailable for custom stitching or totals above the COD limit',
    );
    expect(checkoutHtml).not.toContain('CVV');

    const placementResult: OrderPlacementResult = {
      orders: [
        {
          order: {
            id: 501,
            user_id: 2,
            address_id: 1,
            status: 'PLACED',
            subtotal_paise: 120_000,
            discount_paise: 0,
            delivery_paise: 0,
            tax_paise: 6_000,
            total_paise: 126_000,
            funded_by: null,
            order_type: 'ready_made',
            advance_paise: null,
            balance_paise: null,
            created_at: TS,
            updated_at: TS,
          },
          items: [],
          shop_id: 10,
          shop_name: 'Silk Looms Atelier',
          address: SAMPLE_ADDRESS,
          stitching: [],
          total_commission_paise: 12_000,
          applied_coupon_id: null,
        },
      ],
      subtotal_paise: 120_000,
      discount_paise: 0,
      delivery_paise: 0,
      tax_paise: 6_000,
      total_paise: 126_000,
      applied_offer: null,
      rejected_coupon: null,
      idempotent_replay: false,
    };

    const activePaymentSession: InitiatePaymentResult = {
      gateway_order_id: 'gw_ord_ui_1',
      provider: 'sandbox',
      method: 'upi',
      phase: 'full',
      total_amount_paise: 126_000,
      requires_gateway_confirmation: true,
      payments: [
        {
          payment: {
            id: 11,
            order_id: 501,
            method: 'upi',
            status: 'pending',
            gateway_ref: 'pay_sbx_ui_1',
            gateway_order_id: 'gw_ord_ui_1',
            amount_paise: 126_000,
            payment_phase: 'full',
            created_at: TS,
            updated_at: TS,
          },
          order_status: 'PLACED',
          phase: 'full',
        },
      ],
    };

    const sandboxHtml = renderToStaticMarkup(
      <CartPageView
        navItems={NAV}
        isSignedIn
        cart={EMPTY_CART}
        onNavigate={() => {}}
        onOpenAccount={() => {}}
        onOpenSignIn={() => {}}
        onBrowseProducts={() => {}}
        onOpenProduct={() => {}}
        onUpdateQuantity={() => {}}
        onRemoveItem={() => {}}
        onClearCart={() => {}}
        onProceedToCheckout={() => {}}
        placedOrdersResult={placementResult}
        activePaymentSession={activePaymentSession}
        onCompleteSandboxPayment={() => {}}
        onRetryOnlinePayment={() => {}}
      />,
    );

    expect(sandboxHtml).toContain('data-testid="sandbox-payment-panel"');
    expect(sandboxHtml).toContain('Complete payment (Sandbox)');
    expect(sandboxHtml).toContain('Simulate failed payment');
  });

  it('UI-PAY-02: renders payment summary and Pay balance before delivery CTA on AccountDashboardView', () => {
    const stitchOrder: OrderDetailView = {
      order: {
        id: 602,
        user_id: 2,
        address_id: 1,
        status: 'CONFIRMED',
        subtotal_paise: 240_000,
        discount_paise: 0,
        delivery_paise: 0,
        tax_paise: 0,
        total_paise: 240_000,
        funded_by: null,
        order_type: 'stitching',
        advance_paise: 120_000,
        balance_paise: 120_000,
        balance_paid_paise: 0,
        created_at: TS,
        updated_at: TS,
      },
      items: [],
      shop_id: null,
      shop_name: null,
      address: SAMPLE_ADDRESS,
      stitching: [
        {
          stitch_request_id: 90,
          quotation_id: 91,
          tailor_id: 3,
          tailor_name: 'Master Tailor Zoya',
          fabric_source: 'customer',
          price_paise: 240_000,
          advance_paise: 120_000,
          balance_paise: 120_000,
          promised_date: '2026-12-31',
        },
      ],
      total_commission_paise: 0,
      applied_coupon_id: null,
      payment_summary: {
        order_id: 602,
        latest_method: 'upi',
        latest_status: 'paid',
        latest_phase: 'advance',
        paid_paise: 120_000,
        remaining_balance_paise: 120_000,
        advance_paid: true,
        balance_paid: false,
        cod_confirmed: false,
        can_retry_payment: false,
        can_pay_balance: true,
        payments: [],
      },
    };

    const html = renderToStaticMarkup(
      <AccountDashboardView
        navItems={NAV}
        activeTab="orders"
        userPhone="9876564001"
        userName="Ananya Rao"
        cartCount={0}
        profileDraft={{ name: 'Ananya Rao', email: '', birth_date: '', preferred_language: 'en' }}
        profileErrors={{}}
        addresses={[SAMPLE_ADDRESS]}
        addressFormOpen={false}
        addressDraft={{
          id: null,
          label: 'Home',
          line1: '',
          city: '',
          state: 'Karnataka',
          pincode: '',
          is_default: false,
        }}
        addressErrors={{}}
        pendingDeleteId={null}
        statusMessage={null}
        errorMessage={null}
        onNavigate={() => {}}
        onTabChange={() => {}}
        onLogout={() => {}}
        onProfileChange={() => {}}
        onProfileSave={() => {}}
        onOpenNewAddress={() => {}}
        onEditAddress={() => {}}
        onCloseAddressForm={() => {}}
        onAddressChange={() => {}}
        onAddressSave={() => {}}
        onSetDefaultAddress={() => {}}
        onRequestDeleteAddress={() => {}}
        onConfirmDeleteAddress={() => {}}
        orders={[stitchOrder]}
        onSettleOrderPayment={() => {}}
      />,
    );

    expect(html).toContain('UPI (paid)');
    expect(html).toContain('data-testid="pay-stitching-balance-602"');
    expect(html).toContain('Pay balance before delivery');
  });
});
