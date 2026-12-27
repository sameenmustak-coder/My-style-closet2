import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AccountDashboardView } from '../../account/components/AccountDashboard.tsx';
import {
  EMPTY_MEASUREMENT_VALUES,
  MeasurementProfilesPanel,
} from '../components/MeasurementProfilesPanel.tsx';

const noop = () => undefined;

describe('Stage 21: Measurement profiles UI', () => {
  it('UI-MEA-01: renders Measurements tab inside AccountDashboardView with converted cm values and how-to-measure guide', () => {
    const html = renderToStaticMarkup(
      <AccountDashboardView
        navItems={[{ id: 'account', label: 'Account', href: '#account' }]}
        activeTab="measurements"
        userPhone="9876545001"
        userName="Ananya Deshmukh"
        cartCount={0}
        profileDraft={{
          name: 'Ananya Deshmukh',
          email: '',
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
        measurementProfiles={[
          {
            id: 1,
            user_id: 10,
            label: 'Festive Anarkali Fit',
            unit: 'inch',
            measurements: {
              bust: 36,
              waist: 30,
              hip: 40,
              length: 48,
            },
            created_at: '2026-12-23T00:00:00.000Z',
            updated_at: '2026-12-23T00:00:00.000Z',
          },
        ]}
        measurementDisplayUnit="cm"
        measurementGuideOpen
      />,
    );

    expect(html).toContain('Measurement profiles');
    expect(html).toContain('Festive Anarkali Fit');
    expect(html).toContain('91.44 cm');
    expect(html).toContain('76.2 cm');
    expect(html).toContain('101.6 cm');
    expect(html).toContain('121.92 cm');
    expect(html).toContain('Saved in inch · shown in cm');
    expect(html).toContain('How to measure accurately');
    expect(html).toContain('1 inch = 2.54 cm');
    expect(html).toContain('Bust / Chest');
  });

  it('UI-MEA-02: renders range hints and impossible-value validation errors on MeasurementProfilesPanel form', () => {
    const html = renderToStaticMarkup(
      <MeasurementProfilesPanel
        profiles={[]}
        displayUnit="inch"
        formOpen
        guideOpen={false}
        draft={{
          id: null,
          label: '',
          unit: 'inch',
          values: {
            ...EMPTY_MEASUREMENT_VALUES,
            bust: '-4',
            waist: '28',
            hip: '38',
            length: '42',
          },
        }}
        errors={{
          label: 'Enter a profile name (1–60 characters), e.g. My Kurti Fit.',
          bust: 'Bust / Chest must be between 22 and 65 inch.',
        }}
        pendingDeleteId={null}
        onDisplayUnitChange={noop}
        onToggleGuide={noop}
        onOpenNew={noop}
        onEdit={noop}
        onCloseForm={noop}
        onDraftChange={noop}
        onDraftUnitChange={noop}
        onFieldValueChange={noop}
        onSave={noop}
        onRequestDelete={noop}
        onConfirmDelete={noop}
      />,
    );

    expect(html).toContain('New measurement profile');
    expect(html).toContain('Allowed: 18–61 inch');
    expect(html).toContain('Bust / Chest must be between 22 and 65 inch.');
    expect(html).toContain('Enter a profile name (1–60 characters)');
  });
});
