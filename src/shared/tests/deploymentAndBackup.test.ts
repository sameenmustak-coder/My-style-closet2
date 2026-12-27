import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import { createHealthRouter } from '../../modules/health/routes/health.routes.ts';
import {
  createDatabaseBackup,
  createErrorHandler,
  createLogger,
  createPgClient,
  createPostgresRepositoriesWithClient,
  getEnvironmentProfile,
  initializeRepositories,
  loadConfig,
  MonitoringCollector,
  readBackupFile,
  resolveDeploymentEnvironment,
  restoreDatabaseBackup,
  runDeliveryPipeline,
  runShellCommandStep,
  seedDatabase,
  validateEnvironmentReadiness,
  writeBackupFile,
} from '../index.ts';

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

describe('Stage 40 — Deployment, CI/CD, Backups & Monitoring', () => {
  it('CICD-ENV-01: defines local, test, staging, and production environments and validates production readiness', () => {
    expect(resolveDeploymentEnvironment(undefined)).toBe('local');
    expect(resolveDeploymentEnvironment('staging')).toBe('staging');
    expect(() => resolveDeploymentEnvironment('unknown')).toThrow(/Invalid APP_ENV/);

    expect(getEnvironmentProfile('local').defaultStorageMode).toBe('in-memory');
    expect(getEnvironmentProfile('test').paymentGatewayMode).toBe('sandbox');
    expect(getEnvironmentProfile('staging').backupsEnabled).toBe(true);
    expect(getEnvironmentProfile('production').requiresManualApprovalForDeploy).toBe(true);

    const invalidProd = validateEnvironmentReadiness('production', {
      STORAGE_MODE: 'in-memory',
    });
    expect(invalidProd.ready).toBe(false);
    expect(invalidProd.errors.length).toBeGreaterThanOrEqual(4);

    const validProd = validateEnvironmentReadiness('production', {
      STORAGE_MODE: 'postgresql',
      DATABASE_URL: 'postgresql://mystyle:pass@db:5432/mystyle',
      PAYMENT_WEBHOOK_SECRET: 'pay-secret',
      COURIER_WEBHOOK_SECRET: 'courier-secret',
    });
    expect(validProd).toEqual({ ready: true, errors: [] });
  });

  it('CICD-PIPE-01: deliberately failing test blocks staging and production deployment in Diagram 6.1 pipeline', async () => {
    let deployStagingCalled = false;
    let deployProdCalled = false;

    const result = await runDeliveryPipeline({
      targetEnvironment: 'production',
      executors: {
        lint_and_unit: async () => ({ passed: true, summary: 'Lint and unit passed' }),
        api_tests: async () => ({ passed: true, summary: 'API tests passed' }),
        // Run an actual subprocess with a deliberately failing assertion to prove CI gate halts release
        full_regression: () =>
          runShellCommandStep(process.execPath, [
            '-e',
            "const assert = require('node:assert'); assert.strictEqual('regression_ok', 'deliberate_failure');",
          ]),
        security_and_accessibility: async () => ({
          passed: true,
          summary: 'Security & accessibility passed',
        }),
        deploy_staging: async () => {
          deployStagingCalled = true;
          return { passed: true, summary: 'Deployed to staging' };
        },
        manual_acceptance: async () => ({ passed: true, summary: 'Approved' }),
        deploy_production: async () => {
          deployProdCalled = true;
          return { passed: true, summary: 'Deployed to production' };
        },
      },
    });

    expect(result.passed).toBe(false);
    expect(result.blocked).toBe(true);
    expect(result.blockedAtStage).toBe('full_regression');
    expect(result.deployedToStaging).toBe(false);
    expect(result.deployedToProduction).toBe(false);
    expect(deployStagingCalled).toBe(false);
    expect(deployProdCalled).toBe(false);

    const regressionStage = result.stages.find((s) => s.stage === 'full_regression');
    const secStage = result.stages.find((s) => s.stage === 'security_and_accessibility');
    const stagingStage = result.stages.find((s) => s.stage === 'deploy_staging');
    const prodStage = result.stages.find((s) => s.stage === 'deploy_production');

    expect(regressionStage?.status).toBe('failed');
    expect(secStage?.status).toBe('blocked');
    expect(stagingStage?.status).toBe('blocked');
    expect(prodStage?.status).toBe('blocked');
  });

  it('CICD-PIPE-02: passing checks deploy to staging and enforce manual acceptance gate before production', async () => {
    const blockedProd = await runDeliveryPipeline({
      targetEnvironment: 'production',
      executors: {
        lint_and_unit: async () => ({ passed: true, summary: 'ok' }),
        api_tests: async () => ({ passed: true, summary: 'ok' }),
        full_regression: async () => ({ passed: true, summary: 'ok' }),
        security_and_accessibility: async () => ({ passed: true, summary: 'ok' }),
        deploy_staging: async () => ({ passed: true, summary: 'staged' }),
        manual_acceptance: async () => ({ passed: false, summary: 'Rejected during UAT' }),
        deploy_production: async () => ({ passed: true, summary: 'deployed' }),
      },
    });

    expect(blockedProd.deployedToStaging).toBe(true);
    expect(blockedProd.deployedToProduction).toBe(false);
    expect(blockedProd.blockedAtStage).toBe('manual_acceptance');

    const promoted = await runDeliveryPipeline({
      targetEnvironment: 'production',
      executors: {
        lint_and_unit: async () => ({ passed: true, summary: 'ok' }),
        api_tests: async () => ({ passed: true, summary: 'ok' }),
        full_regression: async () => ({ passed: true, summary: 'ok' }),
        security_and_accessibility: async () => ({ passed: true, summary: 'ok' }),
        deploy_staging: async () => ({ passed: true, summary: 'staged' }),
        manual_acceptance: async () => ({ passed: true, summary: 'UAT signed off' }),
        deploy_production: async () => ({ passed: true, summary: 'live' }),
      },
    });

    expect(promoted.passed).toBe(true);
    expect(promoted.blocked).toBe(false);
    expect(promoted.deployedToStaging).toBe(true);
    expect(promoted.deployedToProduction).toBe(true);

    const stagingOnly = await runDeliveryPipeline({
      targetEnvironment: 'staging',
      executors: {
        lint_and_unit: async () => ({ passed: true, summary: 'ok' }),
        api_tests: async () => ({ passed: true, summary: 'ok' }),
        full_regression: async () => ({ passed: true, summary: 'ok' }),
        security_and_accessibility: async () => ({ passed: true, summary: 'ok' }),
        deploy_staging: async () => ({ passed: true, summary: 'staged' }),
      },
    });
    expect(stagingOnly.passed).toBe(true);
    expect(stagingOnly.deployedToStaging).toBe(true);
    expect(stagingOnly.deployedToProduction).toBe(false);

    const stagingFailed = await runDeliveryPipeline({
      targetEnvironment: 'production',
      executors: {
        lint_and_unit: async () => ({ passed: true, summary: 'ok' }),
        api_tests: async () => ({ passed: true, summary: 'ok' }),
        full_regression: async () => ({ passed: true, summary: 'ok' }),
        security_and_accessibility: async () => ({ passed: true, summary: 'ok' }),
        deploy_staging: async () => ({ passed: false, summary: 'staging health failed' }),
      },
    });
    expect(stagingFailed.blocked).toBe(true);
    expect(stagingFailed.blockedAtStage).toBe('deploy_staging');

    const thrownGate = await runDeliveryPipeline({
      targetEnvironment: 'staging',
      executors: {
        lint_and_unit: async () => {
          throw new Error('eslint crashed');
        },
        api_tests: async () => ({ passed: true, summary: 'ok' }),
        full_regression: async () => ({ passed: true, summary: 'ok' }),
        security_and_accessibility: async () => ({ passed: true, summary: 'ok' }),
        deploy_staging: async () => ({ passed: true, summary: 'staged' }),
      },
    });
    expect(thrownGate.blocked).toBe(true);
    expect(thrownGate.blockedAtStage).toBe('lint_and_unit');

    const missingApproval = await runDeliveryPipeline({
      targetEnvironment: 'production',
      executors: {
        lint_and_unit: async () => ({ passed: true, summary: 'ok' }),
        api_tests: async () => ({ passed: true, summary: 'ok' }),
        full_regression: async () => ({ passed: true, summary: 'ok' }),
        security_and_accessibility: async () => ({ passed: true, summary: 'ok' }),
        deploy_staging: async () => ({ passed: true, summary: 'staged' }),
      },
    });
    expect(missingApproval.blocked).toBe(true);
    expect(missingApproval.blockedAtStage).toBe('manual_acceptance');
  });

  it('CICD-BK-01: creates PostgreSQL backup with checksum, detects tampering, restores to a clean database, and preserves sequences', async () => {
    const sourceHandle = createPostgresRepositoriesWithClient();
    const targetClient = createPgClient();
    const backupDir = await mkdtemp(path.join(os.tmpdir(), 'msc-backup-'));
    tempDirs.push(backupDir);

    try {
      await sourceHandle.migrate();
      await seedDatabase(sourceHandle.repositories);

      const measurement = await sourceHandle.repositories.measurement_profiles.create({
        user_id: 1,
        label: 'Festive Blouse',
        measurements: { bust: 35, waist: 29, hip: 37, length: 15 },
        unit: 'inch',
      });

      const coupon = await sourceHandle.repositories.coupons.create({
        code: 'BACKUP20',
        type: 'percent',
        value: 20,
        max_discount_paise: 50_000,
        min_order_paise: 100_000,
        valid_from: '2026-01-01T00:00:00.000Z',
        valid_to: '2027-01-01T00:00:00.000Z',
        usage_limit: 10,
        funded_by: 'platform',
        category_ids: [1, 2],
      });

      const snapshot = await createDatabaseBackup(sourceHandle.client);
      expect(snapshot.total_rows).toBeGreaterThanOrEqual(30);
      expect(snapshot.checksum_sha256).toMatch(/^[a-f0-9]{64}$/);

      const backupFilePath = await writeBackupFile(path.join(backupDir, 'backup.json'), snapshot);
      const loadedSnapshot = await readBackupFile(backupFilePath);

      // Tampered backup must be rejected
      await expect(
        restoreDatabaseBackup(targetClient, {
          ...loadedSnapshot,
          checksum_sha256: '0'.repeat(64),
        }),
      ).rejects.toThrow(/checksum verification failed/i);

      // Valid backup restores cleanly into target PostgreSQL database
      const restoreResult = await restoreDatabaseBackup(targetClient, loadedSnapshot);
      expect(restoreResult.verified_checksum).toBe(true);
      expect(restoreResult.restored_tables).toBe(37);
      expect(restoreResult.total_rows_restored).toBe(snapshot.total_rows);

      const restoredHandle = createPostgresRepositoriesWithClient({ client: targetClient });
      const restoredMeasurement = await restoredHandle.repositories.measurement_profiles.findById(
        measurement.id,
      );
      expect(restoredMeasurement).toEqual(measurement);

      const restoredCoupon = await restoredHandle.repositories.coupons.findByCode('BACKUP20');
      expect(restoredCoupon?.id).toBe(coupon.id);
      expect(restoredCoupon?.category_ids).toEqual([1, 2]);

      // Verify BIGSERIAL sequences advance cleanly after restore (no PK collision)
      const postRestoreCategory = await restoredHandle.repositories.categories.create({
        parent_id: null,
        name: 'Sarees',
        slug: 'sarees-post-restore',
      });
      expect(postRestoreCategory.id).toBeGreaterThan(4);
    } finally {
      await sourceHandle.close();
      await targetClient.close();
    }
  }, 20_000);

  it('CICD-MON-01: readiness probe checks DB health, /health/metrics tracks latency & 5xx alerts, and 503 is returned when DB is unhealthy', async () => {
    const logLines: Array<{ level: string; line: string }> = [];
    const logger = createLogger({
      level: 'info',
      write: (line, level) => logLines.push({ level, line }),
    });

    const { repositories, close } = await initializeRepositories({
      storageMode: 'postgresql',
    });
    const monitoring = new MonitoringCollector({ storage: 'postgresql', logger });
    try {
      const app = createApp({
        config: loadConfig({ NODE_ENV: 'test', STORAGE_MODE: 'postgresql' }),
        logger,
        repositories,
        monitoring,
      });

      const readyRes = await request(app).get('/health/ready');
      expect(readyRes.status).toBe(200);
      expect(readyRes.body.data.ready).toBe(true);
      expect(readyRes.body.data.storage).toBe('postgresql');

      const apiReadyRes = await request(app).get('/api/v1/health/ready');
      expect(apiReadyRes.status).toBe(200);
      expect(apiReadyRes.body.data.ready).toBe(true);

      await request(app).get('/api/v1/not-found');

      const metricsRes = await request(app).get('/api/v1/health/metrics');
      expect(metricsRes.status).toBe(200);
      expect(metricsRes.body.data.requests_total).toBeGreaterThanOrEqual(3);
      expect(metricsRes.body.data.responses_4xx).toBe(1);
      expect(metricsRes.body.data.responses_5xx).toBe(0);

      // Verify 5xx triggers structured alert + error counter
      const alertApp = express();
      const alertMonitoring = new MonitoringCollector({ storage: 'postgresql', logger });
      alertApp.use(alertMonitoring.middleware());
      alertApp.get('/boom', () => {
        throw new Error('unexpected crash');
      });
      alertApp.use('/health', createHealthRouter({ monitoring: alertMonitoring }));
      alertApp.use(createErrorHandler(logger));

      const boomRes = await request(alertApp).get('/boom');
      expect(boomRes.status).toBe(500);

      const alertMetrics = await request(alertApp).get('/health/metrics');
      expect(alertMetrics.body.data.responses_5xx).toBe(1);
      expect(alertMetrics.body.data.alerts).toHaveLength(1);
      expect(alertMetrics.body.data.alerts[0].code).toBe('HTTP_5XX_ERROR');
      expect(logLines.some((l) => l.level === 'error' && l.line.includes('monitoring_alert'))).toBe(
        true,
      );

      // Unhealthy DB check returns 503
      const downApp = express();
      downApp.use(
        '/health',
        createHealthRouter({
          checkReady: async () => false,
        }),
      );
      const downRes = await request(downApp).get('/health/ready');
      expect(downRes.status).toBe(503);
      expect(downRes.body.error.code).toBe('SERVICE_UNAVAILABLE');
    } finally {
      await close();
    }
  }, 15_000);
});
