import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AccountDashboardView } from '../../account/components/AccountDashboard.tsx';
import { CartPageView } from '../../cart/components/CartPage.tsx';
import { StitchRequestPageView } from '../../stitching/components/StitchRequestPage.tsx';
import type {
  OrderDetailView,
  OrderPlacementResult,
  OrderPreviewResult,
} from '../schema/order.schema.ts';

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

const SAMPLE_READY_ORDER: OrderDetailView = {
  order: {
    id: 401,
    user_id: 2,
    address_id: 1,
    status: 'PLACED',
    subtotal_paise: 120_000,
    discount_paise: 12_000,
    delivery_paise: 0,
    tax_paise: 5_400,
    total_paise: 113_400,
    funded_by: 'platform',
    order_type: 'ready_made',
    advance_paise: null,
    balance_paise: null,
    idempotency_key: 'k-1',
    idempotency_payload_hash: 'h-1',
    checkout_group_id: 'g-1',
    created_at: TS,
    updated_at: TS,
  },
  items: [
    {
      id: 901,
      order_id: 401,
      variant_id: 55,
      shop_id: 10,
      quantity: 1,
      unit_price_paise: 120_000,
      commission_paise: 14_400,
      product_id: 5,
      title: 'Kanjivaram Kurti',
      size: 'M',
      colour: 'Maroon',
      sku: 'SILK-M',
      shop_name: 'Silk Looms Atelier',
      line_subtotal_paise: 120_000,
      created_at: TS,
      updated_at: TS,
    },
  ],
  shop_id: 10,
  shop_name: 'Silk Looms Atelier',
  address: SAMPLE_ADDRESS,
  stitching: [],
  total_commission_paise: 14_400,
  applied_coupon_id: 7,
};

const SAMPLE_STITCH_ORDER: OrderDetailView = {
  order: {
    id: 402,
    user_id: 2,
    address_id: 1,
    status: 'PLACED',
    subtotal_paise: 240_000,
    discount_paise: 0,
    delivery_paise: 0,
    tax_paise: 0,
    total_paise: 240_000,
    funded_by: null,
    order_type: 'stitching',
    advance_paise: 120_000,
    balance_paise: 120_000,
    idempotency_key: 'k-1',
    idempotency_payload_hash: 'h-1',
    checkout_group_id: 'g-1',
    created_at: TS,
    updated_at: TS,
  },
  items: [],
  shop_id: null,
  shop_name: null,
  address: SAMPLE_ADDRESS,
  stitching: [
    {
      stitch_request_id: 88,
      quotation_id: 99,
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
};

describe('Stage 24 UI views: Checkout, Order confirmation & Order history', () => {
  it('UI-ORD-01: renders checkout split review panel and post-order confirmation on CartPageView', () => {
    const preview: OrderPreviewResult = {
      splits: [
        {
          kind: 'ready_made',
          shop_id: 10,
          shop_name: 'Silk Looms Atelier',
          tailor_id: null,
          tailor_name: null,
          subtotal_paise: 120_000,
          discount_paise: 12_000,
          delivery_paise: 0,
          tax_paise: 5_400,
          total_paise: 113_400,
          advance_paise: null,
          balance_paise: null,
          commission_paise: 14_400,
          funded_by: 'platform',
          items: [],
          stitch_request_id: null,
        },
        {
          kind: 'stitching',
          shop_id: null,
          shop_name: null,
          tailor_id: 3,
          tailor_name: 'Master Tailor Zoya',
          subtotal_paise: 240_000,
          discount_paise: 0,
          delivery_paise: 0,
          tax_paise: 0,
          total_paise: 240_000,
          advance_paise: 120_000,
          balance_paise: 120_000,
          commission_paise: 24_000,
          funded_by: null,
          items: [],
          stitch_request_id: 88,
        },
      ],
      subtotal_paise: 360_000,
      discount_paise: 12_000,
      delivery_paise: 0,
      tax_paise: 5_400,
      total_paise: 353_400,
      cod_allowed: false,
      applied_offer: null,
      rejected_coupon: null,
      funded_by: 'platform',
      expected_item_prices: [{ variant_id: 55, unit_price_paise: 120_000 }],
      expected_total_paise: 353_400,
    };

    const cartItem = {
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

    const checkoutHtml = renderToStaticMarkup(
      <CartPageView
        navItems={NAV}
        isSignedIn
        cart={{
          cart_id: 1,
          items: [cartItem],
          seller_groups: [
            {
              shop_id: 10,
              shop_name: 'Silk Looms Atelier',
              subtotal_paise: 120_000,
              items: [cartItem],
            },
          ],
          distinct_item_count: 1,
          item_count: 1,
          subtotal_paise: 120_000,
          mrp_total_paise: 150_000,
          savings_paise: 30_000,
          has_issues: false,
          can_checkout: true,
        }}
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
        orderPreview={preview}
        onSelectAddress={() => {}}
        onPlaceOrder={() => {}}
      />,
    );

    expect(checkoutHtml).toContain('data-testid="checkout-panel"');
    expect(checkoutHtml).toContain('14 MG Road');
    expect(checkoutHtml).toContain('Split into 2 seller/tailor orders (PLACED)');
    expect(checkoutHtml).toContain('Master Tailor Zoya');
    expect(checkoutHtml).toContain('Place order');

    const placementResult: OrderPlacementResult = {
      orders: [SAMPLE_READY_ORDER, SAMPLE_STITCH_ORDER],
      subtotal_paise: 360_000,
      discount_paise: 12_000,
      delivery_paise: 0,
      tax_paise: 5_400,
      total_paise: 353_400,
      applied_offer: null,
      rejected_coupon: null,
      idempotent_replay: false,
    };

    const placedHtml = renderToStaticMarkup(
      <CartPageView
        navItems={NAV}
        isSignedIn
        cart={{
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
        }}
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
        onViewOrders={() => {}}
      />,
    );

    expect(placedHtml).toContain('data-testid="order-placed-confirmation"');
    expect(placedHtml).toContain('2 split seller/tailor orders placed');
    expect(placedHtml).toContain('Order #401 · PLACED');
    expect(placedHtml).toContain('Order #402 · PLACED');
    expect(placedHtml).toContain('View order history');
  });

  it('UI-ORD-02: renders placed ready-made and custom stitching orders in AccountDashboardView orders tab', () => {
    const html = renderToStaticMarkup(
      <AccountDashboardView
        navItems={NAV}
        activeTab="orders"
        userPhone="9876554001"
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
        orders={[SAMPLE_READY_ORDER, SAMPLE_STITCH_ORDER]}
      />,
    );

    expect(html).toContain('data-testid="account-orders-list"');
    expect(html).toContain('Order #401 · PLACED');
    expect(html).toContain('Kanjivaram Kurti');
    expect(html).toContain('Order #402 · PLACED');
    expect(html).toContain('Custom stitching · Master Tailor Zoya');
    expect(html).toContain('50% advance');
  });

  it('UI-ORD-03: renders Place stitching order CTA for accepted quotes and placed status once linked', () => {
    const acceptedQuotation = {
      id: 99,
      stitch_request_id: 88,
      price_paise: 240_000,
      promised_date: '2026-12-31',
      expires_at: '2026-12-30T10:00:00.000Z',
      status: 'accepted' as const,
      created_at: TS,
      updated_at: TS,
    };

    const pendingOrderHtml = renderToStaticMarkup(
      <StitchRequestPageView
        navItems={NAV}
        isSignedIn
        cartCount={0}
        designImageUrls={[]}
        measurementProfiles={[]}
        selectedMeasurementId={null}
        fabricSource="customer"
        tailors={[]}
        selectedTailorId={null}
        requests={[
          {
            stitch_request: {
              id: 88,
              user_id: 2,
              tailor_id: 3,
              measurement_id: 5,
              fabric_source: 'customer',
              status: 'ACCEPTED',
              order_id: null,
              created_at: TS,
              updated_at: TS,
            },
            design_images: [],
            measurement_profile: null,
            tailor: {
              id: 3,
              name: 'Master Tailor Zoya',
              service_area: 'Gokak',
              turnaround_days: 7,
            },
            latest_quotation: acceptedQuotation,
            quotations: [acceptedQuotation],
          },
        ]}
        onNavigate={() => {}}
        onOpenAccount={() => {}}
        onOpenSignIn={() => {}}
        onOpenMeasurements={() => {}}
        onUploadDesignFile={() => {}}
        onRemoveDesignUrl={() => {}}
        onSelectMeasurement={() => {}}
        onSelectFabricSource={() => {}}
        onSelectTailor={() => {}}
        onSubmitRequest={() => {}}
        onPlaceStitchOrder={() => {}}
      />,
    );

    expect(pendingOrderHtml).toContain('Place stitching order');

    const alreadyOrderedHtml = renderToStaticMarkup(
      <StitchRequestPageView
        navItems={NAV}
        isSignedIn
        cartCount={0}
        designImageUrls={[]}
        measurementProfiles={[]}
        selectedMeasurementId={null}
        fabricSource="customer"
        tailors={[]}
        selectedTailorId={null}
        requests={[
          {
            stitch_request: {
              id: 88,
              user_id: 2,
              tailor_id: 3,
              measurement_id: 5,
              fabric_source: 'customer',
              status: 'ACCEPTED',
              order_id: 402,
              created_at: TS,
              updated_at: TS,
            },
            design_images: [],
            measurement_profile: null,
            tailor: {
              id: 3,
              name: 'Master Tailor Zoya',
              service_area: 'Gokak',
              turnaround_days: 7,
            },
            latest_quotation: acceptedQuotation,
            quotations: [acceptedQuotation],
          },
        ]}
        onNavigate={() => {}}
        onOpenAccount={() => {}}
        onOpenSignIn={() => {}}
        onOpenMeasurements={() => {}}
        onUploadDesignFile={() => {}}
        onRemoveDesignUrl={() => {}}
        onSelectMeasurement={() => {}}
        onSelectFabricSource={() => {}}
        onSelectTailor={() => {}}
        onSubmitRequest={() => {}}
        onPlaceStitchOrder={() => {}}
      />,
    );

    expect(alreadyOrderedHtml).toContain('Order #402 placed (PLACED)');
  });

  it('UI-ORD-04: renders Cancel order, Return request, Rework request, and Refund badge in AccountDashboardView', () => {
    const deliveredStitchOrder: OrderDetailView = {
      ...SAMPLE_STITCH_ORDER,
      order: {
        ...SAMPLE_STITCH_ORDER.order,
        id: 403,
        status: 'DELIVERED',
      },
    };

    const returnedOrder: OrderDetailView = {
      ...SAMPLE_READY_ORDER,
      order: {
        ...SAMPLE_READY_ORDER.order,
        id: 404,
        status: 'REFUNDED',
      },
      return_request: {
        id: 12,
        order_id: 404,
        user_id: 2,
        reason: 'Defective zipper',
        photos: [],
        status: 'refunded',
        refund_id: 88,
        created_at: TS,
        updated_at: TS,
      },
      refunds: [
        {
          id: 88,
          payment_id: 1,
          amount_paise: 113_400,
          reason: 'Item returned in acceptable condition',
          status: 'completed',
          created_at: TS,
          updated_at: TS,
        },
      ],
    };

    const html = renderToStaticMarkup(
      <AccountDashboardView
        navItems={NAV}
        activeTab="orders"
        userPhone="9876554001"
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
        orders={[SAMPLE_READY_ORDER, deliveredStitchOrder, returnedOrder]}
        onCancelOrder={() => {}}
        onRequestReturn={() => {}}
        onRequestRework={() => {}}
      />,
    );

    // Cancel button rendered for PLACED order
    expect(html).toContain('data-testid="cancel-order-401"');
    expect(html).toContain('Cancel order');

    // Rework & Return buttons rendered for DELIVERED custom stitching order
    expect(html).toContain('data-testid="rework-order-403"');
    expect(html).toContain('Request rework');
    expect(html).toContain('data-testid="return-order-403"');
    expect(html).toContain('Return (defective)');

    // Return request and Refund banner rendered for refunded order
    expect(html).toContain('Return request:');
    expect(html).toContain('Defective zipper');
    expect(html).toContain('Refund issued:');
    expect(html).toContain('₹1,134');
  });
});
