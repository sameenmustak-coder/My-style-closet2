import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { StitchRequestPageView } from '../components/StitchRequestPage.tsx';
import { TailorQuotesPageView } from '../components/TailorQuotesPage.tsx';

const noop = () => undefined;

describe('Stage 22–23: Custom stitching & quotation UI', () => {
  it('UI-STI-01: renders sign-in prompt when guest visits custom stitching studio', () => {
    const html = renderToStaticMarkup(
      <StitchRequestPageView
        navItems={[{ id: 'studio', label: 'Studio', href: '#studio' }]}
        isSignedIn={false}
        cartCount={0}
        designImageUrls={[]}
        measurementProfiles={[]}
        selectedMeasurementId={null}
        fabricSource="customer"
        tailors={[]}
        selectedTailorId={null}
        requests={[]}
        onNavigate={noop}
        onOpenAccount={noop}
        onOpenSignIn={noop}
        onOpenMeasurements={noop}
        onUploadDesignFile={noop}
        onRemoveDesignUrl={noop}
        onSelectMeasurement={noop}
        onSelectFabricSource={noop}
        onSelectTailor={noop}
        onSubmitRequest={noop}
      />,
    );

    expect(html).toContain('Request custom stitching');
    expect(html).toContain('Sign in to start a custom stitching request');
    expect(html).toContain('Sign in to continue');
  });

  it('UI-STI-02: renders design previews, measurement selection, fabric source, approved tailors, and QUOTE_REQUESTED requests', () => {
    const html = renderToStaticMarkup(
      <StitchRequestPageView
        navItems={[{ id: 'studio', label: 'Studio', href: '#studio' }]}
        isSignedIn
        cartCount={1}
        designImageUrls={['/api/v1/media/11111111-1111-1111-1111-111111111111.png']}
        measurementProfiles={[
          {
            id: 5,
            user_id: 2,
            label: 'Festive Kurti Fit',
            unit: 'inch',
            measurements: { bust: 36, waist: 30, hip: 40, length: 44 },
            created_at: '2026-12-23T00:00:00.000Z',
            updated_at: '2026-12-23T00:00:00.000Z',
          },
        ]}
        selectedMeasurementId={5}
        fabricSource="seller"
        tailors={[
          {
            tailor: {
              id: 3,
              user_id: 9,
              status: 'approved',
              turnaround_days: 5,
              service_area: 'Gokak — MG Road',
              rating_avg: 4.9,
              created_at: '2026-12-23T00:00:00.000Z',
              updated_at: '2026-12-23T00:00:00.000Z',
            },
            name: 'Savita Patwardhan',
            skills: ['Anarkali Suit'],
            services: [
              {
                id: 1,
                tailor_id: 3,
                garment_type: 'Anarkali Suit',
                base_price_paise: 120_000,
                created_at: '2026-12-23T00:00:00.000Z',
                updated_at: '2026-12-23T00:00:00.000Z',
              },
            ],
          },
        ]}
        selectedTailorId={3}
        requests={[
          {
            stitch_request: {
              id: 12,
              user_id: 2,
              tailor_id: 3,
              measurement_id: 5,
              fabric_source: 'seller',
              status: 'QUOTE_REQUESTED',
              created_at: '2026-12-23T00:00:00.000Z',
              updated_at: '2026-12-23T00:00:00.000Z',
            },
            design_images: [
              {
                id: 1,
                stitch_request_id: 12,
                url: '/api/v1/media/11111111-1111-1111-1111-111111111111.png',
                created_at: '2026-12-23T00:00:00.000Z',
                updated_at: '2026-12-23T00:00:00.000Z',
              },
            ],
            measurement_profile: {
              id: 5,
              label: 'Festive Kurti Fit',
              unit: 'inch',
              measurements: { bust: 36, waist: 30, hip: 40, length: 44 },
            },
            tailor: {
              id: 3,
              name: 'Savita Patwardhan',
              service_area: 'Gokak — MG Road',
              turnaround_days: 5,
            },
          },
        ]}
        onNavigate={noop}
        onOpenAccount={noop}
        onOpenSignIn={noop}
        onOpenMeasurements={noop}
        onUploadDesignFile={noop}
        onRemoveDesignUrl={noop}
        onSelectMeasurement={noop}
        onSelectFabricSource={noop}
        onSelectTailor={noop}
        onSubmitRequest={noop}
      />,
    );

    expect(html).toContain('01. Upload design images');
    expect(html).toContain('02. Select measurement profile');
    expect(html).toContain('03. Choose fabric source');
    expect(html).toContain('04. Choose an approved tailor');
    expect(html).toContain('Festive Kurti Fit');
    expect(html).toContain('Seller supplies fabric');
    expect(html).toContain('Savita Patwardhan');
    expect(html).toContain('Anarkali Suit from ₹1,200');
    expect(html).toContain('Request #12');
    expect(html).toContain('Quote requested');
  });

  it('UI-STI-03: renders customer quotation accept/decline controls on QUOTED sent quote and hides actions on expired quote', () => {
    const html = renderToStaticMarkup(
      <StitchRequestPageView
        navItems={[{ id: 'studio', label: 'Studio', href: '#studio' }]}
        isSignedIn
        cartCount={0}
        designImageUrls={[]}
        measurementProfiles={[]}
        selectedMeasurementId={null}
        fabricSource="customer"
        tailors={[]}
        selectedTailorId={null}
        requests={[
          {
            stitch_request: {
              id: 14,
              user_id: 2,
              tailor_id: 3,
              measurement_id: 5,
              fabric_source: 'customer',
              status: 'QUOTED',
              created_at: '2026-12-23T00:00:00.000Z',
              updated_at: '2026-12-23T00:00:00.000Z',
            },
            design_images: [],
            measurement_profile: null,
            tailor: {
              id: 3,
              name: 'Savita Patwardhan',
              service_area: 'Gokak',
              turnaround_days: 5,
            },
            quotations: [
              {
                id: 7,
                stitch_request_id: 14,
                price_paise: 145_000,
                promised_date: '2026-12-30',
                expires_at: '2026-12-26T10:00:00.000Z',
                status: 'sent',
                created_at: '2026-12-23T00:00:00.000Z',
                updated_at: '2026-12-23T00:00:00.000Z',
              },
            ],
          },
          {
            stitch_request: {
              id: 15,
              user_id: 2,
              tailor_id: 3,
              measurement_id: 5,
              fabric_source: 'seller',
              status: 'QUOTED',
              created_at: '2026-12-23T00:00:00.000Z',
              updated_at: '2026-12-23T00:00:00.000Z',
            },
            design_images: [],
            measurement_profile: null,
            tailor: null,
            quotations: [
              {
                id: 8,
                stitch_request_id: 15,
                price_paise: 190_000,
                promised_date: '2026-12-29',
                expires_at: '2026-12-24T10:00:00.000Z',
                status: 'expired',
                created_at: '2026-12-23T00:00:00.000Z',
                updated_at: '2026-12-24T10:00:00.000Z',
              },
            ],
          },
        ]}
        onNavigate={noop}
        onOpenAccount={noop}
        onOpenSignIn={noop}
        onOpenMeasurements={noop}
        onUploadDesignFile={noop}
        onRemoveDesignUrl={noop}
        onSelectMeasurement={noop}
        onSelectFabricSource={noop}
        onSelectTailor={noop}
        onSubmitRequest={noop}
        onAcceptQuotation={noop}
        onDeclineQuotation={noop}
      />,
    );

    expect(html).toContain('Quotation #7');
    expect(html).toContain('₹1,450');
    expect(html).toContain('50% advance on acceptance: ₹725');
    expect(html).toContain('Promised by 2026-12-30');
    expect(html).toContain('Accept quotation');
    expect(html).toContain('Decline');
    expect(html).toContain('Quotation #8');
    expect(html).toContain('Expired');
  });

  it('UI-STI-04: renders TailorQuotesPageView quotation workbench with measurements, designs, and quotation form', () => {
    const html = renderToStaticMarkup(
      <TailorQuotesPageView
        navItems={[{ id: 'studio', label: 'Studio', href: '#studio' }]}
        isSignedIn
        isTailor
        tailorName="Savita Patwardhan"
        cartCount={0}
        requests={[
          {
            stitch_request: {
              id: 21,
              user_id: 2,
              tailor_id: 3,
              measurement_id: 5,
              fabric_source: 'customer',
              status: 'QUOTE_REQUESTED',
              created_at: '2026-12-23T00:00:00.000Z',
              updated_at: '2026-12-23T00:00:00.000Z',
            },
            customer_name: 'Kavya Patil',
            design_images: [
              {
                id: 1,
                stitch_request_id: 21,
                url: '/api/v1/media/22222222-2222-2222-2222-222222222222.png',
                created_at: '2026-12-23T00:00:00.000Z',
                updated_at: '2026-12-23T00:00:00.000Z',
              },
            ],
            measurement_profile: {
              id: 5,
              label: 'Festive Kurti Fit',
              unit: 'inch',
              measurements: { bust: 36, waist: 30, hip: 40, length: 44 },
            },
            tailor: null,
            quotations: [],
          },
          {
            stitch_request: {
              id: 22,
              user_id: 2,
              tailor_id: 3,
              measurement_id: 5,
              fabric_source: 'seller',
              status: 'ACCEPTED',
              created_at: '2026-12-23T00:00:00.000Z',
              updated_at: '2026-12-23T00:00:00.000Z',
            },
            customer_name: 'Priya Kulkarni',
            design_images: [],
            measurement_profile: null,
            tailor: null,
            quotations: [
              {
                id: 9,
                stitch_request_id: 22,
                price_paise: 180_000,
                promised_date: '2026-12-31',
                expires_at: '2026-12-26T10:00:00.000Z',
                status: 'accepted',
                created_at: '2026-12-23T00:00:00.000Z',
                updated_at: '2026-12-24T00:00:00.000Z',
              },
            ],
          },
        ]}
        onNavigate={noop}
        onOpenAccount={noop}
        onOpenSignIn={noop}
        onRefresh={noop}
        onExpireOverdue={noop}
        onSendQuotation={noop}
      />,
    );

    expect(html).toContain('Tailor Workbench · Savita Patwardhan');
    expect(html).toContain('Stitching requests &amp; quotations');
    expect(html).toContain('Stitching Request #21');
    expect(html).toContain('Customer: Kavya Patil');
    expect(html).toContain('Bust 36 · Waist 30 · Hip 40 · Length 44');
    expect(html).toContain('Send quotation');
    expect(html).toContain('Check expired quotes');
    expect(html).toContain('Stitching Request #22');
    expect(html).toContain('Accepted — ready for work');
    expect(html).toContain('Quotation #9 · ₹1,800');
  });
});
