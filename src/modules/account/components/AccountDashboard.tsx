import type { FormEvent } from 'react';
import { Bell, Heart, LogOut, MapPin, Package, Ruler, User } from 'lucide-react';
import type { PaymentMethod } from '../../../shared/index.ts';
import type {
  Address,
  MeasurementProfile,
  Notification,
} from '../../../shared/repository/entities.ts';
import {
  Button,
  Container,
  Footer,
  FormField,
  formatPaise,
  Header,
  MobileBottomNav,
  type NavItem,
  SelectInput,
  TextInput,
} from '../../../shared/ui/index.ts';
import type { OrderDetailView } from '../../orders/schema/order.schema.ts';
import {
  EMPTY_MEASUREMENT_DRAFT,
  type MeasurementDraft,
  MeasurementProfilesPanel,
} from '../../measurements/components/MeasurementProfilesPanel.tsx';
import type {
  MeasurementFieldKey,
  MeasurementUnit,
} from '../../measurements/schema/measurement.schema.ts';
import type { FieldErrors } from '../services/validators.ts';

export type AccountTab = 'profile' | 'addresses' | 'measurements' | 'orders' | 'notifications';

export interface ProfileDraft {
  name: string;
  email: string;
  birth_date: string;
  preferred_language: 'en' | 'kn' | 'hi';
}

export interface AddressDraft {
  id: number | null;
  label: string;
  line1: string;
  city: string;
  state: string;
  pincode: string;
  is_default: boolean;
}

export interface AccountDashboardViewProps {
  navItems: NavItem[];
  activeTab: AccountTab;
  userEmail?: string;
  userPhone?: string | null;
  userName: string;
  cartCount: number;
  profileDraft: ProfileDraft;
  profileErrors: FieldErrors;
  profileSaving?: boolean;
  addresses: Address[];
  addressFormOpen: boolean;
  addressDraft: AddressDraft;
  addressErrors: FieldErrors;
  addressSaving?: boolean;
  pendingDeleteId: number | null;
  statusMessage: string | null;
  errorMessage: string | null;
  loading?: boolean;
  onNavigate: (id: string) => void;
  onTabChange: (tab: AccountTab) => void;
  onLogout: () => void;
  onProfileChange: (patch: Partial<ProfileDraft>) => void;
  onProfileSave: () => void;
  onOpenNewAddress: () => void;
  onEditAddress: (address: Address) => void;
  onCloseAddressForm: () => void;
  onAddressChange: (patch: Partial<AddressDraft>) => void;
  onAddressSave: () => void;
  onSetDefaultAddress: (id: number) => void;
  onRequestDeleteAddress: (id: number | null) => void;
  onConfirmDeleteAddress: (id: number) => void;
  measurementProfiles?: MeasurementProfile[];
  measurementDisplayUnit?: MeasurementUnit;
  measurementFormOpen?: boolean;
  measurementGuideOpen?: boolean;
  measurementDraft?: MeasurementDraft;
  measurementErrors?: FieldErrors;
  measurementSaving?: boolean;
  pendingDeleteMeasurementId?: number | null;
  onMeasurementDisplayUnitChange?: (unit: MeasurementUnit) => void;
  onToggleMeasurementGuide?: () => void;
  onOpenNewMeasurement?: () => void;
  onEditMeasurement?: (profile: MeasurementProfile) => void;
  onCloseMeasurementForm?: () => void;
  onMeasurementDraftChange?: (patch: Partial<Pick<MeasurementDraft, 'label'>>) => void;
  onMeasurementDraftUnitChange?: (unit: MeasurementUnit) => void;
  onMeasurementFieldChange?: (key: MeasurementFieldKey, value: string) => void;
  onMeasurementSave?: () => void;
  onRequestDeleteMeasurement?: (id: number | null) => void;
  onConfirmDeleteMeasurement?: (id: number) => void;
  orders?: OrderDetailView[];
  orderPaymentBusyId?: number | null;
  onSettleOrderPayment?: (
    orderId: number,
    phase: 'full' | 'advance' | 'balance',
    method: Exclude<PaymentMethod, 'cod'>,
  ) => void;
  onCancelOrder?: (orderId: number, reason?: string) => void;
  onRequestReturn?: (orderId: number, reason: string, isDefective?: boolean) => void;
  onRequestRework?: (orderId: number, instructions: string) => void;
  notifications?: Notification[];
}

const NOOP = () => {};

export function AccountDashboardView({
  navItems,
  activeTab,
  userEmail,
  userPhone,
  userName,
  cartCount,
  profileDraft,
  profileErrors,
  profileSaving = false,
  addresses,
  addressFormOpen,
  addressDraft,
  addressErrors,
  addressSaving = false,
  pendingDeleteId,
  statusMessage,
  errorMessage,
  loading = false,
  onNavigate,
  onTabChange,
  onLogout,
  onProfileChange,
  onProfileSave,
  onOpenNewAddress,
  onEditAddress,
  onCloseAddressForm,
  onAddressChange,
  onAddressSave,
  onSetDefaultAddress,
  onRequestDeleteAddress,
  onConfirmDeleteAddress,
  measurementProfiles = [],
  measurementDisplayUnit = 'inch',
  measurementFormOpen = false,
  measurementGuideOpen = false,
  measurementDraft = EMPTY_MEASUREMENT_DRAFT,
  measurementErrors = {},
  measurementSaving = false,
  pendingDeleteMeasurementId = null,
  onMeasurementDisplayUnitChange = NOOP,
  onToggleMeasurementGuide = NOOP,
  onOpenNewMeasurement = NOOP,
  onEditMeasurement = NOOP,
  onCloseMeasurementForm = NOOP,
  onMeasurementDraftChange = NOOP,
  onMeasurementDraftUnitChange = NOOP,
  onMeasurementFieldChange = NOOP,
  onMeasurementSave = NOOP,
  onRequestDeleteMeasurement = NOOP,
  onConfirmDeleteMeasurement = NOOP,
  orders = [],
  orderPaymentBusyId = null,
  onSettleOrderPayment,
  onCancelOrder,
  onRequestReturn,
  onRequestRework,
  notifications = [],
}: AccountDashboardViewProps) {
  const primaryContact = userEmail || userPhone || '';

  const handleProfileSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onProfileSave();
  };

  const handleAddressSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onAddressSave();
  };

  return (
    <div className="min-h-screen bg-cream text-deep">
      <Header
        navItems={navItems}
        activeNavId="account"
        onNavigate={onNavigate}
        cartCount={cartCount}
        actionLabel={cartCount > 0 ? `Bag (${cartCount})` : 'Account'}
        onAction={() => onTabChange('profile')}
      />

      <main id="main-content" tabIndex={-1} className="msc-page msc-mobile-bottom-pad">
        <Container className="min-h-[65vh] py-8 md:py-[42px]">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[3px] text-sage-ink">
                Customer account
              </p>
              <h1 className="mt-1 font-display text-[30px] font-semibold leading-tight text-wine md:text-[36px]">
                Hello, {userName}
              </h1>
              {primaryContact ? (
                <p className="mt-1 text-[11px] text-muted">
                  {userEmail ? `Email: ${userEmail}` : `Mobile: ${userPhone}`}
                </p>
              ) : null}
            </div>

            <Button variant="outline" size="sm" onClick={onLogout}>
              <LogOut size={13} aria-hidden="true" />
              Sign out
            </Button>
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

          <div className="mt-6 grid items-start gap-5 lg:grid-cols-[230px_1fr]">
            <aside className="msc-panel !p-0 overflow-hidden">
              <div className="flex items-center gap-3 border-b border-line bg-cream/60 p-4 lg:block">
                <div
                  aria-hidden="true"
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-wine font-serif text-lg text-white lg:mb-2"
                >
                  {(userName?.trim()[0] || 'M').toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-deep">{userName}</p>
                  <p className="truncate text-[11px] text-muted">{primaryContact}</p>
                </div>
              </div>
              <nav
                aria-label="Account sections"
                className="flex flex-row overflow-x-auto lg:flex-col lg:overflow-visible"
              >
                {(
                  [
                    { id: 'profile', label: 'Profile', icon: User },
                    { id: 'addresses', label: 'Saved addresses', icon: MapPin },
                    { id: 'measurements', label: 'Measurements', icon: Ruler },
                    { id: 'orders', label: 'Order history', icon: Package },
                    { id: 'notifications', label: 'Notifications', icon: Bell },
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
                        'inline-flex min-w-[120px] shrink-0 items-center justify-center gap-2 border-b border-r border-line px-3.5 py-3 text-left text-[11px] transition lg:min-w-0 lg:justify-start lg:border-r-0 focus-visible:outline-2 focus-visible:outline-wine',
                        selected
                          ? 'bg-cream/60 font-bold text-wine'
                          : 'bg-surface font-medium text-deep hover:bg-cream/40 hover:text-wine',
                      ].join(' ')}
                    >
                      <Icon size={14} aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => onNavigate('wishlist')}
                  className="inline-flex min-w-[120px] shrink-0 items-center justify-center gap-2 border-b border-line bg-surface px-3.5 py-3 text-left text-[11px] font-medium text-deep transition hover:bg-cream/40 hover:text-wine lg:min-w-0 lg:justify-start focus-visible:outline-2 focus-visible:outline-wine"
                >
                  <Heart size={14} aria-hidden="true" />
                  <span>Saved wishlist</span>
                </button>
              </nav>
            </aside>

            <section key={activeTab} className="msc-panel msc-reveal min-w-0">
              {loading ? (
                <p className="py-10 text-center text-xs text-muted">Loading your account...</p>
              ) : activeTab === 'profile' ? (
                <div>
                  <h2 className="font-display text-2xl font-semibold text-wine">Profile details</h2>
                  <p className="mt-1 text-[11px] text-muted">
                    Keep your contact details and language preference up to date.
                  </p>

                  <form
                    onSubmit={handleProfileSubmit}
                    noValidate
                    className="mt-6 max-w-xl space-y-4"
                  >
                    <FormField
                      label="Full name"
                      htmlFor="profile-name"
                      required
                      error={profileErrors.name}
                    >
                      <TextInput
                        id="profile-name"
                        value={profileDraft.name}
                        onChange={(e) => onProfileChange({ name: e.target.value })}
                        aria-invalid={Boolean(profileErrors.name)}
                      />
                    </FormField>

                    <FormField
                      label="Email address"
                      htmlFor="profile-email"
                      error={profileErrors.email}
                    >
                      <TextInput
                        id="profile-email"
                        type="email"
                        value={profileDraft.email}
                        onChange={(e) => onProfileChange({ email: e.target.value })}
                        placeholder="you@example.com"
                        aria-invalid={Boolean(profileErrors.email)}
                      />
                    </FormField>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField
                        label="Date of birth"
                        htmlFor="profile-birth-date"
                        hint="Optional (YYYY-MM-DD)"
                        error={profileErrors.birth_date}
                      >
                        <TextInput
                          id="profile-birth-date"
                          type="date"
                          value={profileDraft.birth_date}
                          onChange={(e) => onProfileChange({ birth_date: e.target.value })}
                          aria-invalid={Boolean(profileErrors.birth_date)}
                        />
                      </FormField>

                      <FormField label="Preferred language" htmlFor="profile-language">
                        <SelectInput
                          id="profile-language"
                          value={profileDraft.preferred_language}
                          onChange={(e) =>
                            onProfileChange({
                              preferred_language: e.target.value as 'en' | 'kn' | 'hi',
                            })
                          }
                        >
                          <option value="en">English</option>
                          <option value="kn">ಕನ್ನಡ (Kannada)</option>
                          <option value="hi">हिन्दी (Hindi)</option>
                        </SelectInput>
                      </FormField>
                    </div>

                    <div className="pt-2">
                      <Button type="submit" disabled={profileSaving}>
                        {profileSaving ? 'Saving...' : 'Save profile'}
                      </Button>
                    </div>
                  </form>
                </div>
              ) : activeTab === 'addresses' ? (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-2xl font-semibold text-wine">
                        Saved addresses
                      </h2>
                      <p className="mt-1 text-[11px] text-muted">
                        Choose a default delivery address for faster checkout.
                      </p>
                    </div>
                    {!addressFormOpen ? (
                      <Button size="sm" onClick={onOpenNewAddress}>
                        Add address
                      </Button>
                    ) : null}
                  </div>

                  {addressFormOpen ? (
                    <form
                      onSubmit={handleAddressSubmit}
                      noValidate
                      className="mt-6 rounded-[4px] border border-line bg-cream p-5"
                    >
                      <h3 className="font-display text-lg font-semibold text-wine">
                        {addressDraft.id ? 'Edit address' : 'New delivery address'}
                      </h3>

                      <div className="mt-4 grid gap-4 sm:grid-cols-2">
                        <FormField
                          label="Label"
                          htmlFor="addr-label"
                          required
                          error={addressErrors.label}
                        >
                          <TextInput
                            id="addr-label"
                            value={addressDraft.label}
                            onChange={(e) => onAddressChange({ label: e.target.value })}
                            placeholder="Home, Work"
                            aria-invalid={Boolean(addressErrors.label)}
                          />
                        </FormField>

                        <FormField
                          label="Pincode"
                          htmlFor="addr-pincode"
                          required
                          error={addressErrors.pincode}
                        >
                          <TextInput
                            id="addr-pincode"
                            inputMode="numeric"
                            maxLength={6}
                            value={addressDraft.pincode}
                            onChange={(e) => onAddressChange({ pincode: e.target.value })}
                            placeholder="591307"
                            aria-invalid={Boolean(addressErrors.pincode)}
                          />
                        </FormField>
                      </div>

                      <FormField
                        label="Street address"
                        htmlFor="addr-line1"
                        required
                        error={addressErrors.line1}
                        className="mt-4"
                      >
                        <TextInput
                          id="addr-line1"
                          value={addressDraft.line1}
                          onChange={(e) => onAddressChange({ line1: e.target.value })}
                          placeholder="House no., street, landmark"
                          aria-invalid={Boolean(addressErrors.line1)}
                        />
                      </FormField>

                      <div className="mt-4 grid gap-4 sm:grid-cols-2">
                        <FormField
                          label="City"
                          htmlFor="addr-city"
                          required
                          error={addressErrors.city}
                        >
                          <TextInput
                            id="addr-city"
                            value={addressDraft.city}
                            onChange={(e) => onAddressChange({ city: e.target.value })}
                            placeholder="Gokak"
                            aria-invalid={Boolean(addressErrors.city)}
                          />
                        </FormField>

                        <FormField
                          label="State"
                          htmlFor="addr-state"
                          required
                          error={addressErrors.state}
                        >
                          <TextInput
                            id="addr-state"
                            value={addressDraft.state}
                            onChange={(e) => onAddressChange({ state: e.target.value })}
                            placeholder="Karnataka"
                            aria-invalid={Boolean(addressErrors.state)}
                          />
                        </FormField>
                      </div>

                      <label className="mt-4 flex cursor-pointer items-center gap-2 text-xs font-medium text-ink-soft">
                        <input
                          type="checkbox"
                          checked={addressDraft.is_default}
                          onChange={(e) => onAddressChange({ is_default: e.target.checked })}
                          className="h-4 w-4 accent-[#722f37]"
                        />
                        <span>Set as default delivery address</span>
                      </label>

                      <div className="mt-5 flex flex-wrap gap-2">
                        <Button type="submit" size="sm" disabled={addressSaving}>
                          {addressSaving
                            ? 'Saving...'
                            : addressDraft.id
                              ? 'Update address'
                              : 'Save address'}
                        </Button>
                        <Button variant="soft" size="sm" type="button" onClick={onCloseAddressForm}>
                          Cancel
                        </Button>
                      </div>
                    </form>
                  ) : null}

                  {addresses.length > 0 ? (
                    <ul className="mt-6 divide-y divide-line">
                      {addresses.map((address) => (
                        <li
                          key={address.id}
                          className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-start"
                        >
                          <div>
                            <p className="text-sm font-semibold text-deep">
                              {address.label}
                              {address.is_default ? (
                                <span className="ml-2 text-xs font-medium text-sage-ink">
                                  · Default
                                </span>
                              ) : null}
                            </p>
                            <p className="mt-1 text-sm text-ink-soft">{address.line1}</p>
                            <p className="text-xs text-muted tabular-nums">
                              {address.city}, {address.state} — {address.pincode}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {!address.is_default ? (
                              <Button
                                variant="soft"
                                size="sm"
                                onClick={() => onSetDefaultAddress(address.id)}
                              >
                                Set default
                              </Button>
                            ) : null}
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => onEditAddress(address)}
                            >
                              Edit
                            </Button>
                            {pendingDeleteId === address.id ? (
                              <>
                                <Button
                                  variant="danger"
                                  size="sm"
                                  onClick={() => onConfirmDeleteAddress(address.id)}
                                >
                                  Confirm delete
                                </Button>
                                <Button
                                  variant="soft"
                                  size="sm"
                                  onClick={() => onRequestDeleteAddress(null)}
                                >
                                  Cancel
                                </Button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onRequestDeleteAddress(address.id)}
                                className="px-2 py-1 text-xs font-semibold text-danger underline-offset-4 hover:underline"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-6 text-sm text-muted">
                      No delivery addresses saved yet. Add your first address above.
                    </p>
                  )}
                </div>
              ) : activeTab === 'measurements' ? (
                <MeasurementProfilesPanel
                  profiles={measurementProfiles}
                  displayUnit={measurementDisplayUnit}
                  formOpen={measurementFormOpen}
                  guideOpen={measurementGuideOpen}
                  draft={measurementDraft}
                  errors={measurementErrors}
                  saving={measurementSaving}
                  pendingDeleteId={pendingDeleteMeasurementId}
                  onDisplayUnitChange={onMeasurementDisplayUnitChange}
                  onToggleGuide={onToggleMeasurementGuide}
                  onOpenNew={onOpenNewMeasurement}
                  onEdit={onEditMeasurement}
                  onCloseForm={onCloseMeasurementForm}
                  onDraftChange={onMeasurementDraftChange}
                  onDraftUnitChange={onMeasurementDraftUnitChange}
                  onFieldValueChange={onMeasurementFieldChange}
                  onSave={onMeasurementSave}
                  onRequestDelete={onRequestDeleteMeasurement}
                  onConfirmDelete={onConfirmDeleteMeasurement}
                />
              ) : activeTab === 'orders' ? (
                <div className="py-2">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-2xl font-semibold text-wine">
                        Order history
                      </h2>
                      <p className="mt-1 text-[11px] text-muted">
                        Review your placed ready-made and custom stitching orders with locked
                        prices.
                      </p>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => onNavigate('products')}>
                      Browse collections
                    </Button>
                  </div>

                  {orders.length > 0 ? (
                    <ul data-testid="account-orders-list" className="mt-6 space-y-4">
                      {orders.map((detail) => (
                        <li
                          key={detail.order.id}
                          data-testid={`account-order-${detail.order.id}`}
                          className="rounded-[4px] border border-line bg-cream p-5"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
                            <div>
                              <p className="text-sm font-semibold text-deep tabular-nums">
                                Order #{detail.order.id} · {detail.order.status}
                              </p>
                              <p className="mt-0.5 text-xs text-muted">
                                {detail.stitching.length > 0
                                  ? `Custom stitching · ${detail.stitching[0]?.tailor_name ?? 'Approved tailor'}`
                                  : `${detail.shop_name ?? 'Approved shop'} · ${detail.items.length} item(s)`}
                              </p>
                              {detail.address ? (
                                <p className="mt-0.5 text-xs text-ink-soft">
                                  Deliver to: {detail.address.label} — {detail.address.line1},{' '}
                                  {detail.address.city} ({detail.address.pincode})
                                </p>
                              ) : null}
                            </div>
                            <div className="text-right tabular-nums">
                              <p className="text-xs text-muted">Total</p>
                              <p className="text-base font-bold text-deep">
                                {formatPaise(detail.order.total_paise)}
                              </p>
                            </div>
                          </div>

                          {detail.items.length > 0 ? (
                            <ul className="mt-3 divide-y divide-line">
                              {detail.items.map((item) => (
                                <li
                                  key={item.id}
                                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                                >
                                  <div>
                                    <p className="font-semibold text-deep">
                                      {item.title ?? `Variant #${item.variant_id}`}
                                    </p>
                                    <p className="text-muted tabular-nums">
                                      {[
                                        item.size ? `Size ${item.size}` : null,
                                        item.colour ? item.colour : null,
                                        `Qty ${item.quantity}`,
                                        `Snapshot ${formatPaise(item.unit_price_paise)}`,
                                      ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </p>
                                  </div>
                                  <p className="font-semibold text-deep tabular-nums">
                                    {formatPaise(item.line_subtotal_paise)}
                                  </p>
                                </li>
                              ))}
                            </ul>
                          ) : null}

                          {detail.stitching.map((st) => (
                            <div
                              key={st.stitch_request_id}
                              className="mt-3 rounded-[8px] border border-line bg-surface p-3 text-xs tabular-nums"
                            >
                              <p className="font-semibold text-deep">
                                Custom stitching request #{st.stitch_request_id} ·{' '}
                                {st.fabric_source === 'customer'
                                  ? 'Customer fabric'
                                  : 'Seller fabric'}
                              </p>
                              <p className="mt-0.5 text-sage-ink">
                                50% advance: {formatPaise(st.advance_paise)} · Balance before
                                delivery: {formatPaise(st.balance_paise)}
                                {st.promised_date ? ` · Promised by ${st.promised_date}` : ''}
                              </p>
                            </div>
                          ))}

                          <p className="mt-3 border-t border-line pt-2.5 text-xs text-muted tabular-nums">
                            Subtotal {formatPaise(detail.order.subtotal_paise)}
                            {detail.order.discount_paise > 0
                              ? ` · Discount −${formatPaise(detail.order.discount_paise)}`
                              : ''}
                            {detail.order.delivery_paise > 0
                              ? ` · Delivery ${formatPaise(detail.order.delivery_paise)}`
                              : ''}
                            {detail.order.tax_paise > 0
                              ? ` · GST ${formatPaise(detail.order.tax_paise)}`
                              : ''}
                          </p>

                          {detail.payment_summary ? (
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-xs">
                              <span className="text-ink-soft tabular-nums">
                                Payment:{' '}
                                <strong className="text-deep">
                                  {detail.payment_summary.cod_confirmed
                                    ? 'Cash on Delivery confirmed'
                                    : detail.payment_summary.latest_method
                                      ? `${detail.payment_summary.latest_method.toUpperCase()} (${detail.payment_summary.latest_status ?? 'pending'})`
                                      : 'Awaiting payment'}
                                </strong>
                                {detail.payment_summary.paid_paise > 0
                                  ? ` · Paid ${formatPaise(detail.payment_summary.paid_paise)}`
                                  : ''}
                                {detail.payment_summary.balance_paid ? ' · Balance settled' : ''}
                              </span>

                              {onSettleOrderPayment && detail.payment_summary.can_retry_payment ? (
                                <Button
                                  size="sm"
                                  data-testid={`pay-order-${detail.order.id}`}
                                  disabled={orderPaymentBusyId === detail.order.id}
                                  onClick={() =>
                                    onSettleOrderPayment(
                                      detail.order.id,
                                      detail.order.order_type === 'stitching' ? 'advance' : 'full',
                                      'upi',
                                    )
                                  }
                                >
                                  {orderPaymentBusyId === detail.order.id
                                    ? 'Processing...'
                                    : detail.order.order_type === 'stitching'
                                      ? `Pay 50% advance (${formatPaise(detail.order.advance_paise ?? 0)})`
                                      : `Pay now (${formatPaise(detail.order.total_paise)})`}
                                </Button>
                              ) : null}

                              {onSettleOrderPayment && detail.payment_summary.can_pay_balance ? (
                                <Button
                                  size="sm"
                                  data-testid={`pay-stitching-balance-${detail.order.id}`}
                                  disabled={orderPaymentBusyId === detail.order.id}
                                  onClick={() =>
                                    onSettleOrderPayment(detail.order.id, 'balance', 'upi')
                                  }
                                >
                                  {orderPaymentBusyId === detail.order.id
                                    ? 'Processing...'
                                    : `Pay balance before delivery (${formatPaise(detail.payment_summary.remaining_balance_paise)})`}
                                </Button>
                              ) : null}
                            </div>
                          ) : null}

                          {detail.return_request ? (
                            <div className="mt-3 rounded-[8px] border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
                              <span className="font-semibold">Return request:</span> Status:{' '}
                              <strong className="capitalize">{detail.return_request.status}</strong>{' '}
                              · Reason: {detail.return_request.reason}
                            </div>
                          ) : null}

                          {detail.refunds && detail.refunds.length > 0 ? (
                            <div className="mt-2 rounded-[8px] border border-emerald-300 bg-emerald-50 p-2.5 text-xs text-emerald-900">
                              <span className="font-semibold">Refund issued:</span>{' '}
                              {formatPaise(detail.refunds[0].amount_paise)} · Status:{' '}
                              <strong className="capitalize">{detail.refunds[0].status}</strong>
                            </div>
                          ) : null}

                          {onCancelOrder &&
                          ['PLACED', 'CONFIRMED'].includes(detail.order.status) ? (
                            <div className="mt-3 flex items-center justify-end border-t border-line pt-2.5">
                              <Button
                                variant="outline"
                                size="sm"
                                data-testid={`cancel-order-${detail.order.id}`}
                                onClick={() => {
                                  const reason = window.prompt
                                    ? (window.prompt('Reason for cancellation (optional):') ??
                                      undefined)
                                    : undefined;
                                  onCancelOrder(detail.order.id, reason);
                                }}
                              >
                                Cancel order
                              </Button>
                            </div>
                          ) : null}

                          {detail.order.status === 'DELIVERED' &&
                          (onRequestReturn || onRequestRework) ? (
                            <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-2.5">
                              {detail.order.order_type === 'stitching' && onRequestRework ? (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  data-testid={`rework-order-${detail.order.id}`}
                                  onClick={() => {
                                    const instructions = window.prompt
                                      ? window.prompt('Rework instructions for tailor:')
                                      : null;
                                    if (instructions) {
                                      onRequestRework(detail.order.id, instructions);
                                    }
                                  }}
                                >
                                  Request rework
                                </Button>
                              ) : null}

                              {onRequestReturn ? (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  data-testid={`return-order-${detail.order.id}`}
                                  onClick={() => {
                                    const reason = window.prompt
                                      ? window.prompt('Reason for return:')
                                      : null;
                                    if (reason) {
                                      onRequestReturn(
                                        detail.order.id,
                                        reason,
                                        detail.order.order_type === 'stitching',
                                      );
                                    }
                                  }}
                                >
                                  {detail.order.order_type === 'stitching'
                                    ? 'Return (defective)'
                                    : 'Request return'}
                                </Button>
                              ) : null}
                            </div>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="mt-6 rounded-[12px] border border-line bg-cream p-6">
                      <p className="max-w-lg text-sm leading-relaxed text-ink-soft">
                        You have not placed any orders yet. Placed ready-made and custom stitching
                        orders appear here with locked prices, split seller details, and status
                        tracking.
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-2">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-2xl font-semibold text-deep">
                        Notifications & Alerts
                      </h2>
                      <p className="mt-1 text-xs text-muted">
                        SMS, email, and mobile push updates for your orders, payments, and custom
                        stitching requests.
                      </p>
                    </div>
                  </div>

                  {notifications && notifications.length > 0 ? (
                    <div className="mt-6 space-y-3">
                      {notifications.map((n) => (
                        <div
                          key={n.id}
                          className="rounded-[10px] border border-line bg-surface p-4 shadow-sm transition hover:border-wine/40"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="rounded bg-wine/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-wine">
                                {n.channel}
                              </span>
                              {n.event_type ? (
                                <span className="rounded bg-canvas px-2 py-0.5 text-[10px] font-medium text-ink-soft">
                                  {n.event_type.replace(/_/g, ' ')}
                                </span>
                              ) : null}
                            </div>
                            <span className="text-xs text-muted">
                              {n.created_at ? n.created_at.slice(0, 16).replace('T', ' ') : ''}
                            </span>
                          </div>

                          {n.title ? (
                            <h3 className="mt-2 text-sm font-semibold text-deep">{n.title}</h3>
                          ) : null}

                          <p className="mt-1 text-xs leading-relaxed text-ink-soft">{n.message}</p>

                          <div className="mt-2 flex items-center justify-between text-[11px] text-muted">
                            <span>Recipient: {n.recipient || primaryContact}</span>
                            <span
                              className={[
                                'font-medium',
                                n.delivery_status === 'delivered' || n.delivery_status === 'sent'
                                  ? 'text-sage-ink'
                                  : 'text-danger',
                              ].join(' ')}
                            >
                              Status: {n.delivery_status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-6 rounded-[13px] border border-line bg-surface px-6 py-12 text-center">
                      <p className="text-sm font-semibold text-deep">No notifications yet</p>
                      <p className="mt-1 text-xs text-muted">
                        You will receive SMS and push alerts here for orders, shipments, tailor
                        quotations, and refunds.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        </Container>
      </main>

      <MobileBottomNav
        activeId="account"
        cartCount={cartCount}
        onHome={() => onNavigate('home')}
        onShop={() => onNavigate('products')}
        onWishlist={() => onNavigate('wishlist')}
        onCart={() => onNavigate('cart')}
        onProfile={() => onTabChange('profile')}
      />

      <Footer
        links={[
          { label: 'Home', href: '#home', onClick: () => onNavigate('home') },
          { label: 'Shop', href: '#products', onClick: () => onNavigate('products') },
          { label: 'Custom Studio', href: '#studio', onClick: () => onNavigate('studio') },
        ]}
      />
    </div>
  );
}
