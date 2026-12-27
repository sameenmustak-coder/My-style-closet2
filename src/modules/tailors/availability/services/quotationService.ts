import { TailorQuotationDto } from '../models/tailorModels.ts';

export class QuotationService {
  private quotations: TailorQuotationDto[] = [];

  createQuotation(input: Omit<TailorQuotationDto, 'id' | 'status'>): TailorQuotationDto {
    const quotation: TailorQuotationDto = {
      ...input,
      id: Date.now(),
      status: 'sent',
    };
    this.quotations.push(quotation);
    return quotation;
  }

  respondToQuotation(
    quotationId: number,
    status: 'accepted' | 'declined',
  ): TailorQuotationDto | null {
    const q = this.quotations.find((item) => item.id === quotationId);
    if (!q) return null;
    q.status = status;
    return q;
  }

  getQuotationsForBooking(bookingId: number): TailorQuotationDto[] {
    return this.quotations.filter((q) => q.booking_id === bookingId);
  }
}
