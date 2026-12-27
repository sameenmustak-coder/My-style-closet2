import type { StorageMode, UtcIsoString } from '../../../shared/index.ts';

export interface HealthRepository {
  getStorageMode(): StorageMode;
  getTimestamp(): UtcIsoString;
}

export class InMemoryHealthRepository implements HealthRepository {
  getStorageMode(): StorageMode {
    return 'in-memory';
  }

  getTimestamp(): UtcIsoString {
    return new Date().toISOString();
  }
}
