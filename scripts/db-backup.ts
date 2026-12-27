import {
  createDatabaseBackup,
  createPgClient,
  createPostgresRepositoriesWithClient,
  restoreDatabaseBackup,
  seedDatabase,
  writeBackupFile,
} from '../src/shared/index.ts';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const verifyRestore = args.includes('--verify-restore');
  const outIdx = args.indexOf('--out');
  const outPath = outIdx >= 0 ? args[outIdx + 1] : undefined;

  if (verifyRestore) {
    const handle = createPostgresRepositoriesWithClient({
      databaseUrl: process.env.DATABASE_URL,
    });
    await handle.migrate();
    try {
      await seedDatabase(handle.repositories);
      const snapshot = await createDatabaseBackup(handle.client);
      const restoreClient = createPgClient();
      try {
        const result = await restoreDatabaseBackup(restoreClient, snapshot);
        console.log(JSON.stringify({ snapshot_rows: snapshot.total_rows, restore: result }));
      } finally {
        await restoreClient.close();
      }
    } finally {
      await handle.close();
    }
    return;
  }

  const client = createPgClient({ databaseUrl: process.env.DATABASE_URL });
  try {
    const snapshot = await createDatabaseBackup(client);
    if (outPath) {
      const savedPath = await writeBackupFile(outPath, snapshot);
      console.log(JSON.stringify({ saved_path: savedPath, total_rows: snapshot.total_rows }));
    } else {
      console.log(JSON.stringify({ created_at: snapshot.created_at, total_rows: snapshot.total_rows, checksum_sha256: snapshot.checksum_sha256 }));
    }
  } finally {
    await client.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
