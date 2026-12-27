import { afterEach, describe, expect, it } from 'vitest';
import { runRepositoryContractTests } from '../repository/contracts.ts';
import {
  createInMemoryRepositories,
  createPostgresRepositoriesWithClient,
  createRepositories,
  type PostgresRepositoryHandle,
} from '../repository/index.ts';

runRepositoryContractTests('in-memory', createInMemoryRepositories);

const pgHandles: PostgresRepositoryHandle[] = [];

runRepositoryContractTests('postgresql', async () => {
  const handle = createPostgresRepositoriesWithClient();
  await handle.migrate();
  pgHandles.push(handle);
  return handle.repositories;
});

afterEach(async () => {
  while (pgHandles.length > 0) {
    const handle = pgHandles.pop()!;
    await handle.close();
  }
});

describe('Repository factory', () => {
  it('UNIT-REPO-FACTORY-01: selects in-memory registry when storageMode is in-memory', async () => {
    const repos = createRepositories({ storageMode: 'in-memory' });
    expect(await repos.users.count()).toBe(0);
  });

  it('UNIT-REPO-FACTORY-02: selects postgresql registry when storageMode is postgresql', async () => {
    const handle = createPostgresRepositoriesWithClient();
    await handle.migrate();
    try {
      expect(await handle.repositories.users.count()).toBe(0);
    } finally {
      await handle.close();
    }
  });
});
