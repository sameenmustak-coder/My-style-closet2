import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  AccountDashboardView,
  type AddressDraft,
} from '../../account/components/AccountDashboard.tsx';

const EMPTY_ADDRESS_DRAFT: AddressDraft = {
  id: null,
  label: '',
  line1: '',
  city: '',
  state: '',
  pincode: '',
  is_default: false,
};

const NAV = [
  { id: 'home', label: 'Home', href: '#home' },
  { id: 'products', label: 'Shop', href: '#products' },
  { id: 'account', label: 'Account', href: '#account' },
];
const noop = () => {};

describe('Stage 30: Notifications UI (WF 1, 6; DB 9)', () => {
  it('UI-NOT-01: renders notifications tab with channel badge, event type, title, message, and delivery status', () => {
    const html = renderToStaticMarkup(
      <AccountDashboardView
        navItems={NAV}
        activeTab="notifications"
        userPhone="9876571001"
        userName="Ananya Rao"
        cartCount={0}
        profileDraft={{
          name: 'Ananya Rao',
          email: '',
          birth_date: '',
          preferred_language: 'en',
        }}
        profileErrors={{}}
        addresses={[]}
        addressFormOpen={false}
        addressDraft={EMPTY_ADDRESS_DRAFT}
        addressErrors={{}}
        pendingDeleteId={null}
        statusMessage={null}
        errorMessage={null}
        notifications={[
          {
            id: 1,
            user_id: 10,
            channel: 'sms',
            event_type: 'ORDER_SHIPPED',
            title: 'Order #42 Shipped',
            message: 'Your order #42 has shipped with Delhivery. Tracking ID: DLV-9988.',
            recipient: '9876571001',
            delivery_status: 'delivered',
            created_at: '2026-12-24T08:00:00.000Z',
            updated_at: '2026-12-24T08:00:00.000Z',
          },
        ]}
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

    expect(html).toContain('Notifications &amp; Alerts');
    expect(html).toContain('sms');
    expect(html).toContain('ORDER SHIPPED');
    expect(html).toContain('Order #42 Shipped');
    expect(html).toContain('DLV-9988');
    expect(html).toContain('delivered');
  });

  it('UI-NOT-02: renders empty state when user has no notifications yet', () => {
    const html = renderToStaticMarkup(
      <AccountDashboardView
        navItems={NAV}
        activeTab="notifications"
        userPhone="9876571001"
        userName="Ananya Rao"
        cartCount={0}
        profileDraft={{
          name: 'Ananya Rao',
          email: '',
          birth_date: '',
          preferred_language: 'en',
        }}
        profileErrors={{}}
        addresses={[]}
        addressFormOpen={false}
        addressDraft={EMPTY_ADDRESS_DRAFT}
        addressErrors={{}}
        pendingDeleteId={null}
        statusMessage={null}
        errorMessage={null}
        notifications={[]}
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

    expect(html).toContain('No notifications yet');
  });
});
