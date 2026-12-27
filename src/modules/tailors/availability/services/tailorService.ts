import { MOCK_TAILORS, TailorProfileDto } from '../models/tailorModels.ts';

export class TailorService {
  private tailors: TailorProfileDto[];

  constructor(tailors: TailorProfileDto[] = MOCK_TAILORS) {
    this.tailors = tailors;
  }

  getAllTailors(): TailorProfileDto[] {
    return this.tailors.filter((t) => t.account_status === 'active');
  }

  getTailorById(id: number): TailorProfileDto | null {
    return this.tailors.find((t) => t.id === id) ?? null;
  }

  findNearbyTailors(locationQuery: string): TailorProfileDto[] {
    const q = locationQuery.toLowerCase();
    return this.tailors.filter(
      (t) =>
        t.location.toLowerCase().includes(q) ||
        t.service_areas.some((area) => area.toLowerCase().includes(q)),
    );
  }
}
