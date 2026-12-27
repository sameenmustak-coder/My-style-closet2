import type { StorageMode, UtcIsoString } from '../../../shared/index.ts';

export interface HealthRecord {
  status: 'ok';
  service: string;
  storage: StorageMode;
  timestamp: UtcIsoString;
}
