import { useState, type FormEvent } from 'react';
import { RefreshCw, Scissors } from 'lucide-react';
import type { QuotationStatus, StitchingStatus } from '../../../shared/constants.ts';
import {
  Button,
  Container,
  Footer,
  FormField,
  formatPaise,
  Header,
  type NavItem,
  TextInput,
} from '../../../shared/ui/index.ts';
import {
  calculateAdvancePaise,
  type CreateQuotationDto,
  type StitchRequestView,
} from '../schema/stitching.schema.ts';

const STITCHING_STATUS_LABEL: Record<StitchingStatus, string> = {
  QUOTE_REQUESTED: 'Quote requested',
  QUOTED: 'Quoted — awaiting customer',
  ACCEPTED: 'Accepted — ready for work',
  CUTTING: 'Cutting',
  STITCHING: 'Stitching',
  QUALITY_CHECK: 'Quality check',
  READY: 'Ready for delivery',
};

const QUOTATION_STATUS_LABEL: Record<QuotationStatus, string> = {
  sent: 'Sent',
  accepted: 'Accepted',
  declined: 'Declined',
  expired: 'Expired',
};

export interface TailorQuoteDraft {
  priceRupees: string;
  promisedDate: string;
  expiresAtLocal: string;
}

export interface TailorQuotesPageProps {
  navItems: NavItem[];
  isSignedIn: boolean;
  isTailor: boolean;
  tailorName?: string | null;
  cartCount: number;
  loading?: boolean;
  busyRequestId?: number | null;
  expiringBusy?: boolean;
  errorMessage?: string | null;
  statusMessage?: string | null;
  requests: StitchRequestView[];
  onNavigate: (id: string) => void;
  onOpenAccount: () => void;
  onOpenSignIn: () => void;
  onRefresh: () => void;
  onExpireOverdue: () => void;
  onSendQuotation: (requestId: number, dto: CreateQuotationDto) => void;
}

function defaultPromisedDate(): string {
  const target = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
  return target.toISOString().slice(0, 10);
}

function defaultExpiryLocal(): string {
  const target = new Date(Date.now() + 48 * 60 * 60 * 1000);
  return target.toISOString().slice(0, 16);
}

function formatUtcTimestamp(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) {
    return iso;
  }
  return new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

export function TailorQuotesPageView({
  navItems,
  isSignedIn,
  isTailor,
  tailorName = null,
  cartCount,
  loading = false,
  busyRequestId = null,
  expiringBusy = false,
  errorMessage = null,
  statusMessage = null,
  requests,
  onNavigate,
  onOpenAccount,
  onOpenSignIn,
  onRefresh,
  onExpireOverdue,
  onSendQuotation,
}: TailorQuotesPageProps) {
  const [drafts, setDrafts] = useState<Record<number, TailorQuoteDraft>>({});
  const [formErrors, setFormErrors] = useState<Record<number, string>>({});

  const getDraft = (requestId: number): TailorQuoteDraft =>
    drafts[requestId] ?? {
      priceRupees: '',
      promisedDate: defaultPromisedDate(),
      expiresAtLocal: defaultExpiryLocal(),
    };

  const updateDraft = (requestId: number, patch: Partial<TailorQuoteDraft>) => {
    setDrafts((prev) => ({
      ...prev,
      [requestId]: { ...getDraft(requestId), ...patch },
    }));
    if (formErrors[requestId]) {
      setFormErrors((prev) => {
        const next = { ...prev };
        delete next[requestId];
        return next;
      });
    }
  };

  const handleQuoteSubmit = (event: FormEvent<HTMLFormElement>, requestId: number) => {
    event.preventDefault();
    const draft = getDraft(requestId);
    const rupees = Number(draft.priceRupees);
    if (!Number.isFinite(rupees) || rupees < 1) {
      setFormErrors((prev) => ({
        ...prev,
        [requestId]: 'Enter a valid stitching quote price in rupees (at least ₹1).',
      }));
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.promisedDate)) {
      setFormErrors((prev) => ({
        ...prev,
        [requestId]: 'Select a valid promised delivery date.',
      }));
      return;
    }
    const expiryMs = Date.parse(
      draft.expiresAtLocal.endsWith('Z') ? draft.expiresAtLocal : `${draft.expiresAtLocal}:00.000Z`,
    );
    if (!Number.isFinite(expiryMs)) {
      setFormErrors((prev) => ({
        ...prev,
        [requestId]: 'Select a valid quotation expiry date and time.',
      }));
      return;
    }

    onSendQuotation(requestId, {
      price_paise: Math.round(rupees * 100),
      promised_date: draft.promisedDate,
      expires_at: new Date(expiryMs).toISOString(),
    });
  };

  return (
    <div className="min-h-screen bg-cream text-deep">
      <Header
        navItems={navItems}
        activeNavId="tailor"
        onNavigate={onNavigate}
        cartCount={cartCount}
        actionLabel={cartCount > 0 ? `Bag (${cartCount})` : 'Account'}
        onAction={onOpenAccount}
      />

      <main id="main-content" tabIndex={-1}>
        <Container className="min-h-[65vh] py-8 md:py-[42px]">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[3px] text-sage-ink">
                Tailor Workbench{tailorName ? ` · ${tailorName}` : ''}
              </p>
              <h1 className="mt-1 font-display text-[30px] font-semibold leading-tight text-wine md:text-[36px]">
                Stitching requests & quotations
              </h1>
              <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-muted">
                Review customer design photos and body measurements, then send price quotations with
                a promised delivery date and expiry window.
              </p>
            </div>

            {isSignedIn && isTailor ? (
              <div className="flex flex-wrap gap-2">
                <Button variant="soft" size="sm" onClick={onRefresh} disabled={loading}>
                  <RefreshCw size={14} aria-hidden="true" />
                  Refresh requests
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onExpireOverdue}
                  disabled={expiringBusy}
                >
                  {expiringBusy ? 'Checking...' : 'Check expired quotes'}
                </Button>
              </div>
            ) : null}
          </div>

          {statusMessage ? (
            <div
              role="status"
              className="mt-5 rounded-[3px] border border-sage-ink/20 bg-sage-light px-4 py-2.5 text-xs font-medium text-deep"
            >
              {statusMessage}
            </div>
          ) : null}

          {errorMessage ? (
            <div
              role="alert"
              className="mt-5 rounded-[3px] border border-danger/30 bg-[#fae8e7] px-4 py-2.5 text-xs font-medium text-danger"
            >
              {errorMessage}
            </div>
          ) : null}

          {!isSignedIn || !isTailor ? (
            <section className="msc-panel mt-8 px-4 py-12 text-center">
              <Scissors size={30} className="mx-auto text-sage" aria-hidden="true" />
              <h2 className="mt-3 font-display text-2xl font-semibold text-wine">
                {isSignedIn ? 'Tailor account required' : 'Sign in with your tailor account'}
              </h2>
              <p className="mx-auto mt-2 max-w-md text-xs text-muted">
                {isSignedIn
                  ? 'You are signed in as a customer. Switch to an approved tailor account to review assigned requests and send quotations.'
                  : 'Sign in as an approved tailor to inspect customer designs, view measurements, and send stitching quotations.'}
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <Button onClick={onOpenSignIn}>
                  {isSignedIn ? 'Switch account' : 'Sign in to continue'}
                </Button>
                <Button variant="outline" onClick={() => onNavigate('studio')}>
                  Open customer studio
                </Button>
              </div>
            </section>
          ) : loading ? (
            <p className="py-12 text-center text-xs text-muted">
              Loading assigned stitching requests...
            </p>
          ) : requests.length === 0 ? (
            <section className="msc-panel mt-8 px-4 py-12 text-center">
              <p className="text-xs text-muted">
                No custom stitching requests have been assigned to you yet.
              </p>
            </section>
          ) : (
            <ul className="mt-8 space-y-6">
              {requests.map((entry) => {
                const req = entry.stitch_request;
                const draft = getDraft(req.id);
                const submitting = busyRequestId === req.id;
                const canSendQuote = req.status === 'QUOTE_REQUESTED';

                return (
                  <li key={req.id} className="msc-panel">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-4">
                      <div>
                        <h2 className="font-display text-xl font-semibold text-wine tabular-nums">
                          Stitching Request #{req.id}
                        </h2>
                        <p className="mt-0.5 text-xs text-ink-soft">
                          {entry.customer_name ? `Customer: ${entry.customer_name} · ` : ''}
                          Fabric:{' '}
                          {req.fabric_source === 'customer'
                            ? 'Customer sends fabric'
                            : 'Seller supplies fabric'}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-wine">
                        {STITCHING_STATUS_LABEL[req.status]}
                      </span>
                    </div>

                    <div className="mt-5 grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
                      <div className="space-y-4">
                        {entry.measurement_profile ? (
                          <div>
                            <h3 className="text-xs font-semibold text-deep">
                              Measurement profile · {entry.measurement_profile.label} (
                              {entry.measurement_profile.unit})
                            </h3>
                            <p className="mt-1 text-xs text-ink-soft tabular-nums">
                              Bust {entry.measurement_profile.measurements.bust} · Waist{' '}
                              {entry.measurement_profile.measurements.waist} · Hip{' '}
                              {entry.measurement_profile.measurements.hip} · Length{' '}
                              {entry.measurement_profile.measurements.length}
                            </p>
                          </div>
                        ) : null}

                        {entry.design_images.length > 0 ? (
                          <div>
                            <h3 className="text-xs font-semibold text-deep">
                              Customer design photos
                            </h3>
                            <div className="mt-2 flex flex-wrap gap-2.5">
                              {entry.design_images.map((img, idx) => (
                                <img
                                  key={img.id}
                                  src={img.url}
                                  alt={`Stitch request ${req.id} reference ${idx + 1}`}
                                  referrerPolicy="no-referrer"
                                  className="h-20 w-20 rounded-[8px] border border-line object-cover"
                                />
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </div>

                      <div>
                        {canSendQuote ? (
                          <form
                            onSubmit={(e) => handleQuoteSubmit(e, req.id)}
                            noValidate
                            className="space-y-3 rounded-[10px] border border-line bg-cream p-4"
                          >
                            <h3 className="font-display text-lg font-semibold text-deep">
                              Send quotation
                            </h3>

                            {formErrors[req.id] ? (
                              <p role="alert" className="text-xs font-medium text-danger">
                                {formErrors[req.id]}
                              </p>
                            ) : null}

                            <FormField
                              label="Total stitching price (₹)"
                              htmlFor={`quote-price-${req.id}`}
                              required
                            >
                              <TextInput
                                id={`quote-price-${req.id}`}
                                type="number"
                                min={1}
                                step="1"
                                placeholder="e.g. 1450"
                                value={draft.priceRupees}
                                onChange={(e) =>
                                  updateDraft(req.id, { priceRupees: e.target.value })
                                }
                              />
                            </FormField>

                            <div className="grid gap-3 sm:grid-cols-2">
                              <FormField
                                label="Promised delivery date"
                                htmlFor={`quote-date-${req.id}`}
                                required
                              >
                                <TextInput
                                  id={`quote-date-${req.id}`}
                                  type="date"
                                  value={draft.promisedDate}
                                  onChange={(e) =>
                                    updateDraft(req.id, { promisedDate: e.target.value })
                                  }
                                />
                              </FormField>

                              <FormField
                                label="Quote valid until (UTC)"
                                htmlFor={`quote-expiry-${req.id}`}
                                required
                              >
                                <TextInput
                                  id={`quote-expiry-${req.id}`}
                                  type="datetime-local"
                                  value={draft.expiresAtLocal}
                                  onChange={(e) =>
                                    updateDraft(req.id, { expiresAtLocal: e.target.value })
                                  }
                                />
                              </FormField>
                            </div>

                            <div className="pt-1">
                              <Button type="submit" size="sm" disabled={submitting}>
                                {submitting ? 'Sending quotation...' : 'Send quotation'}
                              </Button>
                            </div>
                          </form>
                        ) : entry.quotations && entry.quotations.length > 0 ? (
                          <div className="space-y-3 rounded-[10px] border border-line bg-cream p-4">
                            <h3 className="font-display text-lg font-semibold text-deep">
                              Sent quotations
                            </h3>
                            <ul className="divide-y divide-line">
                              {entry.quotations.map((q) => (
                                <li key={q.id} className="py-2.5 first:pt-0 last:pb-0 text-xs">
                                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                                    <span className="font-semibold text-deep tabular-nums">
                                      Quotation #{q.id} · {formatPaise(q.price_paise)}
                                    </span>
                                    <span className="font-semibold text-wine">
                                      {QUOTATION_STATUS_LABEL[q.status]}
                                    </span>
                                  </div>
                                  <p className="mt-1 text-ink-soft tabular-nums">
                                    50% advance: {formatPaise(calculateAdvancePaise(q.price_paise))}{' '}
                                    · Promised {q.promised_date}
                                  </p>
                                  <p className="text-muted tabular-nums">
                                    Expires: {formatUtcTimestamp(q.expires_at)}
                                  </p>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Container>
      </main>

      <Footer
        links={[
          { label: 'Home', href: '#home', onClick: () => onNavigate('home') },
          { label: 'Shop', href: '#products', onClick: () => onNavigate('products') },
          { label: 'Custom Studio', href: '#studio', onClick: () => onNavigate('studio') },
          { label: 'Account', href: '#account', onClick: () => onNavigate('account') },
        ]}
      />
    </div>
  );
}
