import { useCallback, useEffect, useMemo, useState } from 'react';
import type { PaymentMethod } from '../../../shared/index.ts';
import type {
  Address,
  MeasurementProfile,
  Notification,
} from '../../../shared/repository/entities.ts';
import type { NavItem } from '../../../shared/ui/index.ts';
import {
  convertDraftUnit,
  EMPTY_MEASUREMENT_DRAFT,
  type MeasurementDraft,
  measurementDraftFromProfile,
  validateMeasurementDraft,
} from '../../measurements/components/MeasurementProfilesPanel.tsx';
import type {
  MeasurementFieldKey,
  MeasurementUnit,
} from '../../measurements/schema/measurement.schema.ts';
import type { OrderDetailView } from '../../orders/schema/order.schema.ts';
import { AccountApiClient, AccountApiError, SessionExpiredError } from '../services/accountApi.ts';
import { type StoredSession } from '../services/sessionStore.ts';
import {
  type FieldErrors,
  validateAddressForm,
  validateLoginForm,
  validateOtpRequestForm,
  validateOtpVerifyForm,
  validateProfileForm,
  validateRegisterForm,
} from '../services/validators.ts';
import {
  AccountDashboardView,
  type AccountTab,
  type AddressDraft,
  type ProfileDraft,
} from './AccountDashboard.tsx';
import {
  type AuthMode,
  AuthPageView,
  type AuthRoleTab,
  type SellerAccountType,
} from './AuthPages.tsx';

export interface AccountAppProps {
  navItems: NavItem[];
  initialAuthMode?: AuthMode;
  initialRoleTab?: AuthRoleTab;
  initialTab?: AccountTab;
  session: StoredSession | null;
  cartCount: number;
  onSessionChange: (session: StoredSession | null) => void;
  onNavigate: (id: string) => void;
  onAuthRouteChange: (mode: AuthMode) => void;
  onTabRouteChange: (tab: AccountTab) => void;
}

const EMPTY_ADDRESS_DRAFT: AddressDraft = {
  id: null,
  label: 'Home',
  line1: '',
  city: '',
  state: 'Karnataka',
  pincode: '',
  is_default: false,
};

export function AccountApp({
  navItems,
  initialAuthMode = 'login',
  initialRoleTab = 'customer',
  initialTab = 'profile',
  session,
  cartCount,
  onSessionChange,
  onNavigate,
  onAuthRouteChange,
  onTabRouteChange,
}: AccountAppProps) {
  const [authMode, setAuthMode] = useState<AuthMode>(initialAuthMode);
  const [roleTab, setRoleTab] = useState<AuthRoleTab>(initialRoleTab);
  const [sellerAccountType, setSellerAccountType] = useState<SellerAccountType>('seller');
  const [activeTab, setActiveTab] = useState<AccountTab>(initialTab);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSentMessage, setOtpSentMessage] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [profileDraft, setProfileDraft] = useState<ProfileDraft>({
    name: session?.user.name ?? '',
    email: session?.user.email ?? '',
    birth_date: '',
    preferred_language: 'en',
  });
  const [profileErrors, setProfileErrors] = useState<FieldErrors>({});
  const [profileSaving, setProfileSaving] = useState(false);

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressFormOpen, setAddressFormOpen] = useState(false);
  const [addressDraft, setAddressDraft] = useState<AddressDraft>(EMPTY_ADDRESS_DRAFT);
  const [addressErrors, setAddressErrors] = useState<FieldErrors>({});
  const [addressSaving, setAddressSaving] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);

  const [measurementProfiles, setMeasurementProfiles] = useState<MeasurementProfile[]>([]);
  const [measurementDisplayUnit, setMeasurementDisplayUnit] = useState<MeasurementUnit>('inch');
  const [measurementFormOpen, setMeasurementFormOpen] = useState(false);
  const [measurementGuideOpen, setMeasurementGuideOpen] = useState(false);
  const [measurementDraft, setMeasurementDraft] =
    useState<MeasurementDraft>(EMPTY_MEASUREMENT_DRAFT);
  const [measurementErrors, setMeasurementErrors] = useState<FieldErrors>({});
  const [measurementSaving, setMeasurementSaving] = useState(false);
  const [pendingDeleteMeasurementId, setPendingDeleteMeasurementId] = useState<number | null>(null);
  const [orders, setOrders] = useState<OrderDetailView[]>([]);
  const [orderPaymentBusyId, setOrderPaymentBusyId] = useState<number | null>(null);
  const [notifications, setNotifications] = useState<Notification[]>([]);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setAuthMode(initialAuthMode);
  }, [initialAuthMode]);

  useEffect(() => {
    setRoleTab(initialRoleTab);
  }, [initialRoleTab]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const redirectToExpiredLogin = useCallback(() => {
    onSessionChange(null);
    setSessionNotice('Your session expired. Please login again.');
    setAuthMode('login');
    onAuthRouteChange('login');
  }, [onAuthRouteChange, onSessionChange]);

  const api = useMemo(
    () =>
      new AccountApiClient({
        onSessionUpdate: (next) => onSessionChange(next),
        onSessionExpired: redirectToExpiredLogin,
      }),
    [onSessionChange, redirectToExpiredLogin],
  );

  useEffect(() => {
    if (!session || session.user.role !== 'customer') {
      setLoadingDashboard(false);
      return;
    }
    let cancelled = false;
    setLoadingDashboard(true);
    setErrorMessage(null);

    Promise.all([
      api.getProfile(session),
      api.listAddresses(session),
      api.listMeasurementProfiles(session),
      api.listOrders(session),
      api.getUserNotifications(session).catch(() => []),
    ])
      .then(([profileRes, addressList, measurementList, orderList, notificationList]) => {
        if (cancelled) {
          return;
        }
        setProfileDraft({
          name: profileRes.user.name,
          email: profileRes.user.email ?? '',
          birth_date: profileRes.profile.birth_date ?? '',
          preferred_language: (profileRes.profile.preferred_language as 'en' | 'kn' | 'hi') || 'en',
        });
        setAddresses(addressList);
        setMeasurementProfiles(measurementList);
        setOrders(orderList);
        setNotifications(notificationList);
      })
      .catch((err: unknown) => {
        if (cancelled || err instanceof SessionExpiredError) {
          return;
        }
        setErrorMessage(err instanceof Error ? err.message : 'Unable to load account details.');
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingDashboard(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [api, session?.accessToken]);

  const handleModeChange = (nextMode: AuthMode) => {
    setAuthMode(nextMode);
    setFieldErrors({});
    setFormError(null);
    setOtpSentMessage(null);
    onAuthRouteChange(nextMode);
  };

  const handleFieldChange = (
    field: 'email' | 'password' | 'otp' | 'name',
    value: string,
  ) => {
    if (field === 'email') setEmail(value);
    if (field === 'password') setPassword(value);
    if (field === 'otp') setOtp(value);
    if (field === 'name') setName(value);
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (formError) {
      setFormError(null);
    }
  };

  const handlePasswordLogin = async () => {
    const errors = validateLoginForm(email, password);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setSubmitting(true);
    setFormError(null);
    setSessionNotice(null);
    try {
      const nextSession = await api.loginWithPassword(email, password, roleTab);
      setPassword('');
      if (nextSession.user.role === 'customer') {
        onTabRouteChange('profile');
      }
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Unable to login.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async () => {
    const demoRole =
      roleTab === 'admin' ? 'admin' : roleTab === 'seller' ? 'seller' : 'customer';
    setSubmitting(true);
    setFormError(null);
    setFieldErrors({});
    setSessionNotice(null);
    try {
      const nextSession = await api.loginDemoAccount(demoRole);
      setPassword('');
      if (nextSession.user.role === 'customer') {
        onTabRouteChange('profile');
      }
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Unable to start demo login.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestOtp = async () => {
    const errors = validateOtpRequestForm(email);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await api.requestOtp(email);
      setOtpSentMessage(res.message);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Unable to send OTP.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async () => {
    const errors = validateOtpVerifyForm(email, otp);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setSubmitting(true);
    setFormError(null);
    setSessionNotice(null);
    try {
      const nextSession = await api.verifyOtp(email, otp);
      setOtp('');
      setOtpSentMessage(null);
      if (nextSession.user.role === 'customer') {
        onTabRouteChange('profile');
      }
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Invalid or expired OTP.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async () => {
    const errors = validateRegisterForm({ name, email, password });
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setSubmitting(true);
    setFormError(null);
    setSessionNotice(null);
    try {
      const registerRole = roleTab === 'seller' ? sellerAccountType : 'customer';
      const nextSession = await api.register({ name, email, password, role: registerRole });
      setPassword('');
      if (nextSession.user.role === 'customer') {
        onTabRouteChange('profile');
      }
    } catch (err: unknown) {
      if (err instanceof AccountApiError && err.status === 409) {
        setFormError('An account with this email address already exists. Try logging in.');
      } else {
        setFormError(err instanceof Error ? err.message : 'Unable to create account.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPasswordRequest = async (resetEmail: string) => {
    return api.requestPasswordReset(resetEmail);
  };

  const handleResetPassword = async (input: {
    email: string;
    code: string;
    newPassword: string;
  }) => {
    const res = await api.resetPassword(input);
    setPassword('');
    setFormError(null);
    setSessionNotice(res.message);
    return res;
  };

  const handleLogout = async () => {
    await api.logout(session);
    onSessionChange(null);
    setStatusMessage(null);
    setErrorMessage(null);
    setSessionNotice('You have been signed out.');
    handleModeChange('login');
  };

  const handleProfileSave = async () => {
    const errors = validateProfileForm({
      name: profileDraft.name,
      email: profileDraft.email,
      birth_date: profileDraft.birth_date,
    });
    if (Object.keys(errors).length > 0) {
      setProfileErrors(errors);
      return;
    }
    setProfileSaving(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const updated = await api.updateProfile(session, {
        name: profileDraft.name.trim(),
        ...(profileDraft.email.trim() ? { email: profileDraft.email.trim() } : {}),
        ...(profileDraft.birth_date.trim() ? { birth_date: profileDraft.birth_date.trim() } : {}),
        preferred_language: profileDraft.preferred_language,
      });
      if (session) {
        onSessionChange({ ...session, user: updated.user });
      }
      setStatusMessage('Profile updated successfully.');
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleAddressSave = async () => {
    const errors = validateAddressForm(addressDraft);
    if (Object.keys(errors).length > 0) {
      setAddressErrors(errors);
      return;
    }
    setAddressSaving(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      if (addressDraft.id !== null) {
        await api.updateAddress(session, addressDraft.id, {
          label: addressDraft.label.trim(),
          line1: addressDraft.line1.trim(),
          city: addressDraft.city.trim(),
          state: addressDraft.state.trim(),
          pincode: addressDraft.pincode.trim(),
          ...(addressDraft.is_default ? { is_default: true } : {}),
        });
        setStatusMessage('Address updated.');
      } else {
        await api.addAddress(session, {
          label: addressDraft.label.trim(),
          line1: addressDraft.line1.trim(),
          city: addressDraft.city.trim(),
          state: addressDraft.state.trim(),
          pincode: addressDraft.pincode.trim(),
          is_default: addressDraft.is_default,
        });
        setStatusMessage('Address saved.');
      }
      const nextList = await api.listAddresses(session);
      setAddresses(nextList);
      setAddressFormOpen(false);
      setAddressDraft(EMPTY_ADDRESS_DRAFT);
      setAddressErrors({});
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save address.');
    } finally {
      setAddressSaving(false);
    }
  };

  const handleSetDefault = async (id: number) => {
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      await api.setDefaultAddress(session, id);
      const nextList = await api.listAddresses(session);
      setAddresses(nextList);
      setStatusMessage('Default address updated.');
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update default address.');
    }
  };

  const handleDeleteAddress = async (id: number) => {
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      await api.deleteAddress(session, id);
      const nextList = await api.listAddresses(session);
      setAddresses(nextList);
      setPendingDeleteId(null);
      setStatusMessage('Address removed.');
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setErrorMessage(err instanceof Error ? err.message : 'Unable to delete address.');
    }
  };

  const handleMeasurementSave = async () => {
    const { errors, measurements } = validateMeasurementDraft(measurementDraft);
    if (Object.keys(errors).length > 0) {
      setMeasurementErrors(errors);
      return;
    }
    setMeasurementSaving(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      if (measurementDraft.id !== null) {
        await api.updateMeasurementProfile(session, measurementDraft.id, {
          label: measurementDraft.label.trim(),
          unit: measurementDraft.unit,
          measurements,
        });
        setStatusMessage('Measurement profile updated.');
      } else {
        await api.createMeasurementProfile(session, {
          label: measurementDraft.label.trim(),
          unit: measurementDraft.unit,
          measurements,
        });
        setStatusMessage('Measurement profile saved.');
      }
      const nextList = await api.listMeasurementProfiles(session);
      setMeasurementProfiles(nextList);
      setMeasurementFormOpen(false);
      setMeasurementDraft({
        ...EMPTY_MEASUREMENT_DRAFT,
        unit: measurementDisplayUnit,
      });
      setMeasurementErrors({});
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save measurement profile.');
    } finally {
      setMeasurementSaving(false);
    }
  };

  const handleDeleteMeasurement = async (id: number) => {
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      await api.deleteMeasurementProfile(session, id);
      const nextList = await api.listMeasurementProfiles(session);
      setMeasurementProfiles(nextList);
      setPendingDeleteMeasurementId(null);
      setStatusMessage('Measurement profile removed.');
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setErrorMessage(err instanceof Error ? err.message : 'Unable to delete measurement profile.');
    }
  };

  const handleSettleOrderPayment = async (
    orderId: number,
    phase: 'full' | 'advance' | 'balance',
    method: Exclude<PaymentMethod, 'cod'>,
  ) => {
    if (!session) {
      return;
    }
    setOrderPaymentBusyId(orderId);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const initiated = await api.initiatePayment(session, {
        order_id: orderId,
        method,
        phase,
      });
      const paymentId = initiated.payments[0]?.payment.id;
      if (paymentId) {
        await api.sandboxCompletePayment(session, paymentId, { outcome: 'paid' });
      }
      const nextOrders = await api.listOrders(session);
      setOrders(nextOrders);
      setStatusMessage(
        phase === 'balance'
          ? `Remaining stitching balance settled for order #${orderId}.`
          : `Payment completed and order #${orderId} confirmed.`,
      );
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setErrorMessage(err instanceof Error ? err.message : 'Unable to complete order payment.');
    } finally {
      setOrderPaymentBusyId(null);
    }
  };

  const handleCancelOrder = async (orderId: number, reason?: string) => {
    try {
      await api.cancelOrder(session, orderId, { reason });
      const nextOrders = await api.listOrders(session);
      setOrders(nextOrders);
      setStatusMessage(`Order #${orderId} has been cancelled.`);
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setErrorMessage(err instanceof Error ? err.message : 'Unable to cancel order.');
    }
  };

  const handleRequestReturn = async (orderId: number, reason: string, isDefective?: boolean) => {
    try {
      await api.requestReturn(session, orderId, { reason, is_defective: isDefective });
      const nextOrders = await api.listOrders(session);
      setOrders(nextOrders);
      setStatusMessage(`Return requested for order #${orderId}. Pickup will be arranged.`);
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setErrorMessage(err instanceof Error ? err.message : 'Unable to request return.');
    }
  };

  const handleRequestRework = async (orderId: number, instructions: string) => {
    try {
      await api.requestRework(session, orderId, { instructions });
      const nextOrders = await api.listOrders(session);
      setOrders(nextOrders);
      setStatusMessage(`Rework request submitted for order #${orderId}. Tailor notified.`);
    } catch (err: unknown) {
      if (err instanceof SessionExpiredError) return;
      setErrorMessage(err instanceof Error ? err.message : 'Unable to request rework.');
    }
  };

  if (!session) {
    return (
      <AuthPageView
        navItems={navItems}
        mode={authMode}
        roleTab={roleTab}
        sellerAccountType={sellerAccountType}
        cartCount={cartCount}
        email={email}
        password={password}
        otp={otp}
        otpSentMessage={otpSentMessage}
        name={name}
        fieldErrors={fieldErrors}
        formError={formError}
        sessionNotice={sessionNotice}
        submitting={submitting}
        showDemoLogin={import.meta.env.DEV}
        onNavigate={onNavigate}
        onModeChange={handleModeChange}
        onRoleTabChange={(nextRole) => {
          setRoleTab(nextRole);
          setFormError(null);
          setFieldErrors({});
        }}
        onSellerAccountTypeChange={setSellerAccountType}
        onFieldChange={handleFieldChange}
        onPasswordLogin={() => void handlePasswordLogin()}
        onDemoLogin={() => void handleDemoLogin()}
        onRequestOtp={() => void handleRequestOtp()}
        onVerifyOtp={() => void handleVerifyOtp()}
        onRegister={() => void handleRegister()}
        onForgotPasswordRequest={handleForgotPasswordRequest}
        onResetPassword={handleResetPassword}
      />
    );
  }

  if (session.user.role !== 'customer') {
    return (
      <div className="min-h-screen bg-canvas text-ink">
        <div className="mx-auto max-w-xl px-4 py-16 text-center">
          <div className="msc-panel">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sage-ink">
              Signed in as {session.user.role}
            </p>
            <h1 className="mt-2 font-display text-3xl font-semibold text-deep">
              {session.user.name}
            </h1>
            <p className="mt-2 text-sm text-ink-soft">Email: {session.user.email}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              {session.user.role === 'seller' ? (
                <button
                  type="button"
                  onClick={() => onNavigate('seller-dashboard')}
                  className="rounded-[8px] bg-wine px-4 py-2 text-xs font-semibold text-white transition hover:bg-deep"
                >
                  Open Seller Dashboard
                </button>
              ) : null}
              {session.user.role === 'tailor' ? (
                <button
                  type="button"
                  onClick={() => onNavigate('tailor-dashboard')}
                  className="rounded-[8px] bg-wine px-4 py-2 text-xs font-semibold text-white transition hover:bg-deep"
                >
                  Open Tailor Dashboard
                </button>
              ) : null}
              {session.user.role === 'admin' ? (
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="rounded-[8px] bg-wine px-4 py-2 text-xs font-semibold text-white transition hover:bg-deep"
                >
                  Open Admin Dashboard
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="rounded-[8px] border border-wine bg-transparent px-4 py-2 text-xs font-semibold text-wine transition hover:bg-cream"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AccountDashboardView
      navItems={navItems}
      activeTab={activeTab}
      userEmail={session.user.email}
      userPhone={session.user.phone}
      userName={session.user.name}
      cartCount={cartCount}
      profileDraft={profileDraft}
      profileErrors={profileErrors}
      profileSaving={profileSaving}
      addresses={addresses}
      addressFormOpen={addressFormOpen}
      addressDraft={addressDraft}
      addressErrors={addressErrors}
      addressSaving={addressSaving}
      pendingDeleteId={pendingDeleteId}
      statusMessage={statusMessage}
      errorMessage={errorMessage}
      loading={loadingDashboard}
      notifications={notifications}
      onNavigate={onNavigate}
      onTabChange={(tab) => {
        setActiveTab(tab);
        setStatusMessage(null);
        setErrorMessage(null);
        onTabRouteChange(tab);
      }}
      onLogout={() => void handleLogout()}
      onProfileChange={(patch) => {
        setProfileDraft((prev) => ({ ...prev, ...patch }));
        setProfileErrors((prev) => {
          const next = { ...prev };
          for (const key of Object.keys(patch)) {
            delete next[key];
          }
          return next;
        });
      }}
      onProfileSave={() => void handleProfileSave()}
      onOpenNewAddress={() => {
        setAddressDraft(EMPTY_ADDRESS_DRAFT);
        setAddressErrors({});
        setAddressFormOpen(true);
      }}
      onEditAddress={(address) => {
        setAddressDraft({
          id: address.id,
          label: address.label,
          line1: address.line1,
          city: address.city,
          state: address.state,
          pincode: address.pincode,
          is_default: address.is_default,
        });
        setAddressErrors({});
        setAddressFormOpen(true);
      }}
      onCloseAddressForm={() => {
        setAddressFormOpen(false);
        setAddressErrors({});
      }}
      onAddressChange={(patch) => {
        setAddressDraft((prev) => ({ ...prev, ...patch }));
        setAddressErrors((prev) => {
          const next = { ...prev };
          for (const key of Object.keys(patch)) {
            delete next[key];
          }
          return next;
        });
      }}
      onAddressSave={() => void handleAddressSave()}
      onSetDefaultAddress={(id) => void handleSetDefault(id)}
      onRequestDeleteAddress={setPendingDeleteId}
      onConfirmDeleteAddress={(id) => void handleDeleteAddress(id)}
      measurementProfiles={measurementProfiles}
      measurementDisplayUnit={measurementDisplayUnit}
      measurementFormOpen={measurementFormOpen}
      measurementGuideOpen={measurementGuideOpen}
      measurementDraft={measurementDraft}
      measurementErrors={measurementErrors}
      measurementSaving={measurementSaving}
      pendingDeleteMeasurementId={pendingDeleteMeasurementId}
      onMeasurementDisplayUnitChange={setMeasurementDisplayUnit}
      onToggleMeasurementGuide={() => setMeasurementGuideOpen((open) => !open)}
      onOpenNewMeasurement={() => {
        setMeasurementDraft({
          ...EMPTY_MEASUREMENT_DRAFT,
          unit: measurementDisplayUnit,
        });
        setMeasurementErrors({});
        setMeasurementFormOpen(true);
      }}
      onEditMeasurement={(profile) => {
        setMeasurementDraft(measurementDraftFromProfile(profile));
        setMeasurementErrors({});
        setMeasurementFormOpen(true);
      }}
      onCloseMeasurementForm={() => {
        setMeasurementFormOpen(false);
        setMeasurementErrors({});
      }}
      onMeasurementDraftChange={(patch) => {
        setMeasurementDraft((prev) => ({ ...prev, ...patch }));
        if (patch.label !== undefined && measurementErrors.label) {
          setMeasurementErrors((prev) => {
            const next = { ...prev };
            delete next.label;
            return next;
          });
        }
      }}
      onMeasurementDraftUnitChange={(unit: MeasurementUnit) => {
        setMeasurementDraft((prev) => convertDraftUnit(prev, unit));
        setMeasurementErrors({});
      }}
      onMeasurementFieldChange={(key: MeasurementFieldKey, value: string) => {
        setMeasurementDraft((prev) => ({
          ...prev,
          values: { ...prev.values, [key]: value },
        }));
        if (measurementErrors[key]) {
          setMeasurementErrors((prev) => {
            const next = { ...prev };
            delete next[key];
            return next;
          });
        }
      }}
      onMeasurementSave={() => void handleMeasurementSave()}
      onRequestDeleteMeasurement={setPendingDeleteMeasurementId}
      onConfirmDeleteMeasurement={(id) => void handleDeleteMeasurement(id)}
      orders={orders}
      orderPaymentBusyId={orderPaymentBusyId}
      onSettleOrderPayment={(orderId, phase, method) =>
        void handleSettleOrderPayment(orderId, phase, method)
      }
      onCancelOrder={(orderId, reason) => void handleCancelOrder(orderId, reason)}
      onRequestReturn={(orderId, reason, isDefective) =>
        void handleRequestReturn(orderId, reason, isDefective)
      }
      onRequestRework={(orderId, instructions) => void handleRequestRework(orderId, instructions)}
    />
  );
}
