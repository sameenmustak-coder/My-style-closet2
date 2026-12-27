import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AdminPanelView } from '../components/AdminPanelPage.tsx';
import type { AdminOverviewPayload } from '../schema/admin.schema.ts';

const NAV = [
  { id: 'home', label: 'Home', href: '#home' },
  { id: 'products', label: 'Shop', href: '#products' },
  { id: 'account', label: 'Account', href: '#account' },
];
const TS = '2026-12-24T08:00:00.000Z';
const noop = () => {};

const DATA: AdminOverviewPayload = {
  approvals: {
    sellers: [
      {
        id: 1,
        user_id: 2,
        legal_name: 'Loom House Studio',
        gstin: '29ABCDE1234F1Z5',
        pan: 'ABCDE1234F',
        status: 'pending',
        commission_percent: 10,
        created_at: TS,
        updated_at: TS,
      },
    ],
    tailors: [
      {
        id: 3,
        user_id: 4,
        status: 'pending',
        turnaround_days: 5,
        service_area: 'Gokak',
        rating_avg: 4.8,
        created_at: TS,
        updated_at: TS,
      },
    ],
  },
  commission: {
    default_commission_percent: 10,
    category_commissions: [{ category_id: 1, category_name: 'Sarees', commission_percent: 8 }],
    seller_commissions: [
      { seller_id: 1, legal_name: 'Loom House Studio', status: 'pending', commission_percent: 10 },
    ],
  },
  offers: [
    {
      id: 1,
      code: 'FESTIVE10',
      type: 'percent',
      value: 10,
      max_discount_paise: 50_000,
      min_order_paise: 100_000,
      valid_from: TS,
      valid_to: TS,
      usage_limit: 100,
      funded_by: 'platform',
      active: true,
      created_at: TS,
      updated_at: TS,
    },
  ],
  monitor: {
    summary: {
      total_orders: 10,
      total_payments: 9,
      paid_payments: 8,
      failed_payments: 1,
      total_refunds: 1,
      total_shipments: 7,
      order_status_counts: { DELIVERED: 7 },
      payment_status_counts: { paid: 8, failed: 1 },
    },
    orders: [],
    payments: [],
    refunds: [],
    shipments: [],
  },
  disputes: [
    {
      id: 5,
      order_id: 101,
      user_id: 7,
      reason: 'Size mismatch',
      photos: [],
      status: 'open',
      refund_id: null,
      order_status: 'RETURN_REQUESTED',
      order_total_paise: 200_000,
      customer_name: 'Priya Nair',
      created_at: TS,
      updated_at: TS,
    },
  ],
  reports: {
    sales: {
      total_orders: 10,
      eligible_orders: 9,
      delivered_orders: 7,
      cancelled_orders: 0,
      returned_or_refunded_orders: 1,
      gross_sales_paise: 1_500_000,
      platform_commission_paise: 150_000,
      total_refunded_paise: 50_000,
      return_rate_percent: 10,
      pending_payouts_paise: 80_000,
      paid_payouts_paise: 40_000,
    },
    top_sellers: [
      {
        seller_id: 1,
        legal_name: 'Loom House Studio',
        orders_count: 5,
        gross_sales_paise: 900_000,
        commission_paise: 90_000,
      },
    ],
    offers_count: 1,
    pending_seller_approvals: 1,
    pending_tailor_approvals: 1,
    open_disputes_count: 1,
    flagged_reviews_count: 1,
  },
  flagged_reviews: [
    {
      id: 9,
      product_id: 2,
      user_id: 7,
      rating: 1,
      comment: 'Suspicious spam link',
      abuse_reported: true,
      created_at: TS,
      updated_at: TS,
    },
  ],
  platform_products: [
    {
      id: 12,
      shop_id: 2,
      category_id: 1,
      title: 'MSC Signature Kurti',
      description: 'Official line',
      price_paise: 199_900,
      mrp_paise: 249_900,
      gst_percent: 5,
      stitching_available: false,
      status: 'active',
      created_at: TS,
      updated_at: TS,
    },
  ],
  audit_logs: [
    {
      id: 1,
      user_id: 1,
      action: 'ADMIN_APPROVE_SELLER',
      entity: 'sellers',
      entity_id: 1,
      actor_name: 'Super Admin',
      actor_role: 'admin',
      created_at: TS,
      updated_at: TS,
    },
  ],
};

describe('Stage 32: Admin Panel UI (ADM-01 to ADM-10; WF 5)', () => {
  it('UI-ADM-01: renders all 8 admin panel tabs accurately', () => {
    const reportsHtml = renderToStaticMarkup(
      <AdminPanelView
        navItems={NAV}
        activeTab="reports"
        data={DATA}
        onNavigate={noop}
        onTabChange={noop}
      />,
    );
    expect(reportsHtml).toContain('Admin Panel');
    expect(reportsHtml).toContain('₹15,000');
    expect(reportsHtml).toContain('Loom House Studio');

    const approvalsHtml = renderToStaticMarkup(
      <AdminPanelView
        navItems={NAV}
        activeTab="approvals"
        data={DATA}
        onNavigate={noop}
        onTabChange={noop}
      />,
    );
    expect(approvalsHtml).toContain('Loom House Studio');
    expect(approvalsHtml).toContain('Tailor #3');

    const commissionHtml = renderToStaticMarkup(
      <AdminPanelView
        navItems={NAV}
        activeTab="commission"
        data={DATA}
        onNavigate={noop}
        onTabChange={noop}
      />,
    );
    expect(commissionHtml).toContain('Sarees');
    expect(commissionHtml).toContain('8%');

    const offersHtml = renderToStaticMarkup(
      <AdminPanelView
        navItems={NAV}
        activeTab="offers"
        data={DATA}
        onNavigate={noop}
        onTabChange={noop}
      />,
    );
    expect(offersHtml).toContain('FESTIVE10');

    const monitorHtml = renderToStaticMarkup(
      <AdminPanelView
        navItems={NAV}
        activeTab="monitor"
        data={DATA}
        onNavigate={noop}
        onTabChange={noop}
      />,
    );
    expect(monitorHtml).toContain('Paid payments');
    expect(monitorHtml).toContain('Failed payments');

    const disputesHtml = renderToStaticMarkup(
      <AdminPanelView
        navItems={NAV}
        activeTab="disputes"
        data={DATA}
        onNavigate={noop}
        onTabChange={noop}
      />,
    );
    expect(disputesHtml).toContain('Order #101');
    expect(disputesHtml).toContain('Size mismatch');

    const modHtml = renderToStaticMarkup(
      <AdminPanelView
        navItems={NAV}
        activeTab="moderation"
        data={DATA}
        onNavigate={noop}
        onTabChange={noop}
      />,
    );
    expect(modHtml).toContain('Suspicious spam link');
    expect(modHtml).toContain('MSC Signature Kurti');

    const auditHtml = renderToStaticMarkup(
      <AdminPanelView
        navItems={NAV}
        activeTab="audit"
        data={DATA}
        onNavigate={noop}
        onTabChange={noop}
      />,
    );
    expect(auditHtml).toContain('ADMIN_APPROVE_SELLER');
    expect(auditHtml).toContain('Super Admin');
  });
});
