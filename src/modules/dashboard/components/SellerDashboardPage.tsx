import { AlertTriangle, IndianRupee, Package, Printer, RefreshCw, Tag, Wallet } from 'lucide-react';
import {
  Button,
  Container,
  Footer,
  formatPaise,
  Header,
  type NavItem,
} from '../../../shared/ui/index.ts';
import type { PackingSlipView, SellerDashboardView } from '../schema/dashboard.schema.ts';

export type SellerDashboardTab = 'overview' | 'orders' | 'stock' | 'payouts' | 'offers';

export interface SellerDashboardViewProps {
  navItems: NavItem[];
  activeTab?: SellerDashboardTab;
  dashboard: SellerDashboardView | null;
  packingSlip?: PackingSlipView | null;
  loading?: boolean;
  errorMessage?: string | null;
  statusMessage?: string | null;
  cartCount?: number;
  onNavigate: (id: string) => void;
  onTabChange?: (tab: SellerDashboardTab) => void;
  onRefresh?: () => void;
  onOpenPackingSlip?: (orderId: number) => void;
  onClosePackingSlip?: () => void;
  onGeneratePayout?: () => void;
  onUpdateOrderStatus?: (orderId: number, status: 'CONFIRMED' | 'PACKED' | 'SHIPPED') => void;
  onToggleOffer?: (offerId: number, active: boolean) => void;
  onOpenAccount?: () => void;
}

const NOOP = () => {};

export function SellerDashboardView({
  navItems,
  activeTab = 'overview',
  dashboard,
  packingSlip = null,
  loading = false,
  errorMessage = null,
  statusMessage = null,
  cartCount = 0,
  onNavigate,
  onTabChange = NOOP,
  onRefresh = NOOP,
  onOpenPackingSlip = NOOP,
  onClosePackingSlip = NOOP,
  onGeneratePayout = NOOP,
  onUpdateOrderStatus = NOOP,
  onToggleOffer = NOOP,
  onOpenAccount = NOOP,
}: SellerDashboardViewProps) {
  const earnings = dashboard?.earnings;

  return (
    <div className="min-h-screen bg-cream text-deep">
      <Header
        navItems={navItems}
        activeNavId="seller-dashboard"
        onNavigate={onNavigate}
        cartCount={cartCount}
        actionLabel={cartCount > 0 ? `Bag (${cartCount})` : 'Account'}
        onAction={onOpenAccount}
      />

      <main id="main-content" tabIndex={-1}>
        <Container className="msc-page min-h-[65vh] py-8 md:py-[42px]">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[3px] text-sage-ink">
                Seller Dashboard
              </p>
              <h1 className="mt-1 font-display text-[30px] font-semibold leading-tight text-wine md:text-[36px]">
                {dashboard?.seller.legal_name ?? 'Shop Operations'}
              </h1>
              {dashboard ? (
                <p className="mt-1 text-[11px] text-muted">
                  Status:{' '}
                  <span className="font-semibold capitalize">{dashboard.seller.status}</span>
                  {' · '}Commission rate: {dashboard.seller.commission_percent}%
                  {dashboard.seller.gstin ? ` · GSTIN: ${dashboard.seller.gstin}` : ''}
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={onRefresh}>
                <RefreshCw size={14} aria-hidden="true" />
                Refresh
              </Button>
              <Button size="sm" onClick={onGeneratePayout}>
                <Wallet size={14} aria-hidden="true" />
                Generate payout statement
              </Button>
            </div>
          </div>

          {statusMessage ? (
            <div
              role="status"
              className="msc-toast mt-4 rounded-[3px] border border-sage-ink/20 bg-sage-light px-4 py-2.5 text-xs font-medium text-deep"
            >
              {statusMessage}
            </div>
          ) : null}

          {errorMessage ? (
            <div
              role="alert"
              className="msc-toast mt-4 rounded-[3px] border border-danger/30 bg-[#fae8e7] px-4 py-2.5 text-xs font-medium text-danger"
            >
              {errorMessage}
            </div>
          ) : null}

          {loading ? (
            <div className="msc-panel mt-8 p-12 text-center text-xs text-muted">
              Loading seller dashboard...
            </div>
          ) : !dashboard || !earnings ? (
            <div className="msc-panel mt-8 p-12 text-center text-xs text-muted">
              No seller dashboard data available.
            </div>
          ) : (
            <>
              <nav aria-label="Seller dashboard sections" className="mt-6 flex flex-wrap gap-2">
                {(
                  [
                    { id: 'overview', label: 'Earnings & Overview', icon: IndianRupee },
                    { id: 'orders', label: `Orders (${dashboard.orders.length})`, icon: Package },
                    {
                      id: 'stock',
                      label: `Stock alerts (${dashboard.stock_alerts.length})`,
                      icon: AlertTriangle,
                    },
                    {
                      id: 'payouts',
                      label: `Payout statements (${dashboard.payouts.length})`,
                      icon: Wallet,
                    },
                    {
                      id: 'offers',
                      label: `Shop offers (${dashboard.shop_offers.length})`,
                      icon: Tag,
                    },
                  ] as const
                ).map(({ id, label, icon: Icon }) => {
                  const selected = activeTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-current={selected ? 'page' : undefined}
                      onClick={() => onTabChange(id)}
                      className={[
                        'inline-flex items-center gap-1.5 rounded-[3px] border px-3.5 py-2 text-[11px] font-semibold transition focus-visible:outline-2 focus-visible:outline-wine',
                        selected
                          ? 'border-wine bg-wine text-white'
                          : 'border-line bg-surface text-deep hover:border-wine hover:text-wine',
                      ].join(' ')}
                    >
                      <Icon size={13} aria-hidden="true" />
                      {label}
                    </button>
                  );
                })}
              </nav>

              {/* Always show key KPI & TDS summary strip */}
              <div className="msc-stagger mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-[5px] border border-line bg-surface p-4 shadow-[var(--shadow-card)]">
                  <p className="text-[11px] text-muted">Gross sales</p>
                  <p className="mt-1 text-xl font-bold text-deep tabular-nums">
                    {formatPaise(earnings.gross_sales_paise)}
                  </p>
                  <p className="mt-1 text-[11px] text-muted">
                    {earnings.eligible_orders_count} eligible orders
                  </p>
                </div>

                <div className="rounded-[5px] border border-line bg-surface p-4 shadow-[var(--shadow-card)]">
                  <p className="text-[11px] text-muted">
                    Commission ({earnings.commission_percent}%)
                  </p>
                  <p className="mt-1 text-xl font-bold text-wine tabular-nums">
                    -{formatPaise(earnings.commission_paise)}
                  </p>
                  <p className="mt-1 text-[11px] text-muted">Platform fee</p>
                </div>

                <div className="rounded-[5px] border border-line bg-surface p-4 shadow-[var(--shadow-card)]">
                  <p className="text-[11px] text-muted">
                    TDS ({earnings.tds_rate_percent}% u/s {earnings.tds_section})
                  </p>
                  <p className="mt-1 text-xl font-bold text-wine tabular-nums">
                    -{formatPaise(earnings.tds_deducted_paise)}
                  </p>
                  <p className="mt-1 text-[11px] text-muted">Section 194-O deduction</p>
                </div>

                <div className="rounded-[5px] border border-line bg-surface p-4 shadow-[var(--shadow-card)]">
                  <p className="text-[11px] text-muted">Seller discounts</p>
                  <p className="mt-1 text-xl font-bold text-wine tabular-nums">
                    -{formatPaise(earnings.seller_discount_paise)}
                  </p>
                  <p className="mt-1 text-[11px] text-muted">Shop-funded offers</p>
                </div>

                <div className="rounded-[5px] border border-wine/30 bg-sage-light/60 p-4 shadow-[var(--shadow-card)]">
                  <p className="text-[11px] font-semibold text-sage-ink">Net earnings</p>
                  <p className="mt-1 text-xl font-bold text-deep tabular-nums">
                    {formatPaise(earnings.net_earnings_paise)}
                  </p>
                  <p className="mt-1 text-[11px] text-muted">
                    {earnings.delivered_orders_count} delivered
                  </p>
                </div>
              </div>

              {activeTab === 'overview' ? (
                <section key="overview" className="msc-reveal mt-7 grid gap-6 lg:grid-cols-2">
                  <div className="msc-panel">
                    <h2 className="font-display text-xl font-semibold text-wine">Order summary</h2>
                    <dl className="mt-4 space-y-2 text-sm">
                      <div className="flex justify-between">
                        <dt className="text-muted">Total orders</dt>
                        <dd className="font-semibold tabular-nums">{earnings.total_orders}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-muted">Eligible active/delivered orders</dt>
                        <dd className="font-semibold tabular-nums">
                          {earnings.eligible_orders_count}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-muted">Cancelled orders</dt>
                        <dd className="font-semibold tabular-nums">
                          {earnings.cancelled_orders_count}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-muted">Returned / Refunded orders</dt>
                        <dd className="font-semibold tabular-nums">
                          {earnings.returned_or_refunded_orders_count}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="msc-panel">
                    <h2 className="font-display text-xl font-semibold text-wine">
                      Payout bank account
                    </h2>
                    {dashboard.bank_account_masked ? (
                      <div className="mt-4 space-y-1.5 text-sm">
                        <p>
                          <span className="text-muted">Account:</span>{' '}
                          <span className="font-semibold tabular-nums">
                            {dashboard.bank_account_masked.account_ref_masked}
                          </span>
                        </p>
                        <p>
                          <span className="text-muted">UPI ID:</span>{' '}
                          <span className="font-semibold">
                            {dashboard.bank_account_masked.upi_id}
                          </span>
                        </p>
                      </div>
                    ) : (
                      <p className="mt-4 text-xs text-muted">No bank account added yet.</p>
                    )}
                    <p className="mt-3 text-xs text-muted">
                      Payouts are released after the return window closes, minus commission and 0.1%
                      TDS under Section 194-O.
                    </p>
                  </div>
                </section>
              ) : null}

              {activeTab === 'orders' ? (
                <section className="mt-8 space-y-4">
                  <h2 className="font-display text-xl font-semibold text-wine">Incoming orders</h2>
                  {dashboard.orders.length === 0 ? (
                    <div className="msc-panel p-8 text-center text-xs text-muted">
                      No orders received yet.
                    </div>
                  ) : (
                    dashboard.orders.map((order) => (
                      <article key={order.order_id} className="msc-panel">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold text-deep">
                              Order #{order.order_id} · {order.customer_name}
                            </p>
                            <p className="text-xs text-muted">
                              {order.shop_name} · Status:{' '}
                              <span className="font-semibold text-wine">{order.status}</span>
                            </p>
                          </div>
                          <div className="text-right text-xs tabular-nums">
                            <p className="text-sm font-bold text-deep">
                              Gross: {formatPaise(order.gross_paise)}
                            </p>
                            <p className="text-muted">
                              Commission: -{formatPaise(order.commission_paise)} · TDS: -
                              {formatPaise(order.tds_paise)}
                            </p>
                            <p className="font-semibold text-sage-ink">
                              Net: {formatPaise(order.net_paise)}
                            </p>
                          </div>
                        </div>

                        <ul className="mt-3 divide-y divide-line border-t border-line text-xs">
                          {order.items.map((item) => (
                            <li key={item.id} className="flex justify-between py-2">
                              <span>
                                {item.title} ({item.size ?? '—'}, {item.colour ?? '—'}) ×{' '}
                                {item.quantity}
                              </span>
                              <span className="tabular-nums">
                                {formatPaise(item.line_total_paise)}
                              </span>
                            </li>
                          ))}
                        </ul>

                        <div className="mt-4 flex flex-wrap gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => onOpenPackingSlip(order.order_id)}
                          >
                            <Printer size={13} aria-hidden="true" />
                            Packing slip
                          </Button>
                          {order.status === 'PLACED' ? (
                            <Button
                              size="sm"
                              onClick={() => onUpdateOrderStatus(order.order_id, 'CONFIRMED')}
                            >
                              Confirm order
                            </Button>
                          ) : null}
                          {order.status === 'CONFIRMED' ? (
                            <Button
                              size="sm"
                              onClick={() => onUpdateOrderStatus(order.order_id, 'PACKED')}
                            >
                              Mark packed
                            </Button>
                          ) : null}
                          {order.status === 'PACKED' ? (
                            <Button
                              size="sm"
                              onClick={() => onUpdateOrderStatus(order.order_id, 'SHIPPED')}
                            >
                              Hand over to courier
                            </Button>
                          ) : null}
                        </div>
                      </article>
                    ))
                  )}
                </section>
              ) : null}

              {activeTab === 'stock' ? (
                <section className="mt-8">
                  <h2 className="font-display text-xl font-semibold text-wine">
                    Stock alerts (threshold ≤ {dashboard.low_stock_threshold})
                  </h2>
                  {dashboard.stock_alerts.length === 0 ? (
                    <div className="msc-panel mt-4 p-8 text-center text-xs text-muted">
                      All product variants are sufficiently stocked.
                    </div>
                  ) : (
                    <div className="msc-panel msc-tablewrap mt-4 !p-0">
                      <table className="msc-table">
                        <thead>
                          <tr>
                            <th className="px-4 py-3">Product</th>
                            <th className="px-4 py-3">SKU</th>
                            <th className="px-4 py-3">Variant</th>
                            <th className="px-4 py-3">Stock</th>
                            <th className="px-4 py-3">Alert</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {dashboard.stock_alerts.map((alert) => (
                            <tr key={alert.variant_id}>
                              <td className="px-4 py-3 font-medium text-deep">
                                {alert.product_title}
                              </td>
                              <td className="px-4 py-3 tabular-nums text-muted">{alert.sku}</td>
                              <td className="px-4 py-3">
                                {alert.size} / {alert.colour}
                              </td>
                              <td className="px-4 py-3 font-bold tabular-nums">{alert.stock}</td>
                              <td className="px-4 py-3">
                                <span
                                  className={
                                    alert.severity === 'out_of_stock'
                                      ? 'font-semibold text-danger'
                                      : 'font-semibold text-wine'
                                  }
                                >
                                  {alert.severity === 'out_of_stock' ? 'Out of stock' : 'Low stock'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              ) : null}

              {activeTab === 'payouts' ? (
                <section className="mt-8">
                  <h2 className="font-display text-xl font-semibold text-wine">
                    Payout statements
                  </h2>
                  {dashboard.payouts.length === 0 ? (
                    <div className="msc-panel mt-4 p-8 text-center text-xs text-muted">
                      No payout statements generated yet.
                    </div>
                  ) : (
                    <div className="msc-panel msc-tablewrap mt-4 !p-0">
                      <table className="msc-table">
                        <thead>
                          <tr>
                            <th className="px-4 py-3">Statement</th>
                            <th className="px-4 py-3">Gross</th>
                            <th className="px-4 py-3">Commission</th>
                            <th className="px-4 py-3">TDS / Deductions</th>
                            <th className="px-4 py-3">Net Payout</th>
                            <th className="px-4 py-3">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line tabular-nums">
                          {dashboard.payouts.map((payout) => (
                            <tr key={payout.id}>
                              <td className="px-4 py-3 font-medium text-deep">#{payout.id}</td>
                              <td className="px-4 py-3">{formatPaise(payout.gross_paise)}</td>
                              <td className="px-4 py-3 text-wine">
                                -{formatPaise(payout.commission_paise)}
                              </td>
                              <td className="px-4 py-3 text-wine">
                                -{formatPaise(payout.tax_deducted_paise)}
                              </td>
                              <td className="px-4 py-3 font-bold text-deep">
                                {formatPaise(payout.net_paise)}
                              </td>
                              <td className="px-4 py-3 capitalize font-semibold text-sage-ink">
                                {payout.status}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              ) : null}

              {activeTab === 'offers' ? (
                <section className="mt-8">
                  <h2 className="font-display text-xl font-semibold text-wine">Shop offers</h2>
                  {dashboard.shop_offers.length === 0 ? (
                    <div className="msc-panel mt-4 p-8 text-center text-xs text-muted">
                      No shop-level offers created yet.
                    </div>
                  ) : (
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      {dashboard.shop_offers.map((offer) => (
                        <article key={offer.id} className="msc-panel">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-mono text-sm font-bold text-wine">{offer.code}</p>
                              <p className="mt-0.5 text-xs text-muted capitalize">
                                {offer.type} · Min order {formatPaise(offer.min_order_paise)}
                              </p>
                            </div>
                            <span
                              className={
                                offer.active
                                  ? 'text-xs font-semibold text-sage-ink'
                                  : 'text-xs font-semibold text-muted'
                              }
                            >
                              {offer.active ? 'Active' : 'Paused'}
                            </span>
                          </div>
                          <div className="mt-4 flex justify-end">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => onToggleOffer(offer.id, !offer.active)}
                            >
                              {offer.active ? 'Pause offer' : 'Activate offer'}
                            </Button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              ) : null}

              {packingSlip ? (
                <section
                  aria-label="Packing slip preview"
                  className="mt-8 rounded-[13px] border border-wine/40 bg-surface p-6"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="font-display text-xl font-semibold text-deep">
                        Packing slip — Order #{packingSlip.order_id}
                      </h3>
                      <p className="text-xs text-muted">
                        {packingSlip.shop_name} · {packingSlip.shop_address},{' '}
                        {packingSlip.shop_city}
                      </p>
                    </div>
                    <Button variant="outline" size="sm" onClick={onClosePackingSlip}>
                      Close
                    </Button>
                  </div>
                  <div className="mt-4 grid gap-4 text-xs sm:grid-cols-2">
                    <div>
                      <p className="font-semibold text-deep">Ship to</p>
                      <p className="mt-1">{packingSlip.customer_name}</p>
                      {packingSlip.shipping_address ? (
                        <p className="text-muted">
                          {packingSlip.shipping_address.line1}, {packingSlip.shipping_address.city},{' '}
                          {packingSlip.shipping_address.state} -{' '}
                          {packingSlip.shipping_address.pincode}
                        </p>
                      ) : null}
                    </div>
                    <div className="sm:text-right">
                      <p className="font-semibold text-deep">Seller</p>
                      <p className="mt-1">{packingSlip.seller_legal_name}</p>
                      {packingSlip.seller_gstin ? (
                        <p className="text-muted">GSTIN: {packingSlip.seller_gstin}</p>
                      ) : null}
                    </div>
                  </div>
                </section>
              ) : null}
            </>
          )}
        </Container>
      </main>

      <Footer
        links={[
          { label: 'Home', href: '#home', onClick: () => onNavigate('home') },
          { label: 'Account', href: '#account', onClick: onOpenAccount },
        ]}
      />
    </div>
  );
}
