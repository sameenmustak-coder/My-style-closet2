import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * Delivery pipeline stages matching 02_Technical_Specification.md Diagram 6.1:
 * Code change -> Lint and unit tests -> API tests -> Full regression suite
 * -> Security and accessibility checks -> All passed? -> Deploy to staging
 * -> Manual acceptance check -> Deploy to production
 */
export type PipelineStageName =
  | 'lint_and_unit'
  | 'api_tests'
  | 'full_regression'
  | 'security_and_accessibility'
  | 'deploy_staging'
  | 'manual_acceptance'
  | 'deploy_production';

export interface PipelineStepOutcome {
  passed: boolean;
  summary: string;
  durationMs?: number;
}

export type PipelineStageRunner = () => Promise<PipelineStepOutcome>;

export interface PipelineExecutors {
  lint_and_unit: PipelineStageRunner;
  api_tests: PipelineStageRunner;
  full_regression: PipelineStageRunner;
  security_and_accessibility: PipelineStageRunner;
  deploy_staging: PipelineStageRunner;
  manual_acceptance?: PipelineStageRunner;
  deploy_production?: PipelineStageRunner;
}

export interface PipelineStageResult {
  stage: PipelineStageName;
  status: 'passed' | 'failed' | 'blocked' | 'skipped';
  summary: string;
  durationMs: number;
}

export interface DeliveryPipelineResult {
  passed: boolean;
  blocked: boolean;
  blockedAtStage: PipelineStageName | null;
  deployedToStaging: boolean;
  deployedToProduction: boolean;
  stages: PipelineStageResult[];
}

export interface RunDeliveryPipelineOptions {
  executors: PipelineExecutors;
  targetEnvironment?: 'staging' | 'production';
}

export async function runDeliveryPipeline(
  options: RunDeliveryPipelineOptions,
): Promise<DeliveryPipelineResult> {
  const { executors, targetEnvironment = 'staging' } = options;
  const stages: PipelineStageResult[] = [];
  let blockedAtStage: PipelineStageName | null = null;

  const qualityGateOrder: Array<
    'lint_and_unit' | 'api_tests' | 'full_regression' | 'security_and_accessibility'
  > = ['lint_and_unit', 'api_tests', 'full_regression', 'security_and_accessibility'];

  for (const stage of qualityGateOrder) {
    if (blockedAtStage !== null) {
      stages.push({
        stage,
        status: 'blocked',
        summary: `Blocked by earlier failure at ${blockedAtStage}`,
        durationMs: 0,
      });
      continue;
    }

    const start = Date.now();
    try {
      const outcome = await executors[stage]();
      const durationMs = outcome.durationMs ?? Date.now() - start;
      if (outcome.passed) {
        stages.push({
          stage,
          status: 'passed',
          summary: outcome.summary,
          durationMs,
        });
      } else {
        blockedAtStage = stage;
        stages.push({
          stage,
          status: 'failed',
          summary: outcome.summary,
          durationMs,
        });
      }
    } catch (err) {
      blockedAtStage = stage;
      stages.push({
        stage,
        status: 'failed',
        summary: err instanceof Error ? err.message : String(err),
        durationMs: Date.now() - start,
      });
    }
  }

  if (blockedAtStage !== null) {
    stages.push({
      stage: 'deploy_staging',
      status: 'blocked',
      summary: `Deployment blocked: ${blockedAtStage} failed`,
      durationMs: 0,
    });
    if (targetEnvironment === 'production') {
      stages.push(
        {
          stage: 'manual_acceptance',
          status: 'blocked',
          summary: `Blocked by earlier failure at ${blockedAtStage}`,
          durationMs: 0,
        },
        {
          stage: 'deploy_production',
          status: 'blocked',
          summary: `Deployment blocked: ${blockedAtStage} failed`,
          durationMs: 0,
        },
      );
    }

    return {
      passed: false,
      blocked: true,
      blockedAtStage,
      deployedToStaging: false,
      deployedToProduction: false,
      stages,
    };
  }

  // Quality gates passed -> Deploy to staging
  let deployedToStaging = false;
  const stagingStart = Date.now();
  try {
    const stagingOutcome = await executors.deploy_staging();
    const durationMs = stagingOutcome.durationMs ?? Date.now() - stagingStart;
    if (!stagingOutcome.passed) {
      blockedAtStage = 'deploy_staging';
      stages.push({
        stage: 'deploy_staging',
        status: 'failed',
        summary: stagingOutcome.summary,
        durationMs,
      });
      if (targetEnvironment === 'production') {
        stages.push(
          {
            stage: 'manual_acceptance',
            status: 'blocked',
            summary: 'Blocked because deploy_staging failed',
            durationMs: 0,
          },
          {
            stage: 'deploy_production',
            status: 'blocked',
            summary: 'Blocked because deploy_staging failed',
            durationMs: 0,
          },
        );
      }
      return {
        passed: false,
        blocked: true,
        blockedAtStage,
        deployedToStaging: false,
        deployedToProduction: false,
        stages,
      };
    }

    deployedToStaging = true;
    stages.push({
      stage: 'deploy_staging',
      status: 'passed',
      summary: stagingOutcome.summary,
      durationMs,
    });
  } catch (err) {
    blockedAtStage = 'deploy_staging';
    stages.push({
      stage: 'deploy_staging',
      status: 'failed',
      summary: err instanceof Error ? err.message : String(err),
      durationMs: Date.now() - stagingStart,
    });
    return {
      passed: false,
      blocked: true,
      blockedAtStage,
      deployedToStaging: false,
      deployedToProduction: false,
      stages,
    };
  }

  if (targetEnvironment !== 'production') {
    return {
      passed: true,
      blocked: false,
      blockedAtStage: null,
      deployedToStaging,
      deployedToProduction: false,
      stages,
    };
  }

  // Manual acceptance check -> Deploy to production
  if (!executors.manual_acceptance || !executors.deploy_production) {
    stages.push({
      stage: 'manual_acceptance',
      status: 'blocked',
      summary: 'Manual acceptance sign-off required before production deployment',
      durationMs: 0,
    });
    stages.push({
      stage: 'deploy_production',
      status: 'blocked',
      summary: 'Blocked awaiting manual acceptance check',
      durationMs: 0,
    });
    return {
      passed: false,
      blocked: true,
      blockedAtStage: 'manual_acceptance',
      deployedToStaging,
      deployedToProduction: false,
      stages,
    };
  }

  const acceptOutcome = await executors.manual_acceptance();
  stages.push({
    stage: 'manual_acceptance',
    status: acceptOutcome.passed ? 'passed' : 'failed',
    summary: acceptOutcome.summary,
    durationMs: acceptOutcome.durationMs ?? 0,
  });

  if (!acceptOutcome.passed) {
    stages.push({
      stage: 'deploy_production',
      status: 'blocked',
      summary: 'Blocked: manual acceptance check rejected release',
      durationMs: 0,
    });
    return {
      passed: false,
      blocked: true,
      blockedAtStage: 'manual_acceptance',
      deployedToStaging,
      deployedToProduction: false,
      stages,
    };
  }

  const prodStart = Date.now();
  const prodOutcome = await executors.deploy_production();
  stages.push({
    stage: 'deploy_production',
    status: prodOutcome.passed ? 'passed' : 'failed',
    summary: prodOutcome.summary,
    durationMs: prodOutcome.durationMs ?? Date.now() - prodStart,
  });

  return {
    passed: prodOutcome.passed,
    blocked: !prodOutcome.passed,
    blockedAtStage: prodOutcome.passed ? null : 'deploy_production',
    deployedToStaging,
    deployedToProduction: prodOutcome.passed,
    stages,
  };
}

export async function runShellCommandStep(
  command: string,
  args: string[],
  cwd: string = process.cwd(),
): Promise<PipelineStepOutcome> {
  const start = Date.now();
  try {
    await execFileAsync(command, args, {
      cwd,
      env: { ...process.env, CI: 'true' },
      maxBuffer: 10 * 1024 * 1024,
    });
    return {
      passed: true,
      summary: `${command} ${args.join(' ')} succeeded`,
      durationMs: Date.now() - start,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      passed: false,
      summary: `${command} ${args.join(' ')} failed: ${message}`,
      durationMs: Date.now() - start,
    };
  }
}
