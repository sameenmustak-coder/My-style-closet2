import { TailorProfileDto } from '../models/tailorModels.ts';
import { AvailabilityService } from './availabilityService.ts';
import { TailorService } from './tailorService.ts';

export interface TailorMatchingCriteria {
  location?: string;
  serviceName?: string;
  maxBudgetPaise?: number;
  date?: string;
}

export class TailorMatchingService {
  private tailorService: TailorService;
  private availabilityService: AvailabilityService;

  constructor(tailorService?: TailorService, availabilityService?: AvailabilityService) {
    this.tailorService = tailorService ?? new TailorService();
    this.availabilityService = availabilityService ?? new AvailabilityService();
  }

  matchTailors(criteria: TailorMatchingCriteria): TailorProfileDto[] {
    const tailors = this.tailorService.getAllTailors();

    return tailors
      .filter((tailor) => {
        // 1. Location check
        if (criteria.location) {
          const matchesLoc =
            tailor.location.toLowerCase().includes(criteria.location.toLowerCase()) ||
            tailor.service_areas.some((a) =>
              a.toLowerCase().includes(criteria.location!.toLowerCase()),
            ) ||
            tailor.service_type === 'online';
          if (!matchesLoc) return false;
        }

        // 2. Service check
        if (criteria.serviceName) {
          const hasService = tailor.services_offered.some((s) =>
            s.toLowerCase().includes(criteria.serviceName!.toLowerCase()),
          );
          if (!hasService) return false;
        }

        // 3. Availability check
        if (criteria.date) {
          const available = this.availabilityService.isSlotAvailable(tailor.id, criteria.date);
          if (!available) return false;
        }

        return true;
      })
      .sort((a, b) => b.rating - a.rating); // Sort by highest rating
  }
}
