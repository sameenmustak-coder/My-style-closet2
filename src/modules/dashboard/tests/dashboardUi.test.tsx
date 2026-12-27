import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SellerDashboardView } from '../components/SellerDashboardPage.tsx';
import { TailorDashboardView } from '../components/TailorDashboardPage.tsx';
import type {
  SellerDashboardView as SellerDashData,
  TailorDashboardView as TailorDashData,
} from '../schema/dashboard.schema.ts';

const NAV = [
  { id: 'home', label: 'Home', href: '#home' },
  { id: 'products', label: 'Shop', href: '#products' },
  { id: 'account', label: 'Account', href: '#account' },
];
const noop = () => {};
const TS = '2026-12-24T08:00:00.000Z';

const SELLER_DASH: SellerDashData = {
  seller: {
    id: 1,
    legal_name: 'Silk Looms Atelier',
    gstin: '29ABCDE1234F1Z5',
    status: 'approved',
    commission_percent: 10,
  },
  shops: [
    {
      id: 10,
      seller_id: 1,
      name: 'Silk Looms Atelier',
      city: 'Gokak',
      address: 'Weaver Colony',
      logo_url: null,
      active: true,
      created_at: TS,
      updated_at: TS,
    },
  ],
  bank_account_masked: { account_ref_masked: '****9012', upi_id: 'silklooms@upi' },
  earnings: {
    total_orders: 2,
    eligible_orders_count: 1,
    delivered_orders_count: 1,
    cancelled_orders_count: 1,
    returned_or_refunded_orders_count: 0,
    gross_sales_paise: 400_000,
    commission_percent: 10,
    commission_paise: 40_000,
    seller_discount_paise: 0,
    tds_rate_percent: 0.1,
    tds_section: '194-O',
    tds_deducted_paise: 400,
    net_earnings_paise: 359_600,
  },
  orders: [
    {
      order_id: 501,
      status: 'DELIVERED',
      order_type: 'ready_made',
      shop_id: 10,
      shop_name: 'Silk Looms Atelier',
      customer_name: 'Ananya Rao',
      created_at: TS,
      gross_paise: 400_000,
      commission_paise: 40_000,
      seller_discount_paise: 0,
      tds_paise: 400,
      net_paise: 359_600,
      funded_by: null,
      items: [
        {
          id: 1,
          variant_id: 11,
          product_id: 21,
          title: 'Kanjivaram Kurti',
          size: 'L',
          colour: 'Teal',
          sku: 'SILK-L-TEL',
          quantity: 2,
          unit_price_paise: 200_000,
          line_total_paise: 400_000,
          commission_paise: 40_000,
        },
      ],
    },
  ],
  stock_alerts: [
    {
      variant_id: 12,
      product_id: 21,
      product_title: 'Kanjivaram Kurti',
      shop_id: 10,
      shop_name: 'Silk Looms Atelier',
      size: 'S',
      colour: 'Ivory',
      sku: 'SILK-S-IVR',
      stock: 0,
      severity: 'out_of_stock',
    },
  ],
  low_stock_threshold: 5,
  payouts: [
    {
      id: 77,
      seller_id: 1,
      gross_paise: 400_000,
      commission_paise: 40_000,
      tax_deducted_paise: 400,
      net_paise: 359_600,
      status: 'pending',
      created_at: TS,
      updated_at: TS,
    },
  ],
  shop_offers: [
    {
      id: 88,
      code: 'SILK10',
      type: 'percent',
      value: 10,
      max_discount_paise: 50_000,
      min_order_paise: 100_000,
      valid_from: TS,
      valid_to: TS,
      usage_limit: 50,
      per_customer_limit: 1,
      funded_by: 'seller',
      shop_id: 10,
      active: true,
      created_at: TS,
      updated_at: TS,
    },
  ],
};

const TAILOR_DASH: TailorDashData = {
  tailor: {
    id: 5,
    user_id: 9,
    status: 'approved',
    turnaround_days: 5,
    service_area: 'Gokak',
    rating_avg: 4.9,
    created_at: TS,
    updated_at: TS,
  },
  name: 'Master Ravi',
  services: [
    {
      id: 1,
      tailor_id: 5,
      garment_type: 'Blouse',
      base_price_paise: 80_000,
      created_at: TS,
      updated_at: TS,
    },
  ],
  earnings: {
    total_requests: 1,
    pending_quotes_count: 0,
    active_jobs_count: 1,
    completed_jobs_count: 0,
    gross_earnings_paise: 150_000,
    commission_percent: 10,
    commission_paise: 15_000,
    tds_rate_percent: 0.1,
    tds_section: '194-O',
    tds_deducted_paise: 150,
    net_earnings_paise: 134_850,
  },
  requests: [
    {
      stitch_request_id: 12,
      customer_name: 'Ananya Rao',
      fabric_source: 'customer',
      status: 'STITCHING',
      notes: 'Bridal blouse with maggam work',
      latest_quotation_id: 3,
      latest_quotation_status: 'accepted',
      quoted_price_paise: 150_000,
      advance_paise: 75_000,
      balance_paise: 75_000,
      promised_date: '2026-12-30',
      created_at: TS,
    },
  ],
  status_counts: { STITCHING: 1 },
};

describe('Stage 31: Seller and Tailor Dashboard UI (SEL-04–06; PRD 6.1; DB 5)', () => {
  it('UI-DASH-01: renders seller KPI earnings, commission, 0.1% TDS (194-O), orders, stock alerts, payouts, and shop offers', () => {
    const overviewHtml = renderToStaticMarkup(
      <SellerDashboardView
        navItems={NAV}
        activeTab="overview"
        dashboard={SELLER_DASH}
        onNavigate={noop}
      />,
    );
    expect(overviewHtml).toContain('Silk Looms Atelier');
    expect(overviewHtml).toContain('₹4,000');
    expect(overviewHtml).toContain('0.1% u/s 194-O');
    expect(overviewHtml).toContain('₹400');
    expect(overviewHtml).toContain('₹4');
    expect(overviewHtml).toContain('₹3,596');
    expect(overviewHtml).toContain('****9012');

    const ordersHtml = renderToStaticMarkup(
      <SellerDashboardView
        navItems={NAV}
        activeTab="orders"
        dashboard={SELLER_DASH}
        onNavigate={noop}
      />,
    );
    expect(ordersHtml).toContain('Order #501');
    expect(ordersHtml).toContain('Packing slip');

    const stockHtml = renderToStaticMarkup(
      <SellerDashboardView
        navItems={NAV}
        activeTab="stock"
        dashboard={SELLER_DASH}
        onNavigate={noop}
      />,
    );
    expect(stockHtml).toContain('SILK-S-IVR');
    expect(stockHtml).toContain('Out of stock');

    const payoutsHtml = renderToStaticMarkup(
      <SellerDashboardView
        navItems={NAV}
        activeTab="payouts"
        dashboard={SELLER_DASH}
        onNavigate={noop}
      />,
    );
    expect(payoutsHtml).toContain('#77');
    expect(payoutsHtml).toContain('pending');

    const offersHtml = renderToStaticMarkup(
      <SellerDashboardView
        navItems={NAV}
        activeTab="offers"
        dashboard={SELLER_DASH}
        onNavigate={noop}
      />,
    );
    expect(offersHtml).toContain('SILK10');
    expect(offersHtml).toContain('Pause offer');
  });

  it('UI-DASH-02: renders tailor dashboard earnings, 0.1% TDS (194-O), stitching queue, and services', () => {
    const html = renderToStaticMarkup(
      <TailorDashboardView navItems={NAV} dashboard={TAILOR_DASH} onNavigate={noop} />,
    );
    expect(html).toContain('Master Ravi');
    expect(html).toContain('0.1% u/s 194-O');
    expect(html).toContain('₹1,500');
    expect(html).toContain('₹1,348.50');
    expect(html).toContain('Request #12');
    expect(html).toContain('Bridal blouse with maggam work');
    expect(html).toContain('Blouse');
  });
});
