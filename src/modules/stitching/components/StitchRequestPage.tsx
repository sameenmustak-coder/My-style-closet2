import type { ChangeEvent, FormEvent } from 'react';
import { Check, ImagePlus, Ruler, Scissors, Trash2 } from 'lucide-react';
import type { QuotationStatus, StitchingStatus } from '../../../shared/constants.ts';
import type { MeasurementProfile } from '../../../shared/repository/entities.ts';
import {
  Button,
  Container,
  Footer,
  formatPaise,
  Header,
  MobileBottomNav,
  type NavItem,
} from '../../../shared/ui/index.ts';
import type { TailorProfileView } from '../../tailors/service/tailor.service.ts';
import {
  calculateAdvancePaise,
  type FabricSource,
  MAX_DESIGN_IMAGES_PER_REQUEST,
  type StitchRequestView,
} from '../schema/stitching.schema.ts';

const STITCHING_STATUS_LABEL: Record<StitchingStatus, string> = {
  QUOTE_REQUESTED: 'Quote requested',
  QUOTED: 'Quotation received',
  ACCEPTED: 'Accepted',
  CUTTING: 'Cutting',
  STITCHING: 'Stitching',
  QUALITY_CHECK: 'Quality check',
  READY: 'Ready for delivery',
};

const QUOTATION_STATUS_LABEL: Record<QuotationStatus, string> = {
  sent: 'Sent — awaiting your response',
  accepted: 'Accepted',
  declined: 'Declined',
  expired: 'Expired',
};

function formatIsoTimestamp(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) {
    return iso;
  }
  return new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

export interface StitchRequestPageProps {
  navItems: NavItem[];
  isSignedIn: boolean;
  cartCount: number;
  loading?: boolean;
  uploadingImage?: boolean;
  submitting?: boolean;
  errorMessage?: string | null;
  statusMessage?: string | null;
  designImageUrls: string[];
  measurementProfiles: MeasurementProfile[];
  selectedMeasurementId: number | null;
  fabricSource: FabricSource;
  tailors: TailorProfileView[];
  selectedTailorId: number | null;
  requests: StitchRequestView[];
  busyQuotationId?: number | null;
  onNavigate: (id: string) => void;
  onOpenAccount: () => void;
  onOpenSignIn: () => void;
  onOpenMeasurements: () => void;
  onUploadDesignFile: (file: File) => void;
  onRemoveDesignUrl: (url: string) => void;
  onSelectMeasurement: (id: number) => void;
  onSelectFabricSource: (source: FabricSource) => void;
  onSelectTailor: (tailorId: number) => void;
  onSubmitRequest: () => void;
  onAcceptQuotation?: (requestId: number, quotationId: number) => void;
  onDeclineQuotation?: (requestId: number, quotationId: number) => void;
  onPlaceStitchOrder?: (requestId: number) => void;
}

const NOOP_QUOTATION_ACTION = () => {};

export function StitchRequestPageView({
  navItems,
  isSignedIn,
  cartCount,
  loading = false,
  uploadingImage = false,
  submitting = false,
  errorMessage = null,
  statusMessage = null,
  designImageUrls,
  measurementProfiles,
  selectedMeasurementId,
  fabricSource,
  tailors,
  selectedTailorId,
  requests,
  busyQuotationId = null,
  onNavigate,
  onOpenAccount,
  onOpenSignIn,
  onOpenMeasurements,
  onUploadDesignFile,
  onRemoveDesignUrl,
  onSelectMeasurement,
  onSelectFabricSource,
  onSelectTailor,
  onSubmitRequest,
  onAcceptQuotation = NOOP_QUOTATION_ACTION,
  onDeclineQuotation = NOOP_QUOTATION_ACTION,
  onPlaceStitchOrder,
}: StitchRequestPageProps) {
  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onUploadDesignFile(file);
    }
    event.target.value = '';
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmitRequest();
  };

  return (
    <div className="min-h-screen bg-cream text-deep">
      <Header
        navItems={navItems}
        activeNavId="studio"
        onNavigate={onNavigate}
        cartCount={cartCount}
        actionLabel={cartCount > 0 ? `Bag (${cartCount})` : 'Account'}
        onAction={onOpenAccount}
      />

      <main id="main-content" tabIndex={-1} className="msc-page msc-mobile-bottom-pad">
        <Container className="min-h-[65vh] py-8 md:py-[42px]">
          <div className="border-b border-line pb-5 text-center md:text-left">
            <p className="text-[10px] font-semibold uppercase tracking-[3px] text-sage-ink">
              Custom Stitching Studio
            </p>
            <h1 className="mt-1 font-display text-[30px] font-semibold leading-tight text-wine md:text-[36px]">
              Request custom stitching
            </h1>
            <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-muted">
              Upload reference design images, pick a saved measurement profile, choose who supplies
              the fabric, and select an approved tailor for a custom quotation.
            </p>
          </div>

          {statusMessage ? (
            <div
              role="status"
              className="msc-toast mt-5 rounded-[3px] border border-sage-ink/20 bg-sage-light px-4 py-2.5 text-xs font-medium text-deep"
            >
              {statusMessage}
            </div>
          ) : null}

          {errorMessage ? (
            <div
              role="alert"
              className="msc-toast mt-5 rounded-[3px] border border-danger/30 bg-[#fae8e7] px-4 py-2.5 text-xs font-medium text-danger"
            >
              {errorMessage}
            </div>
          ) : null}

          {!isSignedIn ? (
            <section className="msc-panel mt-8 px-4 py-12 text-center">
              <Scissors size={30} className="mx-auto text-sage" aria-hidden="true" />
              <h2 className="mt-3 font-display text-2xl font-semibold text-wine">
                Sign in to start a custom stitching request
              </h2>
              <p className="mx-auto mt-2 max-w-md text-xs text-muted">
                Sign in with your customer account to upload design photos, reuse your saved
                measurement profiles, and receive quotations from approved local tailors.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <Button onClick={onOpenSignIn}>Sign in to continue</Button>
                <Button variant="outline" onClick={() => onNavigate('products')}>
                  Browse ready-made styles
                </Button>
              </div>
            </section>
          ) : loading ? (
            <p className="py-12 text-center text-xs text-muted">Loading your stitching studio...</p>
          ) : (
            <div className="mt-7 grid items-start gap-6 lg:grid-cols-[1.25fr_0.75fr]">
              <form onSubmit={handleSubmit} noValidate className="msc-panel space-y-6 p-6 md:p-7">
                <section aria-labelledby="stitch-design-heading">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2
                        id="stitch-design-heading"
                        className="font-display text-xl font-semibold text-wine"
                      >
                        01. Upload design images
                      </h2>
                      <p className="mt-0.5 text-xs text-muted">
                        Upload 1 to {MAX_DESIGN_IMAGES_PER_REQUEST} JPEG, PNG, or WebP inspiration
                        or sketch photos.
                      </p>
                    </div>
                    <span className="text-xs font-medium text-sage-ink tabular-nums">
                      {designImageUrls.length} / {MAX_DESIGN_IMAGES_PER_REQUEST} uploaded
                    </span>
                  </div>

                  <div className="mt-4">
                    <label
                      htmlFor="stitch-design-upload"
                      className={[
                        'inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-[8px] border border-line bg-cream px-4 py-2 text-xs font-semibold text-deep transition hover:border-wine/60 hover:text-wine',
                        uploadingImage || designImageUrls.length >= MAX_DESIGN_IMAGES_PER_REQUEST
                          ? 'pointer-events-none opacity-50'
                          : '',
                      ].join(' ')}
                    >
                      <ImagePlus size={15} aria-hidden="true" />
                      <span>{uploadingImage ? 'Uploading image...' : 'Choose design photo'}</span>
                    </label>
                    <input
                      id="stitch-design-upload"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleFileChange}
                      disabled={
                        uploadingImage || designImageUrls.length >= MAX_DESIGN_IMAGES_PER_REQUEST
                      }
                      className="sr-only"
                    />
                  </div>

                  {designImageUrls.length > 0 ? (
                    <ul className="msc-stagger mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {designImageUrls.map((url, idx) => (
                        <li
                          key={url}
                          className="overflow-hidden rounded-[10px] border border-line bg-cream"
                        >
                          <div className="aspect-[4/3] w-full overflow-hidden bg-sage-light">
                            <img
                              src={url}
                              alt={`Uploaded design ${idx + 1}`}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          </div>
                          <div className="flex items-center justify-between px-2.5 py-1.5 text-xs">
                            <span className="font-medium text-ink-soft tabular-nums">
                              Design {idx + 1}
                            </span>
                            <button
                              type="button"
                              aria-label={`Remove design ${idx + 1}`}
                              onClick={() => onRemoveDesignUrl(url)}
                              className="inline-flex items-center gap-1 text-danger hover:underline"
                            >
                              <Trash2 size={12} aria-hidden="true" />
                              Remove
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 text-xs text-muted">
                      No design images uploaded yet. At least one design photo is required.
                    </p>
                  )}
                </section>

                <hr className="border-line" />

                <section aria-labelledby="stitch-measure-heading">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2
                        id="stitch-measure-heading"
                        className="font-display text-xl font-semibold text-wine"
                      >
                        02. Select measurement profile
                      </h2>
                      <p className="mt-0.5 text-xs text-muted">
                        Pick a saved measurement profile so your tailor quotes accurately.
                      </p>
                    </div>
                    <Button variant="soft" size="sm" type="button" onClick={onOpenMeasurements}>
                      <Ruler size={14} aria-hidden="true" />
                      Manage measurements
                    </Button>
                  </div>

                  {measurementProfiles.length > 0 ? (
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      {measurementProfiles.map((profile) => {
                        const selected = selectedMeasurementId === profile.id;
                        return (
                          <button
                            key={profile.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => onSelectMeasurement(profile.id)}
                            className={[
                              'rounded-[10px] border p-3.5 text-left transition focus-visible:outline-2 focus-visible:outline-wine',
                              selected
                                ? 'border-wine bg-cream'
                                : 'border-line bg-surface hover:border-wine/50',
                            ].join(' ')}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-deep">
                                {profile.label}
                              </span>
                              {selected ? (
                                <Check size={15} className="text-wine" aria-hidden="true" />
                              ) : null}
                            </div>
                            <p className="mt-1 text-xs text-muted tabular-nums">
                              Bust {profile.measurements.bust} · Waist {profile.measurements.waist}{' '}
                              · Hip {profile.measurements.hip} · Length{' '}
                              {profile.measurements.length} ({profile.unit})
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="mt-4 rounded-[10px] border border-line bg-cream p-4 text-xs text-ink-soft">
                      <p>You have not saved a measurement profile yet.</p>
                      <button
                        type="button"
                        onClick={onOpenMeasurements}
                        className="mt-2 font-semibold text-wine underline-offset-4 hover:underline"
                      >
                        Create a measurement profile first
                      </button>
                    </div>
                  )}
                </section>

                <hr className="border-line" />

                <section aria-labelledby="stitch-fabric-heading">
                  <h2
                    id="stitch-fabric-heading"
                    className="font-display text-xl font-semibold text-wine"
                  >
                    03. Choose fabric source
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">
                    Tell the tailor whether you will supply the fabric or want it sourced by the
                    seller.
                  </p>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {(
                      [
                        {
                          value: 'customer',
                          title: 'Customer sends fabric',
                          subtitle:
                            'I have my own cloth and will drop off or ship it to the tailor.',
                        },
                        {
                          value: 'seller',
                          title: 'Seller supplies fabric',
                          subtitle:
                            'Include matching boutique fabric with the stitching quotation.',
                        },
                      ] as const
                    ).map((option) => {
                      const active = fabricSource === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onSelectFabricSource(option.value)}
                          className={[
                            'rounded-[3px] border p-3.5 text-left transition focus-visible:outline-2 focus-visible:outline-wine',
                            active
                              ? 'border-wine bg-cream'
                              : 'border-line bg-surface hover:border-wine/50',
                          ].join(' ')}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-deep">{option.title}</span>
                            {active ? (
                              <Check size={15} className="text-wine" aria-hidden="true" />
                            ) : null}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-ink-soft">
                            {option.subtitle}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <hr className="border-line" />

                <section aria-labelledby="stitch-tailor-heading">
                  <h2
                    id="stitch-tailor-heading"
                    className="font-display text-xl font-semibold text-wine"
                  >
                    04. Choose an approved tailor
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">
                    Only admin-verified tailors can receive custom stitching quote requests.
                  </p>

                  {tailors.length > 0 ? (
                    <div className="mt-4 space-y-3">
                      {tailors.map((item) => {
                        const selected = selectedTailorId === item.tailor.id;
                        return (
                          <button
                            key={item.tailor.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => onSelectTailor(item.tailor.id)}
                            className={[
                              'w-full rounded-[3px] border p-4 text-left transition focus-visible:outline-2 focus-visible:outline-wine',
                              selected
                                ? 'border-wine bg-cream'
                                : 'border-line bg-surface hover:border-wine/50',
                            ].join(' ')}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-deep">{item.name}</span>
                              <span className="text-xs font-medium text-sage-ink tabular-nums">
                                {item.tailor.turnaround_days} days turnaround
                                {selected ? ' · Selected' : ''}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-muted">{item.tailor.service_area}</p>
                            {item.services.length > 0 ? (
                              <p className="mt-2 text-xs text-ink-soft tabular-nums">
                                {item.services
                                  .map(
                                    (s) =>
                                      `${s.garment_type} from ${formatPaise(s.base_price_paise)}`,
                                  )
                                  .join(' · ')}
                              </p>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="mt-4 text-xs text-muted">
                      No approved tailors are available right now.
                    </p>
                  )}
                </section>

                <div className="pt-2">
                  <Button type="submit" disabled={submitting || uploadingImage}>
                    {submitting ? 'Submitting request...' : 'Request stitching quote'}
                  </Button>
                </div>
              </form>

              <aside aria-labelledby="my-stitch-requests-heading" className="msc-panel">
                <h2
                  id="my-stitch-requests-heading"
                  className="font-display text-xl font-semibold text-wine"
                >
                  Your stitching requests
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  Track submitted requests awaiting tailor quotations.
                </p>

                {requests.length > 0 ? (
                  <ul className="mt-5 divide-y divide-line">
                    {requests.map((entry) => (
                      <li key={entry.stitch_request.id} className="py-4 first:pt-0 last:pb-0">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <p className="text-sm font-semibold text-deep tabular-nums">
                            Request #{entry.stitch_request.id}
                          </p>
                          <span className="text-xs font-semibold text-wine">
                            {STITCHING_STATUS_LABEL[entry.stitch_request.status]}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-ink-soft">
                          Tailor:{' '}
                          {entry.tailor?.name ?? `Tailor #${entry.stitch_request.tailor_id}`}
                          {' · '}
                          Fabric:{' '}
                          {entry.stitch_request.fabric_source === 'customer'
                            ? 'Customer supplied'
                            : 'Seller supplied'}
                        </p>
                        {entry.measurement_profile ? (
                          <p className="mt-1 text-xs text-muted">
                            Fit profile: {entry.measurement_profile.label} (
                            {entry.measurement_profile.unit})
                          </p>
                        ) : null}
                        {entry.design_images.length > 0 ? (
                          <div className="mt-2.5 flex flex-wrap gap-2">
                            {entry.design_images.map((img, i) => (
                              <img
                                key={img.id}
                                src={img.url}
                                alt={`Request ${entry.stitch_request.id} design ${i + 1}`}
                                referrerPolicy="no-referrer"
                                className="h-14 w-14 rounded-[6px] border border-line object-cover"
                              />
                            ))}
                          </div>
                        ) : null}

                        {entry.quotations && entry.quotations.length > 0 ? (
                          <div className="mt-3 space-y-2.5 border-t border-line pt-3">
                            {entry.quotations.map((quotation) => {
                              const advancePaise = calculateAdvancePaise(quotation.price_paise);
                              const canRespond =
                                quotation.status === 'sent' &&
                                entry.stitch_request.status === 'QUOTED';
                              const busy = busyQuotationId === quotation.id;
                              return (
                                <div key={quotation.id} className="space-y-1.5 text-xs">
                                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                                    <span className="font-semibold text-deep tabular-nums">
                                      Quotation #{quotation.id} ·{' '}
                                      {formatPaise(quotation.price_paise)}
                                    </span>
                                    <span className="font-medium text-sage-ink">
                                      {QUOTATION_STATUS_LABEL[quotation.status]}
                                    </span>
                                  </div>
                                  <p className="text-ink-soft tabular-nums">
                                    50% advance on acceptance: {formatPaise(advancePaise)} ·
                                    Promised by {quotation.promised_date}
                                  </p>
                                  <p className="text-muted tabular-nums">
                                    Valid until: {formatIsoTimestamp(quotation.expires_at)}
                                  </p>
                                  {canRespond ? (
                                    <div className="flex flex-wrap gap-2 pt-1">
                                      <Button
                                        size="sm"
                                        type="button"
                                        disabled={busy}
                                        onClick={() =>
                                          onAcceptQuotation(entry.stitch_request.id, quotation.id)
                                        }
                                      >
                                        {busy ? 'Updating...' : 'Accept quotation'}
                                      </Button>
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        type="button"
                                        disabled={busy}
                                        onClick={() =>
                                          onDeclineQuotation(entry.stitch_request.id, quotation.id)
                                        }
                                      >
                                        Decline
                                      </Button>
                                    </div>
                                  ) : null}
                                  {quotation.status === 'accepted' &&
                                  entry.stitch_request.status === 'ACCEPTED' ? (
                                    entry.stitch_request.order_id != null ? (
                                      <p className="pt-1 font-semibold text-sage-ink tabular-nums">
                                        Order #{entry.stitch_request.order_id} placed (PLACED)
                                      </p>
                                    ) : onPlaceStitchOrder ? (
                                      <div className="pt-1">
                                        <Button
                                          size="sm"
                                          type="button"
                                          onClick={() =>
                                            onPlaceStitchOrder(entry.stitch_request.id)
                                          }
                                        >
                                          Place stitching order ({formatPaise(advancePaise)}{' '}
                                          advance)
                                        </Button>
                                      </div>
                                    ) : null
                                  ) : null}
                                </div>
                              );
                            })}
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-5 text-sm text-muted">
                    You have not submitted any custom stitching requests yet.
                  </p>
                )}
              </aside>
            </div>
          )}
        </Container>
      </main>

      <MobileBottomNav
        activeId="studio"
        cartCount={cartCount}
        onHome={() => onNavigate('home')}
        onShop={() => onNavigate('products')}
        onWishlist={() => onNavigate('wishlist')}
        onCart={() => onNavigate('cart')}
        onProfile={onOpenAccount}
      />

      <Footer
        links={[
          { label: 'Home', href: '#home', onClick: () => onNavigate('home') },
          { label: 'Shop', href: '#products', onClick: () => onNavigate('products') },
          { label: 'Tailor Workbench', href: '#tailor', onClick: () => onNavigate('tailor') },
          { label: 'Account', href: '#account', onClick: () => onNavigate('account') },
        ]}
      />
    </div>
  );
}
