/**
 * Shared primitive types from INDEX.md section 4 and 04_Database_Design.md section 1.
 * Money is always stored as integer paise; timestamps are always UTC ISO strings.
 */

export type Paise = number;

export type UtcIsoString = string;

export type StorageMode = 'in-memory' | 'postgresql';

export interface BaseEntity {
  id: number;
  createdAt: UtcIsoString;
  updatedAt: UtcIsoString;
}
