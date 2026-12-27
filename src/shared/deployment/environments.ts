import type { StorageMode } from '../types.ts';

export type DeploymentEnvironment = 'local' | 'test' | 'staging' | 'production';

export interface EnvironmentProfile {
  name: DeploymentEnvironment;
  purpose: string;
  defaultStorageMode: StorageMode;
  paymentGatewayMode: 'sandbox' | 'live';
  otpProviderMode: 'fake' | 'live';
  backupsEnabled: boolean;
  storageVersioningRequired: boolean;
  requiresManualApprovalForDeploy: boolean;
  monitoringLevel: 'basic' | 'minimal' | 'standard' | 'full';
}

export const DEPLOYMENT_ENVIRONMENTS: Record<DeploymentEnvironment, EnvironmentProfile> = {
  local: {
    name: 'local',
    purpose: 'Developer machine with in-memory data, then local PostgreSQL',
    defaultStorageMode: 'in-memory',
    paymentGatewayMode: 'sandbox',
    otpProviderMode: 'fake',
    backupsEnabled: false,
    storageVersioningRequired: false,
    requiresManualApprovalForDeploy: false,
    monitoringLevel: 'basic',
  },
  test: {
    name: 'test',
    purpose: 'Automatic test runs on every code change',
    defaultStorageMode: 'in-memory',
    paymentGatewayMode: 'sandbox',
    otpProviderMode: 'fake',
    backupsEnabled: false,
    storageVersioningRequired: false,
    requiresManualApprovalForDeploy: false,
    monitoringLevel: 'minimal',
  },
  staging: {
    name: 'staging',
    purpose: 'Copy of production with sandbox payment and fake SMS',
    defaultStorageMode: 'postgresql',
    paymentGatewayMode: 'sandbox',
    otpProviderMode: 'fake',
    backupsEnabled: true,
    storageVersioningRequired: true,
    requiresManualApprovalForDeploy: false,
    monitoringLevel: 'standard',
  },
  production: {
    name: 'production',
    purpose: 'Live system with backups and monitoring',
    defaultStorageMode: 'postgresql',
    paymentGatewayMode: 'live',
    otpProviderMode: 'live',
    backupsEnabled: true,
    storageVersioningRequired: true,
    requiresManualApprovalForDeploy: true,
    monitoringLevel: 'full',
  },
};

export function resolveDeploymentEnvironment(raw?: string): DeploymentEnvironment {
  const normalized = (raw?.trim().toLowerCase() || 'local') as DeploymentEnvironment;
  if (!(normalized in DEPLOYMENT_ENVIRONMENTS)) {
    throw new Error(
      `Invalid APP_ENV "${raw}": must be one of ${Object.keys(DEPLOYMENT_ENVIRONMENTS).join(', ')}`,
    );
  }
  return normalized;
}

export function getEnvironmentProfile(env: DeploymentEnvironment): EnvironmentProfile {
  return DEPLOYMENT_ENVIRONMENTS[env];
}

export function validateEnvironmentReadiness(
  env: DeploymentEnvironment,
  vars: NodeJS.ProcessEnv,
): { ready: boolean; errors: string[] } {
  const profile = DEPLOYMENT_ENVIRONMENTS[env];
  const errors: string[] = [];

  if (profile.defaultStorageMode === 'postgresql' && vars.STORAGE_MODE !== 'postgresql') {
    errors.push(`${env} requires STORAGE_MODE=postgresql`);
  }

  if (env === 'production') {
    if (!vars.DATABASE_URL?.trim()) {
      errors.push('production requires DATABASE_URL');
    }
    if (!vars.PAYMENT_WEBHOOK_SECRET?.trim()) {
      errors.push('production requires PAYMENT_WEBHOOK_SECRET');
    }
    if (!vars.COURIER_WEBHOOK_SECRET?.trim()) {
      errors.push('production requires COURIER_WEBHOOK_SECRET');
    }
  }

  return {
    ready: errors.length === 0,
    errors,
  };
}
