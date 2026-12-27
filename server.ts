import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import express from 'express';
import { createApp } from './src/app.ts';
import {
  createLogger,
  initializeRepositories,
  loadConfig,
  seedDatabase,
} from './src/shared/index.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer(): Promise<void> {
  const baseConfig = loadConfig();
  const hasExplicitStorageEnv = Boolean(
    process.env.STORAGE_MODE?.trim() ||
      process.env.DATABASE_URL?.trim() ||
      process.env.PGLITE_DATA_DIR?.trim(),
  );
  const config = hasExplicitStorageEnv
    ? baseConfig
    : (() => {
        const pgliteDataDir = path.resolve(__dirname, '.data/pglite');
        fs.mkdirSync(pgliteDataDir, { recursive: true });
        return {
          ...baseConfig,
          storageMode: 'postgresql' as const,
          pgliteDataDir,
        };
      })();
  const logger = createLogger({ level: config.logLevel });
  const { repositories } = await initializeRepositories(config);
  await seedDatabase(repositories);
  const app = createApp({ mountNotFound: false, config, logger, repositories });

  if (config.nodeEnv === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req, res, next) => {
        if (
          req.path.startsWith('/api') ||
          req.path === '/health' ||
          req.path.startsWith('/health/')
        ) {
          next();
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(config.port, '0.0.0.0', () => {
    logger.info('server_started', {
      port: config.port,
      nodeEnv: config.nodeEnv,
      apiPrefix: config.apiPrefix,
    });
  });
}

startServer().catch((err: unknown) => {
  const logger = createLogger({ level: 'error' });
  logger.error('server_start_failed', {
    message: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
