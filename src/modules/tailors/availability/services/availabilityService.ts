import { MOCK_AVAILABILITY, TailorAvailabilityDto } from '../models/tailorModels.ts';

export class AvailabilityService {
  private availability: TailorAvailabilityDto[];

  constructor(availability: TailorAvailabilityDto[] = MOCK_AVAILABILITY) {
    this.availability = availability;
  }

  getAvailableSlots(tailorId: number, date: string): string[] {
    const record = this.availability.find((a) => a.tailor_id === tailorId && a.date === date);
    if (!record) {
      return [];
    }
    if (record.booked_count >= record.max_capacity) {
      return []; // Fully booked
    }
    return record.time_slots;
  }

  isSlotAvailable(tailorId: number, date: string): boolean {
    const record = this.availability.find((a) => a.tailor_id === tailorId && a.date === date);
    if (!record) return false;
    return record.booked_count < record.max_capacity;
  }
}
