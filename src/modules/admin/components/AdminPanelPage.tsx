import {
  Activity,
  BarChart3,
  FileText,
  Percent,
  ShieldAlert,
  ShieldCheck,
  Store,
  Tag,
} from 'lucide-react';
import {
  Button,
  Container,
  Footer,
  formatPaise,
  Header,
  type NavItem,
} from '../../../shared/ui/index.ts';
import type { AdminOverviewPayload } from '../schema/admin.schema.ts';

export type AdminPanelTab =
  | 'reports'
  | 'approvals'
  | 'commission'
  | 'offers'
  | 'monitor'
  | 'disputes'
  | 'moderation'
  | 'audit';

export interface AdminPanelViewProps {
  navItems: NavItem[];
  activeTab: AdminPanelTab;
  data: AdminOverviewPayload | null;
  loading?: boolean;
  errorMessage?: string | null;
  statusMessage?: string | null;
  onNavigate: (id: string) => void;
  onTabChange: (tab: AdminPanelTab) => void;
  onApproveSeller?: (sellerId: number) => void;
  onRejectSeller?: (sellerId: number) => void;
  onApproveTailor?: (tailorId: number) => void;
  onRejectTailor?: (tailorId: number) => void;
  onResolveDispute?: (returnRequestId: number, decision: 'refund' | 'rework' | 'reject') => void;
  onModerateReview?: (reviewId: number, action: 'approve' | 'remove') => void;
  onModerateProduct?: (productId: number, status: 'active' | 'hidden') => void;
}

const NOOP = () => {};

const TABS: Array<{ id: AdminPanelTab; label: string; icon: typeof BarChart3 }> = [
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'approvals', label: 'Approvals', icon: ShieldCheck },
  { id: 'commission', label: 'Commission', icon: Percent },
  { id: 'offers', label: 'Offers', icon: Tag },
  { id: 'monitor', label: 'Orders & Payments', icon: Activity },
  { id: 'disputes', label: 'Disputes', icon: ShieldAlert },
  { id: 'moderation', label: 'Moderation & Own', icon: Store },
  { id: 'audit', label: 'Audit Log', icon: FileText },
];

export function AdminPanelView({
  navItems,
  activeTab,
  data,
  loading = false,
  errorMessage = null,
  statusMessage = null,
  onNavigate,
  onTabChange,
  onApproveSeller = NOOP,
  onRejectSeller = NOOP,
  onApproveTailor = NOOP,
  onRejectTailor = NOOP,
  onResolveDispute = NOOP,
  onModerateReview = NOOP,
  onModerateProduct = NOOP,
}: AdminPanelViewProps) {
  return (
    <div className="min-h-screen bg-cream text-deep">
      <Header
        navItems={navItems}
        activeNavId="admin"
        onNavigate={onNavigate}
        actionLabel="Account"
        onAction={() => onNavigate('account')}
      />

      <main id="main-content" tabIndex={-1}>
        <Container className="msc-page min-h-[65vh] py-8 md:py-[42px]">
          <div className="border-b border-line pb-5">
            <p className="text-[10px] font-semibold uppercase tracking-[3px] text-sage-ink">
              Platform Administration
            </p>
            <h1 className="mt-1 font-display text-[30px] font-semibold leading-tight text-wine md:text-[36px]">
              Admin Panel
            </h1>
            <p className="mt-1 text-xs text-muted">
              Every administrative action is role-restricted and recorded in the audit log.
            </p>
          </div>

          {errorMessage ? (
            <div
              role="alert"
              className="msc-toast mt-4 rounded-[3px] border border-danger/30 bg-[#fae8e7] px-4 py-2.5 text-xs font-medium text-danger"
            >
              {errorMessage}
            </div>
          ) : null}

          {statusMessage ? (
            <div
              role="status"
              aria-live="polite"
              className="msc-toast mt-4 rounded-[3px] border border-sage-ink/20 bg-sage-light px-4 py-2.5 text-xs font-medium text-deep"
            >
              {statusMessage}
            </div>
          ) : null}

          <div
            role="tablist"
            aria-label="Admin sections"
            className="mt-6 flex flex-wrap gap-2 border-b border-line pb-3"
          >
            {TABS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onTabChange(id)}
                  className={`inline-flex items-center gap-1.5 rounded-[3px] border px-3 py-1.5 text-[11px] font-semibold transition focus-visible:outline-2 focus-visible:outline-wine ${
                    active
                      ? 'border-wine bg-wine text-white'
                      : 'border-line bg-surface text-deep hover:border-wine hover:text-wine'
                  }`}
                >
                  <Icon size={13} aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>

          {loading ? (
            <div className="msc-panel mt-8 p-12 text-center text-xs text-muted">
              Loading admin console...
            </div>
          ) : !data ? (
            <div className="msc-panel mt-8 p-12 text-center text-xs text-muted">
              No administrative data available.
            </div>
          ) : (
            <div key={activeTab} className="msc-reveal mt-6 space-y-6">
              {activeTab === 'reports' ? (
                <>
                  <div className="msc-stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-[5px] border border-line bg-surface p-4 shadow-[var(--shadow-card)]">
                      <p className="text-[11px] text-muted">Gross sales</p>
                      <p className="mt-1 text-xl font-bold text-deep tabular-nums">
                        {formatPaise(data.reports.sales.gross_sales_paise)}
                      </p>
                      <p className="mt-1 text-[11px] text-muted">
                        {data.reports.sales.total_orders} orders (
                        {data.reports.sales.delivered_orders} delivered)
                      </p>
                    </div>
                    <div className="rounded-[5px] border border-line bg-surface p-4 shadow-[var(--shadow-card)]">
                      <p className="text-[11px] text-muted">Platform commission</p>
                      <p className="mt-1 text-xl font-bold text-wine tabular-nums">
                        {formatPaise(data.reports.sales.platform_commission_paise)}
                      </p>
                      <p className="mt-1 text-[11px] text-muted">
                        Refunds: {formatPaise(data.reports.sales.total_refunded_paise)}
                      </p>
                    </div>
                    <div className="rounded-[5px] border border-line bg-surface p-4 shadow-[var(--shadow-card)]">
                      <p className="text-[11px] text-muted">Return rate</p>
                      <p className="mt-1 text-xl font-bold text-deep tabular-nums">
                        {data.reports.sales.return_rate_percent}%
                      </p>
                      <p className="mt-1 text-[11px] text-muted">
                        {data.reports.open_disputes_count} open disputes
                      </p>
                    </div>
                    <div className="rounded-[5px] border border-wine/30 bg-sage-light/60 p-4 shadow-[var(--shadow-card)]">
                      <p className="text-[11px] font-semibold text-sage-ink">Pending approvals</p>
                      <p className="mt-1 text-xl font-bold text-deep tabular-nums">
                        {data.reports.pending_seller_approvals +
                          data.reports.pending_tailor_approvals}
                      </p>
                      <p className="mt-1 text-[11px] text-muted">
                        {data.reports.pending_seller_approvals} sellers ·{' '}
                        {data.reports.pending_tailor_approvals} tailors
                      </p>
                    </div>
                  </div>

                  <section className="msc-panel">
                    <h2 className="font-display text-xl font-semibold text-wine">Top sellers</h2>
                    {data.reports.top_sellers.length === 0 ? (
                      <p className="mt-3 text-xs text-muted">No seller sales recorded yet.</p>
                    ) : (
                      <ul className="mt-4 divide-y divide-line text-xs">
                        {data.reports.top_sellers.map((row) => (
                          <li key={row.seller_id} className="flex flex-wrap justify-between py-2.5">
                            <span className="font-semibold text-deep">{row.legal_name}</span>
                            <span className="tabular-nums text-muted">
                              {row.orders_count} orders · {formatPaise(row.gross_sales_paise)} sales
                              · {formatPaise(row.commission_paise)} fee
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </>
              ) : null}

              {activeTab === 'approvals' ? (
                <div className="grid gap-6 lg:grid-cols-2">
                  <section className="msc-panel">
                    <h2 className="font-display text-xl font-semibold text-wine">
                      Pending sellers ({data.approvals.sellers.length})
                    </h2>
                    {data.approvals.sellers.length === 0 ? (
                      <p className="mt-3 text-xs text-muted">No pending seller approvals.</p>
                    ) : (
                      <ul className="mt-4 divide-y divide-line text-xs">
                        {data.approvals.sellers.map((seller) => (
                          <li
                            key={seller.id}
                            className="flex flex-wrap items-center justify-between gap-2 py-3"
                          >
                            <div>
                              <p className="font-semibold text-deep">{seller.legal_name}</p>
                              <p className="text-muted">GSTIN: {seller.gstin ?? 'Not provided'}</p>
                            </div>
                            <div className="flex gap-2">
                              <Button size="sm" onClick={() => onApproveSeller(seller.id)}>
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => onRejectSeller(seller.id)}
                              >
                                Reject
                              </Button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>

                  <section className="msc-panel">
                    <h2 className="font-display text-xl font-semibold text-wine">
                      Pending tailors ({data.approvals.tailors.length})
                    </h2>
                    {data.approvals.tailors.length === 0 ? (
                      <p className="mt-3 text-xs text-muted">No pending tailor approvals.</p>
                    ) : (
                      <ul className="mt-4 divide-y divide-line text-xs">
                        {data.approvals.tailors.map((tailor) => (
                          <li
                            key={tailor.id}
                            className="flex flex-wrap items-center justify-between gap-2 py-3"
                          >
                            <div>
                              <p className="font-semibold text-deep">Tailor #{tailor.id}</p>
                              <p className="text-muted">Area: {tailor.service_area}</p>
                            </div>
                            <div className="flex gap-2">
                              <Button size="sm" onClick={() => onApproveTailor(tailor.id)}>
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => onRejectTailor(tailor.id)}
                              >
                                Reject
                              </Button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>
              ) : null}

              {activeTab === 'commission' ? (
                <section className="msc-panel">
                  <h2 className="font-display text-xl font-semibold text-wine">
                    Commission settings
                  </h2>
                  <p className="mt-2 text-sm text-ink-soft">
                    Global default commission:{' '}
                    <span className="font-semibold text-wine tabular-nums">
                      {data.commission.default_commission_percent}%
                    </span>
                  </p>
                  <div className="mt-5 grid gap-6 md:grid-cols-2">
                    <div>
                      <h3 className="text-xs font-semibold tracking-wide text-sage-ink uppercase">
                        Category overrides ({data.commission.category_commissions.length})
                      </h3>
                      <ul className="mt-2 divide-y divide-line text-xs">
                        {data.commission.category_commissions.map((cat) => (
                          <li key={cat.category_id} className="flex justify-between py-2">
                            <span>{cat.category_name}</span>
                            <span className="font-semibold tabular-nums">
                              {cat.commission_percent}%
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <h3 className="text-xs font-semibold tracking-wide text-sage-ink uppercase">
                        Seller rates ({data.commission.seller_commissions.length})
                      </h3>
                      <ul className="mt-2 divide-y divide-line text-xs">
                        {data.commission.seller_commissions.map((s) => (
                          <li key={s.seller_id} className="flex justify-between py-2">
                            <span>{s.legal_name}</span>
                            <span className="font-semibold tabular-nums">
                              {s.commission_percent}%
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </section>
              ) : null}

              {activeTab === 'offers' ? (
                <section className="msc-panel">
                  <h2 className="font-display text-xl font-semibold text-wine">
                    Platform & seller offers ({data.offers.length})
                  </h2>
                  {data.offers.length === 0 ? (
                    <p className="mt-3 text-xs text-muted">No coupons configured.</p>
                  ) : (
                    <ul className="mt-4 divide-y divide-line text-xs">
                      {data.offers.map((offer) => (
                        <li key={offer.id} className="flex flex-wrap justify-between py-2.5">
                          <span className="font-semibold text-deep">
                            {offer.code} · {offer.type} ({offer.funded_by})
                          </span>
                          <span className="tabular-nums text-muted">
                            {offer.active === false ? 'Paused' : 'Active'} · Limit:{' '}
                            {offer.usage_limit}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ) : null}

              {activeTab === 'monitor' ? (
                <section className="msc-panel">
                  <h2 className="font-display text-xl font-semibold text-wine">
                    Orders & payments monitor
                  </h2>
                  <div className="mt-4 grid gap-3 sm:grid-cols-4 text-xs">
                    <div className="rounded-[5px] border border-line bg-cream p-3">
                      Orders:{' '}
                      <strong className="tabular-nums">{data.monitor.summary.total_orders}</strong>
                    </div>
                    <div className="rounded-[5px] border border-line bg-cream p-3">
                      Paid payments:{' '}
                      <strong className="tabular-nums">{data.monitor.summary.paid_payments}</strong>
                    </div>
                    <div className="rounded-[5px] border border-line bg-cream p-3">
                      Failed payments:{' '}
                      <strong className="tabular-nums">
                        {data.monitor.summary.failed_payments}
                      </strong>
                    </div>
                    <div className="rounded-[5px] border border-line bg-cream p-3">
                      Shipments:{' '}
                      <strong className="tabular-nums">
                        {data.monitor.summary.total_shipments}
                      </strong>
                    </div>
                  </div>
                </section>
              ) : null}

              {activeTab === 'disputes' ? (
                <section className="msc-panel">
                  <h2 className="font-display text-xl font-semibold text-wine">
                    Disputes, returns & rework ({data.disputes.length})
                  </h2>
                  {data.disputes.length === 0 ? (
                    <p className="mt-3 text-xs text-muted">No dispute or return cases found.</p>
                  ) : (
                    <ul className="mt-4 divide-y divide-line text-xs">
                      {data.disputes.map((d) => (
                        <li
                          key={d.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-3"
                        >
                          <div>
                            <p className="font-semibold text-deep">
                              Order #{d.order_id} · {d.customer_name} ({d.status})
                            </p>
                            <p className="text-muted">{d.reason}</p>
                          </div>
                          <div className="flex gap-2">
                            <Button size="sm" onClick={() => onResolveDispute(d.id, 'refund')}>
                              Refund
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => onResolveDispute(d.id, 'rework')}
                            >
                              Rework
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => onResolveDispute(d.id, 'reject')}
                            >
                              Reject
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ) : null}

              {activeTab === 'moderation' ? (
                <div className="grid gap-6 lg:grid-cols-2">
                  <section className="msc-panel">
                    <h2 className="font-display text-xl font-semibold text-wine">
                      Flagged reviews ({data.flagged_reviews.length})
                    </h2>
                    {data.flagged_reviews.length === 0 ? (
                      <p className="mt-3 text-xs text-muted">No flagged reviews.</p>
                    ) : (
                      <ul className="mt-4 divide-y divide-line text-xs">
                        {data.flagged_reviews.map((rev) => (
                          <li
                            key={rev.id}
                            className="flex flex-wrap items-center justify-between gap-2 py-3"
                          >
                            <p className="text-ink-soft">{rev.comment}</p>
                            <div className="flex gap-2">
                              <Button size="sm" onClick={() => onModerateReview(rev.id, 'approve')}>
                                Keep
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => onModerateReview(rev.id, 'remove')}
                              >
                                Remove
                              </Button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>

                  <section className="msc-panel">
                    <h2 className="font-display text-xl font-semibold text-wine">
                      Platform&apos;s own products ({data.platform_products.length})
                    </h2>
                    {data.platform_products.length === 0 ? (
                      <p className="mt-3 text-xs text-muted">No platform-owned products yet.</p>
                    ) : (
                      <ul className="mt-4 divide-y divide-line text-xs">
                        {data.platform_products.map((prod) => (
                          <li
                            key={prod.id}
                            className="flex flex-wrap items-center justify-between gap-2 py-3"
                          >
                            <span className="font-semibold text-deep">
                              {prod.title} ({prod.status})
                            </span>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                onModerateProduct(
                                  prod.id,
                                  prod.status === 'active' ? 'hidden' : 'active',
                                )
                              }
                            >
                              {prod.status === 'active' ? 'Hide' : 'Activate'}
                            </Button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>
              ) : null}

              {activeTab === 'audit' ? (
                <section className="msc-panel">
                  <h2 className="font-display text-xl font-semibold text-wine">
                    Audit log ({data.audit_logs.length})
                  </h2>
                  {data.audit_logs.length === 0 ? (
                    <p className="mt-3 text-xs text-muted">No audit log entries recorded yet.</p>
                  ) : (
                    <ul className="mt-4 divide-y divide-line text-xs">
                      {data.audit_logs.map((log) => (
                        <li key={log.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                          <span>
                            <strong className="text-deep">{log.action}</strong> on {log.entity}#
                            {log.entity_id}
                          </span>
                          <span className="text-muted">
                            {log.actor_name} ({log.actor_role})
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ) : null}
            </div>
          )}
        </Container>
      </main>

      <Footer
        links={[
          { label: 'Home', href: '#home', onClick: () => onNavigate('home') },
          { label: 'Account', href: '#account', onClick: () => onNavigate('account') },
        ]}
      />
    </div>
  );
}
