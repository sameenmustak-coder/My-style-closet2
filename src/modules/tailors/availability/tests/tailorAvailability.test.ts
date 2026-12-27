import { describe, expect, it } from 'vitest';
import { MOCK_TAILORS, MOCK_TAILOR_SERVICES } from '../models/tailorModels.ts';
import { AvailabilityService } from '../services/availabilityService.ts';
import { BookingService } from '../services/bookingService.ts';
import { QuotationService } from '../services/quotationService.ts';
import { TailorMatchingService } from '../services/tailorMatchingService.ts';
import { TailorService } from '../services/tailorService.ts';

describe('Stage 1: AI Tailor Availability Foundation', () => {
  it('TAILOR-FDN-01: validates tailor profiles and services mock data', () => {
    expect(MOCK_TAILORS.length).toBeGreaterThan(0);
    expect(MOCK_TAILOR_SERVICES.length).toBeGreaterThan(0);
    for (const t of MOCK_TAILORS) {
      expect(t.id).toBeTypeOf('number');
      expect(t.name).toBeTypeOf('string');
      expect(t.rating).toBeGreaterThan(0);
    }
  });

  it('TAILOR-FDN-02: availabilityService respects booking capacity constraints', () => {
    const avail = new AvailabilityService();
    const slots = avail.getAvailableSlots(1, '2026-12-28');
    expect(slots.length).toBeGreaterThan(0);
    expect(avail.isSlotAvailable(1, '2026-12-28')).toBe(true);
  });

  it('TAILOR-FDN-03: bookingService creates and updates booking statuses', () => {
    const bookingSvc = new BookingService();
    const booking = bookingSvc.createBooking({
      customer_id: 1,
      tailor_id: 1,
      service_id: 101,
      requested_date: '2026-12-28',
      delivery_date: '2027-01-05',
      requirements: 'Custom designer silk blouse',
    });
    expect(booking.status).toBe('Pending');

    const updated = bookingSvc.updateBookingStatus(booking.id, 'Confirmed');
    expect(updated?.status).toBe('Confirmed');
  });

  it('TAILOR-FDN-04: quotationService handles tailor pricing and customer approval', () => {
    const quoteSvc = new QuotationService();
    const q = quoteSvc.createQuotation({
      booking_id: 999,
      tailor_id: 1,
      price_paise: 150000,
      additional_charges_paise: 5000,
      estimated_delivery_date: '2027-01-05',
    });
    expect(q.status).toBe('sent');

    const accepted = quoteSvc.respondToQuotation(q.id, 'accepted');
    expect(accepted?.status).toBe('accepted');
  });

  it('TAILOR-FDN-05: tailorMatchingService matches tailors based on location and services', () => {
    const matchingSvc = new TailorMatchingService(new TailorService(), new AvailabilityService());
    const matched = matchingSvc.matchTailors({
      location: 'Gokak',
      serviceName: 'Blouse stitching',
      date: '2026-12-28',
    });
    expect(matched.length).toBeGreaterThan(0);
    expect(matched[0].id).toBe(1);
  });
});
