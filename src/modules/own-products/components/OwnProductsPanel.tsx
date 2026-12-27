import { formatPaise } from '../../../shared/ui/index.ts';
import type { OwnProductMarginReportView, OwnProductView } from '../schema/ownProducts.schema.ts';

export interface OwnProductsPanelProps {
  products: OwnProductView[];
  report: OwnProductMarginReportView;
}

export function OwnProductsPanel({ products, report }: OwnProductsPanelProps) {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-[12px] border border-line bg-surface p-4">
          <p className="text-xs text-muted">Own-product revenue</p>
          <p className="mt-1 text-xl font-bold text-deep tabular-nums">
            {formatPaise(report.summary.revenue_paise)}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            {report.summary.eligible_orders} orders · {report.summary.units_sold} units
          </p>
        </div>

        <div className="rounded-[12px] border border-line bg-surface p-4">
          <p className="text-xs text-muted">Cost of goods</p>
          <p className="mt-1 text-xl font-bold text-ink-soft tabular-nums">
            {formatPaise(report.summary.cost_of_goods_paise)}
          </p>
          <p className="mt-1 text-[11px] text-muted">{report.shop_name}</p>
        </div>

        <div className="rounded-[12px] border border-wine/30 bg-cream/60 p-4">
          <p className="text-xs font-semibold text-sage-ink">Net margin</p>
          <p className="mt-1 text-xl font-bold text-deep tabular-nums">
            {formatPaise(report.summary.margin_paise)}
          </p>
          <p className="mt-1 text-[11px] text-muted">{report.summary.margin_percent}% margin</p>
        </div>

        <div className="rounded-[12px] border border-sage/40 bg-sage-light/60 p-4">
          <p className="text-xs font-semibold text-sage-ink">Commission charged</p>
          <p className="mt-1 text-xl font-bold text-deep tabular-nums">
            {formatPaise(report.summary.total_commission_paise)}
          </p>
          <p className="mt-1 text-[11px] text-sage-ink">Exempt (platform-owned)</p>
        </div>
      </div>

      <section className="rounded-[13px] border border-line bg-surface p-5">
        <h2 className="font-display text-xl font-semibold text-deep">
          Platform-owned catalog ({products.length})
        </h2>
        {products.length === 0 ? (
          <p className="mt-3 text-xs text-muted">No platform-owned products added yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line text-xs">
            {products.map((p) => (
              <li key={p.product_id} className="flex flex-wrap justify-between gap-2 py-2.5">
                <span className="font-semibold text-deep">
                  {p.title} ({p.status})
                </span>
                <span className="tabular-nums text-muted">
                  Price: {formatPaise(p.price_paise)} · Cost: {formatPaise(p.cost_paise)} · Margin:{' '}
                  {formatPaise(p.unit_margin_paise)} ({p.margin_percent}%) · Commission: 0%
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-[13px] border border-line bg-surface p-5">
        <h2 className="font-display text-xl font-semibold text-deep">
          Own-product order margins ({report.orders.length})
        </h2>
        {report.orders.length === 0 ? (
          <p className="mt-3 text-xs text-muted">No own-product orders placed yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line text-xs">
            {report.orders.map((order) => (
              <li key={order.order_id} className="flex flex-wrap justify-between gap-2 py-2.5">
                <span className="font-semibold text-deep">
                  Order #{order.order_id} · {order.status} ({order.units_sold} qty)
                </span>
                <span className="tabular-nums text-muted">
                  Revenue: {formatPaise(order.revenue_paise)} · Margin:{' '}
                  {formatPaise(order.margin_paise)} ({order.margin_percent}%) · Commission:{' '}
                  {formatPaise(order.commission_paise)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
