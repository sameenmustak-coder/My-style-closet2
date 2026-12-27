import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { OwnProductsPanel } from '../components/OwnProductsPanel.tsx';

describe('Stage 33: Own-products UI (ADM-09; PRD 1.7)', () => {
  it('UI-OWN-01: renders own-product catalog, margin summary, and zero commission charged', () => {
    const html = renderToStaticMarkup(
      <OwnProductsPanel
        products={[
          {
            product_id: 1,
            shop_id: 5,
            category_id: 1,
            title: 'MSC Signature Silk Kurti',
            description: 'Curated silk kurti',
            price_paise: 200_000,
            mrp_paise: 250_000,
            cost_paise: 120_000,
            unit_margin_paise: 80_000,
            margin_percent: 40,
            gst_percent: 5,
            status: 'active',
            commission_percent: 0,
          },
        ]}
        report={{
          shop_id: 5,
          shop_name: 'My Style Closet Official',
          summary: {
            total_orders: 1,
            eligible_orders: 1,
            units_sold: 2,
            revenue_paise: 400_000,
            cost_of_goods_paise: 240_000,
            margin_paise: 160_000,
            margin_percent: 40,
            total_commission_paise: 0,
          },
          orders: [
            {
              order_id: 70,
              status: 'PLACED',
              created_at: '2026-12-24T08:00:00.000Z',
              units_sold: 2,
              revenue_paise: 400_000,
              cost_of_goods_paise: 240_000,
              margin_paise: 160_000,
              margin_percent: 40,
              commission_paise: 0,
            },
          ],
        }}
      />,
    );

    expect(html).toContain('My Style Closet Official');
    expect(html).toContain('MSC Signature Silk Kurti');
    expect(html).toContain('₹4,000');
    expect(html).toContain('₹2,400');
    expect(html).toContain('₹1,600');
    expect(html).toContain('40% margin');
    expect(html).toContain('Exempt (platform-owned)');
    expect(html).toContain('Order #70');
  });
});
