import { Router } from 'express';
import { AppError, sendError, sendSuccess } from '../../../shared/index.ts';
import type { MonitoringCollector } from '../../../shared/monitoring/metrics.ts';
import { InMemoryHealthRepository } from '../repository/health.repository.ts';
import { HealthService } from '../service/health.service.ts';

export interface HealthRouterOptions {
  service?: HealthService;
  checkReady?: () => Promise<boolean>;
  monitoring?: MonitoringCollector;
}

export function createHealthRouter(serviceOrOptions?: HealthService | HealthRouterOptions): Router {
  const options: HealthRouterOptions =
    serviceOrOptions instanceof HealthService
      ? { service: serviceOrOptions }
      : (serviceOrOptions ?? {});
  const router = Router();
  const healthService = options.service ?? new HealthService(new InMemoryHealthRepository());

  router.get('/', (_req, res) => {
    sendSuccess(res, healthService.getStatus());
  });

  router.get('/ready', async (_req, res) => {
    const status = healthService.getStatus();
    if (!options.checkReady) {
      sendSuccess(res, { ...status, ready: true });
      return;
    }

    try {
      const ready = await options.checkReady();
      if (!ready) {
        sendError(res, new AppError(503, 'SERVICE_UNAVAILABLE', 'Database readiness check failed'));
        return;
      }
      sendSuccess(res, { ...status, ready: true });
    } catch {
      sendError(res, new AppError(503, 'SERVICE_UNAVAILABLE', 'Database readiness check failed'));
    }
  });

  router.get('/metrics', (_req, res) => {
    if (options.monitoring) {
      sendSuccess(res, options.monitoring.getSnapshot());
      return;
    }
    const status = healthService.getStatus();
    sendSuccess(res, {
      service: status.service,
      storage: status.storage,
      uptime_seconds: 0,
      requests_total: 0,
      responses_4xx: 0,
      responses_5xx: 0,
      error_rate_percent: 0,
      p95_latency_ms: 0,
      alerts: [],
      timestamp: status.timestamp,
    });
  });

  return router;
}
