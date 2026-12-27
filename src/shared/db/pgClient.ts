import { AsyncLocalStorage } from 'node:async_hooks';
import { PGlite } from '@electric-sql/pglite';
import { Pool, type PoolClient } from 'pg';

export interface PgQueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface PgSqlExecutor {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<PgQueryResult<T>>;
  exec(sql: string): Promise<void>;
}

export interface PgClient extends PgSqlExecutor {
  transaction<T>(fn: () => Promise<T>): Promise<T>;
  ensureReady(onFirstReady?: (executor: PgSqlExecutor) => Promise<void>): Promise<void>;
  close(): Promise<void>;
}

class PoolClientExecutor implements PgSqlExecutor {
  private readonly client: PoolClient;

  constructor(client: PoolClient) {
    this.client = client;
  }

  async query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<PgQueryResult<T>> {
    const result = await this.client.query(sql, params);
    return {
      rows: result.rows as T[],
      rowCount: result.rowCount ?? result.rows.length,
    };
  }

  async exec(sql: string): Promise<void> {
    await this.client.query(sql);
  }
}

class PoolPgClient implements PgClient {
  private readonly pool: Pool;
  private readonly txStorage = new AsyncLocalStorage<PgSqlExecutor>();
  private readyPromise: Promise<void> | null = null;
  private readyDone = false;

  constructor(connectionString?: string) {
    this.pool = new Pool({
      ...(connectionString ? { connectionString } : {}),
      max: 20,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      statement_timeout: 15_000,
    });
    // Prevent unhandled 'error' events on idle PostgreSQL clients from crashing the process.
    this.pool.on('error', () => undefined);
  }

  private currentExecutor(): PgSqlExecutor | null {
    return this.txStorage.getStore() ?? null;
  }

  async ensureReady(onFirstReady?: (executor: PgSqlExecutor) => Promise<void>): Promise<void> {
    if (this.readyDone) {
      return;
    }
    if (!this.readyPromise) {
      this.readyPromise = (async () => {
        if (onFirstReady) {
          const client = await this.pool.connect();
          try {
            await onFirstReady(new PoolClientExecutor(client));
          } finally {
            client.release();
          }
        }
        this.readyDone = true;
      })();
    }
    try {
      await this.readyPromise;
    } catch (err) {
      this.readyPromise = null;
      throw err;
    }
  }

  async query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<PgQueryResult<T>> {
    const tx = this.currentExecutor();
    if (tx) {
      return tx.query<T>(sql, params);
    }
    const result = await this.pool.query(sql, params);
    return {
      rows: result.rows as T[],
      rowCount: result.rowCount ?? result.rows.length,
    };
  }

  async exec(sql: string): Promise<void> {
    const tx = this.currentExecutor();
    if (tx) {
      await tx.exec(sql);
      return;
    }
    await this.pool.query(sql);
  }

  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    const existing = this.currentExecutor();
    if (existing) {
      return fn();
    }

    const client = await this.pool.connect();
    const executor = new PoolClientExecutor(client);
    try {
      await client.query('BEGIN');
      const result = await this.txStorage.run(executor, fn);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

class PGlitePgClient implements PgClient {
  private readonly db: PGlite;
  private readonly txStorage = new AsyncLocalStorage<PgSqlExecutor>();
  private txTail: Promise<void> = Promise.resolve();
  private readyPromise: Promise<void> | null = null;
  private readyDone = false;

  constructor(dataDir?: string) {
    this.db = dataDir ? new PGlite(dataDir) : new PGlite();
  }

  private rawExecutor(): PgSqlExecutor {
    return {
      query: async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
        const result = await this.db.query<T>(sql, params);
        return {
          rows: result.rows,
          rowCount: result.affectedRows ?? result.rows.length,
        };
      },
      exec: async (sql: string) => {
        await this.db.exec(sql);
      },
    };
  }

  async ensureReady(onFirstReady?: (executor: PgSqlExecutor) => Promise<void>): Promise<void> {
    if (this.readyDone) {
      return;
    }
    if (!this.readyPromise) {
      this.readyPromise = (async () => {
        await this.db.waitReady;
        if (onFirstReady) {
          await onFirstReady(this.rawExecutor());
        }
        this.readyDone = true;
      })();
    }
    try {
      await this.readyPromise;
    } catch (err) {
      this.readyPromise = null;
      throw err;
    }
  }

  async query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<PgQueryResult<T>> {
    const active = this.txStorage.getStore();
    if (active) {
      return active.query<T>(sql, params);
    }
    // Wait for any open single-connection transaction to finish before issuing standalone queries.
    await this.txTail.catch(() => undefined);
    return this.rawExecutor().query<T>(sql, params);
  }

  async exec(sql: string): Promise<void> {
    const active = this.txStorage.getStore();
    if (active) {
      await active.exec(sql);
      return;
    }
    await this.txTail.catch(() => undefined);
    await this.rawExecutor().exec(sql);
  }

  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    const existing = this.txStorage.getStore();
    if (existing) {
      return fn();
    }

    let releaseLock!: () => void;
    const prevLock = this.txTail;
    this.txTail = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });

    await prevLock.catch(() => undefined);
    try {
      const executor = this.rawExecutor();
      await executor.exec('BEGIN');
      try {
        const result = await this.txStorage.run(executor, fn);
        await executor.exec('COMMIT');
        return result;
      } catch (err) {
        await executor.exec('ROLLBACK').catch(() => undefined);
        throw err;
      }
    } finally {
      releaseLock();
    }
  }

  async close(): Promise<void> {
    await this.db.close();
  }
}

export interface CreatePgClientOptions {
  databaseUrl?: string;
  pgliteDataDir?: string;
}

export function createPgClient(options: CreatePgClientOptions = {}): PgClient {
  const url = options.databaseUrl?.trim();
  if (url && !url.startsWith('pglite://')) {
    return new PoolPgClient(url);
  }
  const pgliteDir =
    options.pgliteDataDir ??
    (url && url.startsWith('pglite://') ? url.slice('pglite://'.length) || undefined : undefined);
  return new PGlitePgClient(pgliteDir);
}
