import {
  resolveDeploymentEnvironment,
  runDeliveryPipeline,
  runShellCommandStep,
  validateEnvironmentReadiness,
} from '../src/shared/index.ts';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const verifyOnly = args.includes('--verify-only');
  const envArgIndex = args.indexOf('--env');
  const targetEnvRaw = envArgIndex >= 0 ? args[envArgIndex + 1] : process.env.APP_ENV;
  const env = resolveDeploymentEnvironment(targetEnvRaw);
  const readiness = validateEnvironmentReadiness(env, process.env);

  if (verifyOnly) {
    if (!readiness.ready && env === 'production') {
      throw new Error(`Environment ${env} failed readiness check: ${readiness.errors.join('; ')}`);
    }
    console.log(JSON.stringify({ environment: env, ready: readiness.ready, errors: readiness.errors }));
    return;
  }

  const result = await runDeliveryPipeline({
    targetEnvironment: env === 'production' ? 'production' : 'staging',
    executors: {
      lint_and_unit: () => runShellCommandStep('npm', ['run', 'lint']),
      api_tests: () =>
        runShellCommandStep('npx', [
          'vitest',
          'run',
          'src/shared/tests/repository.contract.test.ts',
          'src/shared/tests/postgresIntegration.test.ts',
        ]),
      full_regression: () => runShellCommandStep('npm', ['run', 'test:all']),
      security_and_accessibility: () =>
        runShellCommandStep('npx', [
          'vitest',
          'run',
          'src/shared/tests/security.test.ts',
          'src/shared/tests/accessibility.test.tsx',
          'src/shared/tests/performance.test.ts',
        ]),
      deploy_staging: () => runShellCommandStep('npm', ['run', 'build']),
      manual_acceptance: async () => ({
        passed: process.env.MANUAL_ACCEPTANCE_APPROVED === 'true',
        summary:
          process.env.MANUAL_ACCEPTANCE_APPROVED === 'true'
            ? 'Manual acceptance sign-off confirmed'
            : 'Awaiting MANUAL_ACCEPTANCE_APPROVED=true sign-off',
      }),
      deploy_production: () => runShellCommandStep('npm', ['run', 'build']),
    },
  });

  console.log(JSON.stringify(result, null, 2));
  if (!result.passed) {
    process.exitCode = 1;
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
