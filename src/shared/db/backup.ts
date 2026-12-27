import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ValidationError } from '../errors.ts';
import { runMigrations } from './migrator.ts';
import type { PgClient } from './pgClient.ts';

export const BACKUP_TABLES = [
  'users',
  'otp_codes',
  'sessions',
  'audit_logs',
  'customer_profiles',
  'addresses',
  'measurement_profiles',
  'carts',
  'cart_items',
  'wishlist_items',
  'sellers',
  'shops',
  'tailors',
  'tailor_services',
  'bank_accounts',
  'payouts',
  'categories',
  'products',
  'product_variants',
  'product_images',
  'reviews',
  'orders',
  'order_items',
  'payments',
  'refunds',
  'shipments',
  'shipment_events',
  'coupons',
  'coupon_redemptions',
  'stitch_requests',
  'quotations',
  'stitch_design_images',
  'stitch_progress',
  'notifications',
  'banners',
  'return_requests',
  'settings',
] as const;

export type BackupTableName = (typeof BACKUP_TABLES)[number];

const JSONB_COLUMNS_BY_TABLE: Partial<Record<BackupTableName, ReadonlySet<string>>> = {
  measurement_profiles: new Set(['measurements']),
  coupons: new Set(['category_ids']),
  notifications: new Set(['metadata']),
  return_requests: new Set(['photos']),
};

export interface DatabaseBackupSnapshot {
  version: 1;
  created_at: string;
  tables: Record<BackupTableName, Array<Record<string, unknown>>>;
  row_counts: Record<BackupTableName, number>;
  total_rows: number;
  checksum_sha256: string;
}

export interface RestoreBackupResult {
  verified_checksum: boolean;
  restored_tables: number;
  total_rows_restored: number;
  row_counts: Record<BackupTableName, number>;
}

function normalizeRowForSnapshot(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (value instanceof Date) {
      out[key] = value.toISOString();
    } else if (typeof value === 'bigint') {
      out[key] = Number(value);
    } else {
      out[key] = value;
    }
  }
  return out;
}

function computeBackupChecksum(
  payload: Pick<DatabaseBackupSnapshot, 'version' | 'created_at' | 'tables'>,
): string {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

export async function createDatabaseBackup(client: PgClient): Promise<DatabaseBackupSnapshot> {
  await client.ensureReady(async (executor) => {
    await runMigrations(executor);
  });

  const tables = {} as Record<BackupTableName, Array<Record<string, unknown>>>;
  const row_counts = {} as Record<BackupTableName, number>;
  let total_rows = 0;

  for (const table of BACKUP_TABLES) {
    const res = await client.query<Record<string, unknown>>(
      `SELECT * FROM ${table} ORDER BY id ASC`,
    );
    const normalizedRows = res.rows.map(normalizeRowForSnapshot);
    tables[table] = normalizedRows;
    row_counts[table] = normalizedRows.length;
    total_rows += normalizedRows.length;
  }

  const version = 1 as const;
  const created_at = new Date().toISOString();
  const checksum_sha256 = computeBackupChecksum({ version, created_at, tables });

  return {
    version,
    created_at,
    tables,
    row_counts,
    total_rows,
    checksum_sha256,
  };
}

export async function restoreDatabaseBackup(
  client: PgClient,
  snapshot: DatabaseBackupSnapshot,
): Promise<RestoreBackupResult> {
  if (!snapshot || snapshot.version !== 1 || typeof snapshot.tables !== 'object') {
    throw new ValidationError('Invalid backup snapshot format');
  }

  const expectedChecksum = computeBackupChecksum({
    version: snapshot.version,
    created_at: snapshot.created_at,
    tables: snapshot.tables,
  });

  if (snapshot.checksum_sha256 !== expectedChecksum) {
    throw new ValidationError('Backup checksum verification failed: snapshot may be corrupted');
  }

  await client.ensureReady(async (executor) => {
    await runMigrations(executor);
  });

  const row_counts = {} as Record<BackupTableName, number>;
  let total_rows_restored = 0;

  await client.transaction(async () => {
    await client.exec(`TRUNCATE TABLE ${BACKUP_TABLES.join(', ')} RESTART IDENTITY CASCADE;`);

    for (const table of BACKUP_TABLES) {
      const rows = snapshot.tables[table] ?? [];
      const jsonCols = JSONB_COLUMNS_BY_TABLE[table];

      for (const row of rows) {
        const cols = Object.keys(row);
        if (cols.length === 0) {
          continue;
        }
        const values: unknown[] = [];
        const placeholders: string[] = [];

        for (const colName of cols) {
          const val = row[colName];
          const isJson = Boolean(jsonCols?.has(colName));
          if (isJson && val !== null && val !== undefined) {
            values.push(typeof val === 'string' ? val : JSON.stringify(val));
            placeholders.push(`$${values.length}::jsonb`);
          } else {
            values.push(val ?? null);
            placeholders.push(`$${values.length}`);
          }
        }

        const sql = `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders.join(', ')})`;
        await client.query(sql, values);
      }

      if (rows.length > 0) {
        await client.exec(
          `SELECT setval(pg_get_serial_sequence('${table}', 'id'), COALESCE((SELECT MAX(id) FROM ${table}), 1), true);`,
        );
      } else {
        await client.exec(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), 1, false);`);
      }

      row_counts[table] = rows.length;
      total_rows_restored += rows.length;
    }
  });

  return {
    verified_checksum: true,
    restored_tables: BACKUP_TABLES.length,
    total_rows_restored,
    row_counts,
  };
}

export async function writeBackupFile(
  filePath: string,
  snapshot: DatabaseBackupSnapshot,
): Promise<string> {
  const resolved = path.resolve(filePath);
  await fs.mkdir(path.dirname(resolved), { recursive: true });
  await fs.writeFile(resolved, JSON.stringify(snapshot, null, 2), 'utf8');
  return resolved;
}

export async function readBackupFile(filePath: string): Promise<DatabaseBackupSnapshot> {
  const raw = await fs.readFile(path.resolve(filePath), 'utf8');
  return JSON.parse(raw) as DatabaseBackupSnapshot;
}
