import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AccountDashboardView } from '../components/AccountDashboard.tsx';
import { AuthPageView } from '../components/AuthPages.tsx';

const NAV_ITEMS = [
  { id: 'home', label: 'Home', href: '#home' },
  { id: 'products', label: 'Shop', href: '#products' },
  { id: 'account', label: 'Account', href: '#account' },
];

const noop = () => undefined;

describe('Stage 16: Customer account UI views (Email Primary Auth, Customer/Seller/Admin)', () => {
  it('UI-ACC-01: renders email-based login, OTP, sign-up forms with inline field errors and no mobile input', () => {
    const loginHtml = renderToStaticMarkup(
      <AuthPageView
        navItems={NAV_ITEMS}
        mode="login"
        cartCount={0}
        email="bad-email"
        password=""
        otp=""
        otpSentMessage={null}
        name=""
        fieldErrors={{
          email: 'Enter a valid email address.',
          password: 'Enter your password.',
        }}
        formError="Invalid email address or password"
        sessionNotice="Your session expired. Please sign in again."
        onNavigate={noop}
        onModeChange={noop}
        onFieldChange={noop}
        onPasswordLogin={noop}
        onRequestOtp={noop}
        onVerifyOtp={noop}
        onRegister={noop}
      />,
    );

    expect(loginHtml).toContain('Welcome back');
    expect(loginHtml).toContain('Email address');
    expect(loginHtml).not.toContain('id="auth-phone"');
    expect(loginHtml).not.toContain('Mobile number');
    expect(loginHtml).toContain('Your session expired. Please sign in again.');
    expect(loginHtml).toContain('Enter a valid email address.');
    expect(loginHtml).toContain('Enter your password.');
    expect(loginHtml).toContain('Invalid email address or password');
    expect(loginHtml).toContain('>Login<');
    expect(loginHtml).toContain('Forgot password?');

    const otpHtml = renderToStaticMarkup(
      <AuthPageView
        navItems={NAV_ITEMS}
        mode="otp"
        cartCount={1}
        email="ananya@example.com"
        password=""
        otp=""
        otpSentMessage="If the email address is registered, an OTP has been sent."
        name=""
        fieldErrors={{ otp: 'Enter the 6-digit OTP code.' }}
        formError={null}
        sessionNotice={null}
        onNavigate={noop}
        onModeChange={noop}
        onFieldChange={noop}
        onPasswordLogin={noop}
        onRequestOtp={noop}
        onVerifyOtp={noop}
        onRegister={noop}
      />,
    );

    expect(otpHtml).toContain('Login with email OTP');
    expect(otpHtml).toContain('6-digit OTP');
    expect(otpHtml).toContain('Verify OTP &amp; login');
    expect(otpHtml).toContain('Resend OTP');

    const registerHtml = renderToStaticMarkup(
      <AuthPageView
        navItems={NAV_ITEMS}
        mode="register"
        cartCount={0}
        email=""
        password=""
        otp=""
        otpSentMessage={null}
        name=""
        fieldErrors={{}}
        formError={null}
        sessionNotice={null}
        onNavigate={noop}
        onModeChange={noop}
        onFieldChange={noop}
        onPasswordLogin={noop}
        onRequestOtp={noop}
        onVerifyOtp={noop}
        onRegister={noop}
      />,
    );

    expect(registerHtml).toContain('Create your customer account');
    expect(registerHtml).toContain('Full name');
    expect(registerHtml).toContain('Email address');
    expect(registerHtml).not.toContain('Mobile number');
    expect(registerHtml).toContain('Minimum 8 characters');

    const adminHtml = renderToStaticMarkup(
      <AuthPageView
        navItems={NAV_ITEMS}
        mode="register"
        roleTab="admin"
        cartCount={0}
        email=""
        password=""
        otp=""
        otpSentMessage={null}
        name=""
        fieldErrors={{}}
        formError={null}
        sessionNotice={null}
        onNavigate={noop}
        onModeChange={noop}
        onFieldChange={noop}
        onPasswordLogin={noop}
        onRequestOtp={noop}
        onVerifyOtp={noop}
        onRegister={noop}
      />,
    );

    expect(adminHtml).toContain('Admin login');
    expect(adminHtml).toContain('Admin signup is disabled');
    expect(adminHtml).not.toContain('Create an account');

    const demoCustomerHtml = renderToStaticMarkup(
      <AuthPageView
        navItems={NAV_ITEMS}
        mode="login"
        roleTab="customer"
        cartCount={0}
        email=""
        password=""
        otp=""
        otpSentMessage={null}
        name=""
        fieldErrors={{}}
        formError={null}
        sessionNotice={null}
        showDemoLogin
        onNavigate={noop}
        onModeChange={noop}
        onFieldChange={noop}
        onPasswordLogin={noop}
        onDemoLogin={noop}
        onRequestOtp={noop}
        onVerifyOtp={noop}
        onRegister={noop}
      />,
    );
    expect(demoCustomerHtml).toContain('One-click Demo Customer Login');
    expect(demoCustomerHtml).toContain('demo.customer@mystylecloset.in');

    const demoAdminHtml = renderToStaticMarkup(
      <AuthPageView
        navItems={NAV_ITEMS}
        mode="login"
        roleTab="admin"
        cartCount={0}
        email=""
        password=""
        otp=""
        otpSentMessage={null}
        name=""
        fieldErrors={{}}
        formError={null}
        sessionNotice={null}
        showDemoLogin
        onNavigate={noop}
        onModeChange={noop}
        onFieldChange={noop}
        onPasswordLogin={noop}
        onDemoLogin={noop}
        onRequestOtp={noop}
        onVerifyOtp={noop}
        onRegister={noop}
      />,
    );
    expect(demoAdminHtml).toContain('One-click Demo Admin Login (Dev only)');
    expect(demoAdminHtml).toContain('demo.admin@mystylecloset.in');
    expect(demoAdminHtml).toContain('Disabled in production');

    const prodHiddenHtml = renderToStaticMarkup(
      <AuthPageView
        navItems={NAV_ITEMS}
        mode="login"
        roleTab="admin"
        cartCount={0}
        email=""
        password=""
        otp=""
        otpSentMessage={null}
        name=""
        fieldErrors={{}}
        formError={null}
        sessionNotice={null}
        showDemoLogin={false}
        onNavigate={noop}
        onModeChange={noop}
        onFieldChange={noop}
        onPasswordLogin={noop}
        onDemoLogin={noop}
        onRequestOtp={noop}
        onVerifyOtp={noop}
        onRegister={noop}
      />,
    );
    expect(prodHiddenHtml).not.toContain('One-click Demo');
  });

  it('UI-ACC-02: renders profile editor, saved addresses manager, and order history in AccountDashboardView', () => {
    const profileHtml = renderToStaticMarkup(
      <AccountDashboardView
        navItems={NAV_ITEMS}
        activeTab="profile"
        userEmail="ananya@example.com"
        userName="Ananya Rao"
        cartCount={2}
        profileDraft={{
          name: 'Ananya Rao',
          email: 'ananya@example.com',
          birth_date: '1997-04-15',
          preferred_language: 'kn',
        }}
        profileErrors={{}}
        addresses={[]}
        addressFormOpen={false}
        addressDraft={{
          id: null,
          label: 'Home',
          line1: '',
          city: '',
          state: 'Karnataka',
          pincode: '',
          is_default: false,
        }}
        addressErrors={{}}
        pendingDeleteId={null}
        statusMessage="Profile updated successfully."
        errorMessage={null}
        onNavigate={noop}
        onTabChange={noop}
        onLogout={noop}
        onProfileChange={noop}
        onProfileSave={noop}
        onOpenNewAddress={noop}
        onEditAddress={noop}
        onCloseAddressForm={noop}
        onAddressChange={noop}
        onAddressSave={noop}
        onSetDefaultAddress={noop}
        onRequestDeleteAddress={noop}
        onConfirmDeleteAddress={noop}
      />,
    );

    expect(profileHtml).toContain('Hello, Ananya Rao');
    expect(profileHtml).toContain('Email: ananya@example.com');
    expect(profileHtml).toContain('Profile details');
    expect(profileHtml).toContain('Profile updated successfully.');
    expect(profileHtml).toContain('Kannada');

    const addressesHtml = renderToStaticMarkup(
      <AccountDashboardView
        navItems={NAV_ITEMS}
        activeTab="addresses"
        userEmail="ananya@example.com"
        userName="Ananya Rao"
        cartCount={0}
        profileDraft={{
          name: 'Ananya Rao',
          email: 'ananya@example.com',
          birth_date: '',
          preferred_language: 'en',
        }}
        profileErrors={{}}
        addresses={[
          {
            id: 1,
            user_id: 1,
            label: 'Home',
            line1: '10 MG Road',
            city: 'Gokak',
            state: 'Karnataka',
            pincode: '591307',
            is_default: true,
            created_at: '2026-12-23T00:00:00.000Z',
            updated_at: '2026-12-23T00:00:00.000Z',
          },
        ]}
        addressFormOpen
        addressDraft={{
          id: null,
          label: 'Work',
          line1: '24 Station Road',
          city: 'Gokak',
          state: 'Karnataka',
          pincode: '591307',
          is_default: false,
        }}
        addressErrors={{ pincode: 'Enter a valid 6-digit Indian pincode.' }}
        pendingDeleteId={1}
        statusMessage={null}
        errorMessage={null}
        onNavigate={noop}
        onTabChange={noop}
        onLogout={noop}
        onProfileChange={noop}
        onProfileSave={noop}
        onOpenNewAddress={noop}
        onEditAddress={noop}
        onCloseAddressForm={noop}
        onAddressChange={noop}
        onAddressSave={noop}
        onSetDefaultAddress={noop}
        onRequestDeleteAddress={noop}
        onConfirmDeleteAddress={noop}
      />,
    );

    expect(addressesHtml).toContain('Saved addresses');
    expect(addressesHtml).toContain('New delivery address');
    expect(addressesHtml).toContain('Enter a valid 6-digit Indian pincode.');
    expect(addressesHtml).toContain('10 MG Road');
    expect(addressesHtml).toContain('Default');
    expect(addressesHtml).toContain('Confirm delete');

    const ordersHtml = renderToStaticMarkup(
      <AccountDashboardView
        navItems={NAV_ITEMS}
        activeTab="orders"
        userEmail="ananya@example.com"
        userName="Ananya Rao"
        cartCount={0}
        profileDraft={{
          name: 'Ananya Rao',
          email: 'ananya@example.com',
          birth_date: '',
          preferred_language: 'en',
        }}
        profileErrors={{}}
        addresses={[]}
        addressFormOpen={false}
        addressDraft={{
          id: null,
          label: 'Home',
          line1: '',
          city: '',
          state: 'Karnataka',
          pincode: '',
          is_default: false,
        }}
        addressErrors={{}}
        pendingDeleteId={null}
        statusMessage={null}
        errorMessage={null}
        onNavigate={noop}
        onTabChange={noop}
        onLogout={noop}
        onProfileChange={noop}
        onProfileSave={noop}
        onOpenNewAddress={noop}
        onEditAddress={noop}
        onCloseAddressForm={noop}
        onAddressChange={noop}
        onAddressSave={noop}
        onSetDefaultAddress={noop}
        onRequestDeleteAddress={noop}
        onConfirmDeleteAddress={noop}
      />,
    );

    expect(ordersHtml).toContain('Order history');
    expect(ordersHtml).toContain('Browse collections');
  });
});
