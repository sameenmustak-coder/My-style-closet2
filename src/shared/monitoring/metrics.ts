import type { NextFunction, Request, Response } from 'express';
import type { Logger } from '../logger.ts';
import type { StorageMode } from '../types.ts';

export interface MonitoringAlert {
  id: string;
  severity: 'warning' | 'critical';
  code: string;
  message: string;
  timestamp: string;
}

export interface MonitoringSnapshot {
  service: string;
  storage: StorageMode;
  uptime_seconds: number;
  requests_total: number;
  responses_4xx: number;
  responses_5xx: number;
  error_rate_percent: number;
  p95_latency_ms: number;
  alerts: MonitoringAlert[];
  timestamp: string;
}

export class MonitoringCollector {
  private readonly startedAtMs = Date.now();
  private readonly storage: StorageMode;
  private readonly logger?: Logger;
  private readonly latenciesMs: number[] = [];
  private readonly alerts: MonitoringAlert[] = [];
  private requestsTotal = 0;
  private responses4xx = 0;
  private responses5xx = 0;

  constructor(options: { storage: StorageMode; logger?: Logger }) {
    this.storage = options.storage;
    this.logger = options.logger;
  }

  middleware() {
    return (req: Request, res: Response, next: NextFunction): void => {
      const startNs = process.hrtime.bigint();
      let recorded = false;
      const finalize = (aborted: boolean) => {
        if (recorded) {
          return;
        }
        recorded = true;
        const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
        const statusCode = aborted && !res.writableFinished ? 499 : res.statusCode;
        this.recordRequest(statusCode, durationMs, req.path);
      };
      res.on('finish', () => finalize(false));
      res.on('close', () => finalize(true));
      next();
    };
  }

  recordRequest(statusCode: number, durationMs: number, path = '/'): void {
    this.requestsTotal += 1;
    this.latenciesMs.push(Math.round(durationMs * 100) / 100);
    if (this.latenciesMs.length > 500) {
      this.latenciesMs.shift();
    }

    if (statusCode >= 500) {
      this.responses5xx += 1;
      const alert: MonitoringAlert = {
        id: `alert-${this.alerts.length + 1}`,
        severity: 'critical',
        code: 'HTTP_5XX_ERROR',
        message: `Server error HTTP ${statusCode} observed on ${path}`,
        timestamp: new Date().toISOString(),
      };
      this.alerts.push(alert);
      if (this.alerts.length > 50) {
        this.alerts.shift();
      }
      this.logger?.error('monitoring_alert', {
        code: alert.code,
        severity: alert.severity,
        path,
        statusCode,
      });
    } else if (statusCode >= 400) {
      this.responses4xx += 1;
    }
  }

  getSnapshot(): MonitoringSnapshot {
    const sorted = [...this.latenciesMs].sort((a, b) => a - b);
    const p95Index =
      sorted.length > 0 ? Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95)) : 0;
    const errorRate =
      this.requestsTotal > 0
        ? Math.round((this.responses5xx / this.requestsTotal) * 10_000) / 100
        : 0;

    return {
      service: 'my-style-closet-api',
      storage: this.storage,
      uptime_seconds: Math.max(0, Math.floor((Date.now() - this.startedAtMs) / 1000)),
      requests_total: this.requestsTotal,
      responses_4xx: this.responses4xx,
      responses_5xx: this.responses5xx,
      error_rate_percent: errorRate,
      p95_latency_ms: sorted[p95Index] ?? 0,
      alerts: [...this.alerts],
      timestamp: new Date().toISOString(),
    };
  }
}
