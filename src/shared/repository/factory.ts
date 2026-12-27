import type { AppConfig } from '../config.ts';
import { createInMemoryRepositories } from './inMemory.ts';
import type { RepositoryRegistry } from './interfaces.ts';
import {
  createPostgresRepositories,
  createPostgresRepositoriesWithClient,
  type PostgresRepositoryHandle,
} from './postgres.ts';

export function createRepositories(
  config: Pick<AppConfig, 'storageMode' | 'databaseUrl' | 'pgliteDataDir'>,
): RepositoryRegistry {
  if (config.storageMode === 'in-memory') {
    return createInMemoryRepositories();
  }

  return createPostgresRepositories({
    databaseUrl: config.databaseUrl,
    pgliteDataDir: config.pgliteDataDir,
  });
}

export async function initializeRepositories(
  config: Pick<AppConfig, 'storageMode' | 'databaseUrl' | 'pgliteDataDir'>,
): Promise<{ repositories: RepositoryRegistry; close: () => Promise<void> }> {
  if (config.storageMode === 'in-memory') {
    return {
      repositories: createInMemoryRepositories(),
      close: async () => undefined,
    };
  }

  const handle: PostgresRepositoryHandle = createPostgresRepositoriesWithClient({
    databaseUrl: config.databaseUrl,
    pgliteDataDir: config.pgliteDataDir,
  });
  await handle.migrate();
  return {
    repositories: handle.repositories,
    close: handle.close,
  };
}
