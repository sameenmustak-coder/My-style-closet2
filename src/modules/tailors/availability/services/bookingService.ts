import { BookingStatus, TailorBookingDto } from '../models/tailorModels.ts';

export class BookingService {
  private bookings: TailorBookingDto[] = [];

  createBooking(input: Omit<TailorBookingDto, 'id' | 'status'>): TailorBookingDto {
    const newBooking: TailorBookingDto = {
      ...input,
      id: Date.now(),
      status: 'Pending',
    };
    this.bookings.push(newBooking);
    return newBooking;
  }

  updateBookingStatus(bookingId: number, status: BookingStatus): TailorBookingDto | null {
    const booking = this.bookings.find((b) => b.id === bookingId);
    if (!booking) return null;
    booking.status = status;
    return booking;
  }

  getBookingsForTailor(tailorId: number): TailorBookingDto[] {
    return this.bookings.filter((b) => b.tailor_id === tailorId);
  }

  getBookingsForCustomer(customerId: number): TailorBookingDto[] {
    return this.bookings.filter((b) => b.customer_id === customerId);
  }
}
