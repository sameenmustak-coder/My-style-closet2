import { Eye, EyeOff } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Button, FormField, Modal, type NavItem, TextInput } from '../../../shared/ui/index.ts';
import {
  type FieldErrors,
  validateForgotPasswordRequestForm,
  validateResetPasswordForm,
} from '../services/validators.ts';

export type AuthMode = 'login' | 'otp' | 'register';
export type AuthRoleTab = 'customer' | 'seller' | 'admin';
export type SellerAccountType = 'seller' | 'tailor';

export const AUTH_VISUAL_IMAGE = '/src/assets/images/hero_festive_editorial_1798021845747.jpg';

export interface AuthPageViewProps {
  navItems: NavItem[];
  mode: AuthMode;
  roleTab?: AuthRoleTab;
  sellerAccountType?: SellerAccountType;
  cartCount: number;
  email: string;
  password: string;
  otp: string;
  otpSentMessage: string | null;
  name: string;
  fieldErrors: FieldErrors;
  formError: string | null;
  sessionNotice: string | null;
  submitting?: boolean;
  showDemoLogin?: boolean;
  onNavigate: (id: string) => void;
  onModeChange: (mode: AuthMode) => void;
  onRoleTabChange?: (role: AuthRoleTab) => void;
  onSellerAccountTypeChange?: (type: SellerAccountType) => void;
  onFieldChange: (field: 'email' | 'password' | 'otp' | 'name', value: string) => void;
  onPasswordLogin: () => void;
  onDemoLogin?: () => void;
  onRequestOtp: () => void;
  onVerifyOtp: () => void;
  onRegister: () => void;
  onForgotPasswordRequest?: (email: string) => Promise<{ message: string }>;
  onResetPassword?: (input: {
    email: string;
    code: string;
    newPassword: string;
  }) => Promise<{ message: string }>;
}

const ROLE_LABELS: Record<AuthRoleTab, string> = {
  customer: 'Customer',
  seller: 'Seller',
  admin: 'Admin',
};

export function AuthPageView({
  mode,
  roleTab = 'customer',
  sellerAccountType = 'seller',
  email,
  password,
  otp,
  otpSentMessage,
  name,
  fieldErrors,
  formError,
  sessionNotice,
  submitting = false,
  showDemoLogin = false,
  onNavigate,
  onModeChange,
  onRoleTabChange,
  onSellerAccountTypeChange,
  onFieldChange,
  onPasswordLogin,
  onDemoLogin,
  onRequestOtp,
  onVerifyOtp,
  onRegister,
  onForgotPasswordRequest,
  onResetPassword,
}: AuthPageViewProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotStep, setForgotStep] = useState<'request' | 'reset'>('request');
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [forgotFieldErrors, setForgotFieldErrors] = useState<FieldErrors>({});
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotNotice, setForgotNotice] = useState<string | null>(null);
  const [forgotBusy, setForgotBusy] = useState(false);

  const isAdmin = roleTab === 'admin';
  const effectiveMode: AuthMode = isAdmin && mode === 'register' ? 'login' : mode;

  const openForgotModal = () => {
    setForgotStep('request');
    setForgotEmail(email);
    setResetCode('');
    setResetNewPassword('');
    setResetConfirmPassword('');
    setForgotFieldErrors({});
    setForgotError(null);
    setForgotNotice(null);
    setForgotOpen(true);
  };

  const handleForgotSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setForgotError(null);

    if (forgotStep === 'request') {
      const errors = validateForgotPasswordRequestForm(forgotEmail);
      if (Object.keys(errors).length > 0) {
        setForgotFieldErrors(errors);
        return;
      }
      setForgotBusy(true);
      try {
        const res = onForgotPasswordRequest
          ? await onForgotPasswordRequest(forgotEmail)
          : {
              message:
                'If the email address is registered, password reset instructions have been sent.',
            };
        setForgotNotice(res.message);
        setForgotStep('reset');
        setForgotFieldErrors({});
      } catch (err: unknown) {
        setForgotError(
          err instanceof Error ? err.message : 'Unable to send password reset instructions.',
        );
      } finally {
        setForgotBusy(false);
      }
      return;
    }

    const errors = validateResetPasswordForm({
      email: forgotEmail,
      code: resetCode,
      newPassword: resetNewPassword,
      confirmPassword: resetConfirmPassword,
    });
    if (Object.keys(errors).length > 0) {
      setForgotFieldErrors(errors);
      return;
    }

    setForgotBusy(true);
    try {
      if (onResetPassword) {
        await onResetPassword({
          email: forgotEmail,
          code: resetCode,
          newPassword: resetNewPassword,
        });
      }
      onFieldChange('email', forgotEmail.trim());
      setForgotOpen(false);
    } catch (err: unknown) {
      setForgotError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setForgotBusy(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (effectiveMode === 'register') {
      onRegister();
      return;
    }
    if (effectiveMode === 'otp') {
      if (otpSentMessage) {
        onVerifyOtp();
      } else {
        onRequestOtp();
      }
      return;
    }
    onPasswordLogin();
  };

  const title =
    effectiveMode === 'register'
      ? roleTab === 'seller'
        ? sellerAccountType === 'tailor'
          ? 'Create your tailor studio account'
          : 'Create your seller account'
        : 'Create your customer account'
      : effectiveMode === 'otp'
        ? 'Login with email OTP'
        : roleTab === 'admin'
          ? 'Admin login'
          : roleTab === 'seller'
            ? 'Seller & tailor login'
            : 'Welcome back';

  const modeTabs: Array<{ id: AuthMode; label: string }> = isAdmin
    ? [
        { id: 'login', label: 'Login' },
        { id: 'otp', label: 'OTP login' },
      ]
    : [
        { id: 'login', label: 'Login' },
        { id: 'otp', label: 'OTP login' },
        { id: 'register', label: 'Sign up' },
      ];

  return (
    <div className="min-h-screen bg-cream text-deep">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <div className="bg-deep px-4 py-2 text-center text-[11px] font-normal tracking-[1.5px] text-white">
        A LITTLE LUXURY, A LOT OF YOU · COMPLIMENTARY DELIVERY ON ORDERS OVER ₹1,999
      </div>

      <main
        id="main-content"
        tabIndex={-1}
        className="grid min-h-[calc(100vh-33px)] place-items-center bg-[linear-gradient(120deg,#e6e9de,#fff8f0)] px-4 py-10"
      >
        <section
          aria-label="Account login"
          className="msc-reveal w-[min(460px,96%)] rounded-[6px] border border-line bg-surface p-7 shadow-[var(--shadow-hover)] sm:p-[35px]"
        >
          <a
            href="#home"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('home');
            }}
            className="mb-6 inline-flex items-center gap-2.5 focus-visible:outline-2 focus-visible:outline-wine"
          >
            <span
              aria-hidden="true"
              className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-full bg-wine font-serif text-[22px] text-white"
            >
              M
            </span>
            <span>
              <strong className="block font-display text-[20px] font-bold leading-tight tracking-[0.4px] text-wine">
                MY STYLE CLOSET
              </strong>
              <small className="block text-[9px] uppercase tracking-[2px] text-sage-ink">
                THE ART OF DRESSING
              </small>
            </span>
          </a>

          {/* Role Selector Tabs */}
          <div role="tablist" aria-label="Account role" className="grid grid-cols-3 gap-1.5">
            {(['customer', 'seller', 'admin'] as const).map((role) => {
              const selected = roleTab === role;
              return (
                <button
                  key={role}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    onRoleTabChange?.(role);
                    if (role === 'admin' && mode === 'register') {
                      onModeChange('login');
                    }
                  }}
                  className={[
                    'rounded-[3px] border px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.5px] transition focus-visible:outline-2 focus-visible:outline-wine',
                    selected
                      ? 'border-wine bg-wine text-white'
                      : 'border-line bg-cream text-deep hover:border-wine',
                  ].join(' ')}
                >
                  {ROLE_LABELS[role]}
                </button>
              );
            })}
          </div>

          {/* Auth Mode Tabs (Sign up hidden for Admin) */}
          <div
            role="tablist"
            aria-label="Account access mode"
            className="mt-2.5 flex flex-wrap gap-1.5"
          >
            {modeTabs.map((tab) => {
              const selected = effectiveMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => onModeChange(tab.id)}
                  className={[
                    'rounded-[3px] border px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.4px] transition focus-visible:outline-2 focus-visible:outline-wine',
                    selected
                      ? 'border-deep bg-deep text-white'
                      : 'border-line bg-surface text-deep hover:border-wine hover:text-wine',
                  ].join(' ')}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <h1 className="mt-5 font-display text-[30px] font-semibold leading-tight text-wine">
            {title}
          </h1>
          <p className="mt-1 text-[11px] text-muted">
            {roleTab === 'admin'
              ? 'Authorized administrator access only. Admin signup is disabled.'
              : roleTab === 'seller'
                ? 'Access your boutique shop, products, orders, or tailor studio.'
                : 'Login with your email address to discover your next favourite look.'}
          </p>

          {sessionNotice ? (
            <div
              role="status"
              className="msc-toast mt-4 rounded-[3px] border border-sage-ink/20 bg-sage-light px-3.5 py-2.5 text-[11px] font-medium text-deep"
            >
              {sessionNotice}
            </div>
          ) : null}

          {formError ? (
            <div
              role="alert"
              className="msc-toast mt-4 rounded-[3px] border border-danger/30 bg-[#fae8e7] px-3.5 py-2.5 text-[11px] font-medium text-danger"
            >
              <p>{formError}</p>
              {!isAdmin &&
              effectiveMode === 'login' &&
              formError.toLowerCase().includes('no account found') ? (
                <button
                  type="button"
                  onClick={() => onModeChange('register')}
                  className="mt-1.5 font-semibold text-wine underline underline-offset-2"
                >
                  Create an account now
                </button>
              ) : null}
            </div>
          ) : null}

          {otpSentMessage && effectiveMode === 'otp' ? (
            <div
              role="status"
              className="msc-toast mt-4 rounded-[3px] border border-sage-ink/20 bg-sage-light px-3.5 py-2.5 text-[11px] font-medium text-deep"
            >
              {otpSentMessage}
            </div>
          ) : null}

          <form
            key={`${roleTab}-${effectiveMode}`}
            onSubmit={handleSubmit}
            noValidate
            className="msc-reveal mt-5 space-y-3.5"
          >
            {effectiveMode === 'register' && roleTab === 'seller' ? (
              <div className="space-y-1.5">
                <span className="block text-[10px] font-semibold text-deep">Partner type</span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'seller', label: 'Clothing Seller / Boutique' },
                      { id: 'tailor', label: 'Custom Tailor' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={sellerAccountType === opt.id}
                      onClick={() => onSellerAccountTypeChange?.(opt.id)}
                      className={[
                        'rounded-[3px] border px-3 py-2 text-[10px] font-semibold transition focus-visible:outline-2 focus-visible:outline-wine',
                        sellerAccountType === opt.id
                          ? 'border-wine bg-cream text-wine'
                          : 'border-line bg-surface text-deep hover:border-wine/50',
                      ].join(' ')}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {effectiveMode === 'register' ? (
              <FormField label="Full name" htmlFor="auth-name" required error={fieldErrors.name}>
                <TextInput
                  id="auth-name"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => onFieldChange('name', e.target.value)}
                  placeholder="e.g. Ananya Rao"
                  aria-invalid={Boolean(fieldErrors.name)}
                />
              </FormField>
            ) : null}

            <FormField
              label="Email address"
              htmlFor="auth-email"
              required
              hint={
                effectiveMode === 'register'
                  ? 'Used to login and receive order or password reset updates'
                  : undefined
              }
              error={fieldErrors.email}
            >
              <TextInput
                id="auth-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(e) => onFieldChange('email', e.target.value)}
                placeholder="you@example.com"
                aria-invalid={Boolean(fieldErrors.email)}
              />
            </FormField>

            {effectiveMode === 'login' || effectiveMode === 'register' ? (
              <FormField
                label="Password"
                htmlFor="auth-password"
                required
                hint={effectiveMode === 'register' ? 'Minimum 8 characters' : undefined}
                error={fieldErrors.password}
              >
                <div className="flex gap-1.5">
                  <TextInput
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={
                      effectiveMode === 'register' ? 'new-password' : 'current-password'
                    }
                    value={password}
                    onChange={(e) => onFieldChange('password', e.target.value)}
                    placeholder={
                      effectiveMode === 'register' ? 'Create a password' : 'Enter your password'
                    }
                    className="flex-1"
                    aria-invalid={Boolean(fieldErrors.password)}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="inline-flex shrink-0 items-center gap-1 rounded-[3px] border border-wine bg-transparent px-3 text-[10px] font-semibold uppercase tracking-[0.5px] text-wine transition hover:bg-wine hover:text-white focus-visible:outline-2 focus-visible:outline-wine"
                  >
                    {showPassword ? (
                      <EyeOff size={13} aria-hidden="true" />
                    ) : (
                      <Eye size={13} aria-hidden="true" />
                    )}
                    <span>{showPassword ? 'HIDE' : 'SHOW'}</span>
                  </button>
                </div>
              </FormField>
            ) : null}

            {effectiveMode === 'login' ? (
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <label className="flex cursor-pointer items-center gap-2 text-deep">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#722f37]"
                  />
                  <span>Remember me</span>
                </label>
                <button
                  type="button"
                  onClick={openForgotModal}
                  className="text-[11px] font-medium text-wine underline underline-offset-2"
                >
                  Forgot password?
                </button>
              </div>
            ) : null}

            {effectiveMode === 'otp' && otpSentMessage ? (
              <FormField label="6-digit OTP" htmlFor="auth-otp" required error={fieldErrors.otp}>
                <TextInput
                  id="auth-otp"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => onFieldChange('otp', e.target.value)}
                  placeholder="123456"
                  aria-invalid={Boolean(fieldErrors.otp)}
                />
              </FormField>
            ) : null}

            <div className="pt-1">
              <Button type="submit" fullWidth disabled={submitting}>
                {submitting
                  ? 'Please wait...'
                  : effectiveMode === 'register'
                    ? 'Create account'
                    : effectiveMode === 'otp'
                      ? otpSentMessage
                        ? 'Verify OTP & login'
                        : 'Send OTP'
                      : 'Login'}
              </Button>
            </div>

            {showDemoLogin && effectiveMode === 'login' && onDemoLogin ? (
              <div className="mt-3 rounded-[4px] border border-dashed border-sage-ink/35 bg-cream/70 p-3 text-center">
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.8px] text-sage-ink">
                  {isAdmin ? 'Quick dev admin access' : 'Quick test account'}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  fullWidth
                  disabled={submitting}
                  onClick={onDemoLogin}
                >
                  {isAdmin
                    ? 'One-click Demo Admin Login (Dev only)'
                    : roleTab === 'seller'
                      ? 'One-click Demo Seller Login'
                      : 'One-click Demo Customer Login'}
                </Button>
                <p className="mt-1.5 text-[10px] text-muted">
                  Uses test account{' '}
                  <span className="font-medium text-deep">
                    {isAdmin
                      ? 'demo.admin@mystylecloset.in'
                      : roleTab === 'seller'
                        ? 'demo.seller@mystylecloset.in'
                        : 'demo.customer@mystylecloset.in'}
                  </span>
                  {isAdmin ? ' · Disabled in production' : null}
                </p>
              </div>
            ) : null}

            {effectiveMode === 'otp' && otpSentMessage ? (
              <button
                type="button"
                disabled={submitting}
                onClick={onRequestOtp}
                className="w-full text-center text-[11px] font-semibold text-wine underline underline-offset-4 disabled:opacity-50"
              >
                Resend OTP
              </button>
            ) : null}
          </form>

          {!isAdmin ? (
            <p className="mt-5 text-center text-[11px] text-muted">
              {effectiveMode === 'register' ? (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => onModeChange('login')}
                    className="font-semibold text-wine underline underline-offset-2"
                  >
                    Login
                  </button>
                </>
              ) : (
                <>
                  Don&apos;t have an account?{' '}
                  <button
                    type="button"
                    onClick={() => onModeChange('register')}
                    className="font-semibold text-wine underline underline-offset-2"
                  >
                    Sign Up
                  </button>
                </>
              )}
            </p>
          ) : null}

          <div className="mt-5 rounded-[3px] bg-sage-light px-3.5 py-2.5 text-[11px] leading-relaxed text-deep">
            Protected by server-side role verification. Login with your registered email address
            and password, or switch to OTP login for quick access.
          </div>
        </section>
      </main>

      <Modal
        open={forgotOpen}
        title={forgotStep === 'request' ? 'Reset your password' : 'Enter email reset code'}
        onClose={() => setForgotOpen(false)}
        footer={
          <>
            <Button variant="soft" type="button" onClick={() => setForgotOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setForgotOpen(false);
                onModeChange('otp');
              }}
            >
              Use email OTP instead
            </Button>
          </>
        }
      >
        <form onSubmit={handleForgotSubmit} noValidate className="space-y-3.5">
          <p className="text-xs leading-relaxed text-ink-soft">
            {forgotStep === 'request'
              ? 'Enter your registered email address and we will send password reset instructions.'
              : 'Enter the 6-digit reset code sent to your email address and choose a new password.'}
          </p>

          {forgotNotice ? (
            <div
              role="status"
              className="rounded-[3px] border border-sage-ink/20 bg-sage-light px-3 py-2 text-[11px] font-medium text-deep"
            >
              {forgotNotice}
            </div>
          ) : null}

          {forgotError ? (
            <div
              role="alert"
              className="rounded-[3px] border border-danger/30 bg-[#fae8e7] px-3 py-2 text-[11px] font-medium text-danger"
            >
              {forgotError}
            </div>
          ) : null}

          <FormField
            label="Registered email address"
            htmlFor="forgot-email"
            required
            error={forgotFieldErrors.email}
          >
            <TextInput
              id="forgot-email"
              type="email"
              autoComplete="email"
              value={forgotEmail}
              onChange={(e) => {
                setForgotEmail(e.target.value);
                if (forgotFieldErrors.email) {
                  setForgotFieldErrors((prev) => ({ ...prev, email: '' }));
                }
              }}
              placeholder="you@example.com"
              aria-invalid={Boolean(forgotFieldErrors.email)}
            />
          </FormField>

          {forgotStep === 'reset' ? (
            <>
              <FormField
                label="6-digit reset code"
                htmlFor="reset-code"
                required
                error={forgotFieldErrors.code}
              >
                <TextInput
                  id="reset-code"
                  inputMode="numeric"
                  maxLength={6}
                  value={resetCode}
                  onChange={(e) => {
                    setResetCode(e.target.value);
                    if (forgotFieldErrors.code) {
                      setForgotFieldErrors((prev) => ({ ...prev, code: '' }));
                    }
                  }}
                  placeholder="123456"
                  aria-invalid={Boolean(forgotFieldErrors.code)}
                />
              </FormField>

              <FormField
                label="New password"
                htmlFor="reset-new-password"
                required
                hint="Minimum 8 characters"
                error={forgotFieldErrors.newPassword}
              >
                <TextInput
                  id="reset-new-password"
                  type="password"
                  autoComplete="new-password"
                  value={resetNewPassword}
                  onChange={(e) => {
                    setResetNewPassword(e.target.value);
                    if (forgotFieldErrors.newPassword) {
                      setForgotFieldErrors((prev) => ({ ...prev, newPassword: '' }));
                    }
                  }}
                  placeholder="Create a new password"
                  aria-invalid={Boolean(forgotFieldErrors.newPassword)}
                />
              </FormField>

              <FormField
                label="Confirm new password"
                htmlFor="reset-confirm-password"
                required
                error={forgotFieldErrors.confirmPassword}
              >
                <TextInput
                  id="reset-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={resetConfirmPassword}
                  onChange={(e) => {
                    setResetConfirmPassword(e.target.value);
                    if (forgotFieldErrors.confirmPassword) {
                      setForgotFieldErrors((prev) => ({ ...prev, confirmPassword: '' }));
                    }
                  }}
                  placeholder="Re-enter your new password"
                  aria-invalid={Boolean(forgotFieldErrors.confirmPassword)}
                />
              </FormField>
            </>
          ) : null}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button type="submit" disabled={forgotBusy}>
              {forgotBusy
                ? 'Please wait...'
                : forgotStep === 'request'
                  ? 'Send reset instructions'
                  : 'Update password'}
            </Button>
            {forgotStep === 'reset' ? (
              <button
                type="button"
                disabled={forgotBusy}
                onClick={() => {
                  setForgotStep('request');
                  setForgotError(null);
                  setForgotFieldErrors({});
                }}
                className="text-[11px] font-semibold text-wine underline underline-offset-2"
              >
                Send a new code
              </button>
            ) : null}
          </div>
        </form>
      </Modal>
    </div>
  );
}
