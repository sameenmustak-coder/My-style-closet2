import type { HealthRepository } from '../repository/health.repository.ts';
import type { HealthRecord } from '../schema/health.schema.ts';

export class HealthService {
  private readonly repository: HealthRepository;

  constructor(repository: HealthRepository) {
    this.repository = repository;
  }

  getStatus(): HealthRecord {
    return {
      status: 'ok',
      service: 'my-style-closet-api',
      storage: this.repository.getStorageMode(),
      timestamp: this.repository.getTimestamp(),
    };
  }
}
