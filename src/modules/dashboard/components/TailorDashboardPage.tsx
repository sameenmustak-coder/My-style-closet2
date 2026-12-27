import { RefreshCw, Scissors } from 'lucide-react';
import {
  Button,
  Container,
  Footer,
  formatPaise,
  Header,
  type NavItem,
} from '../../../shared/ui/index.ts';
import type { TailorDashboardView } from '../schema/dashboard.schema.ts';

export interface TailorDashboardViewProps {
  navItems: NavItem[];
  dashboard: TailorDashboardView | null;
  loading?: boolean;
  errorMessage?: string | null;
  cartCount?: number;
  onNavigate: (id: string) => void;
  onRefresh?: () => void;
  onOpenWorkbench?: () => void;
  onOpenAccount?: () => void;
}

const NOOP = () => {};

export function TailorDashboardView({
  navItems,
  dashboard,
  loading = false,
  errorMessage = null,
  cartCount = 0,
  onNavigate,
  onRefresh = NOOP,
  onOpenWorkbench = NOOP,
  onOpenAccount = NOOP,
}: TailorDashboardViewProps) {
  const earnings = dashboard?.earnings;

  return (
    <div className="min-h-screen bg-cream text-deep">
      <Header
        navItems={navItems}
        activeNavId="tailor-dashboard"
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
                Tailor Dashboard
              </p>
              <h1 className="mt-1 font-display text-[30px] font-semibold leading-tight text-wine md:text-[36px]">
                {dashboard?.name ?? 'Tailor Studio'}
              </h1>
              {dashboard ? (
                <p className="mt-1 text-[11px] text-muted">
                  Status:{' '}
                  <span className="font-semibold capitalize">{dashboard.tailor.status}</span> ·
                  Service area: {dashboard.tailor.service_area} · Turnaround:{' '}
                  {dashboard.tailor.turnaround_days} days
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={onRefresh}>
                <RefreshCw size={14} aria-hidden="true" />
                Refresh
              </Button>
              <Button size="sm" onClick={onOpenWorkbench}>
                <Scissors size={14} aria-hidden="true" />
                Open quotation workbench
              </Button>
            </div>
          </div>

          {errorMessage ? (
            <div
              role="alert"
              className="mt-4 rounded-[3px] border border-danger/30 bg-[#fae8e7] px-4 py-2.5 text-xs font-medium text-danger"
            >
              {errorMessage}
            </div>
          ) : null}

          {loading ? (
            <div className="msc-panel mt-8 p-12 text-center text-xs text-muted">
              Loading tailor dashboard...
            </div>
          ) : !dashboard || !earnings ? (
            <div className="msc-panel mt-8 p-12 text-center text-xs text-muted">
              No tailor dashboard data available.
            </div>
          ) : (
            <>
              <div className="msc-stagger mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-[5px] border border-line bg-surface p-4 shadow-[var(--shadow-card)]">
                  <p className="text-[11px] text-muted">Gross stitching value</p>
                  <p className="mt-1 text-xl font-bold text-deep tabular-nums">
                    {formatPaise(earnings.gross_earnings_paise)}
                  </p>
                  <p className="mt-1 text-[11px] text-muted">
                    {earnings.total_requests} total requests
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

                <div className="rounded-[5px] border border-wine/30 bg-sage-light/60 p-4 shadow-[var(--shadow-card)]">
                  <p className="text-[11px] font-semibold text-sage-ink">Net earnings</p>
                  <p className="mt-1 text-xl font-bold text-deep tabular-nums">
                    {formatPaise(earnings.net_earnings_paise)}
                  </p>
                  <p className="mt-1 text-[11px] text-muted">
                    {earnings.active_jobs_count} active · {earnings.completed_jobs_count} ready
                  </p>
                </div>
              </div>

              <div className="mt-7 grid gap-6 lg:grid-cols-3">
                <section className="msc-panel lg:col-span-2">
                  <h2 className="font-display text-xl font-semibold text-wine">
                    Stitching queue ({dashboard.requests.length})
                  </h2>
                  {dashboard.requests.length === 0 ? (
                    <p className="mt-4 text-xs text-muted">No stitching requests assigned yet.</p>
                  ) : (
                    <ul className="mt-4 divide-y divide-line text-xs">
                      {dashboard.requests.map((req) => (
                        <li key={req.stitch_request_id} className="py-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-deep">
                              Request #{req.stitch_request_id} · {req.customer_name}
                            </span>
                            <span className="font-semibold text-wine">{req.status}</span>
                          </div>
                          {req.notes ? <p className="mt-1 text-muted">{req.notes}</p> : null}
                          {req.quoted_price_paise !== null ? (
                            <p className="mt-1 tabular-nums text-sage-ink">
                              Quote: {formatPaise(req.quoted_price_paise)} (Advance:{' '}
                              {formatPaise(req.advance_paise ?? 0)} · Balance:{' '}
                              {formatPaise(req.balance_paise ?? 0)})
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="msc-panel">
                  <h2 className="font-display text-xl font-semibold text-wine">
                    Services & pricing
                  </h2>
                  {dashboard.services.length === 0 ? (
                    <p className="mt-4 text-xs text-muted">No garment services configured yet.</p>
                  ) : (
                    <ul className="mt-4 divide-y divide-line text-xs">
                      {dashboard.services.map((svc) => (
                        <li key={svc.id} className="flex justify-between py-2.5">
                          <span className="font-medium text-deep">{svc.garment_type}</span>
                          <span className="tabular-nums text-muted">
                            {formatPaise(svc.base_price_paise)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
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
