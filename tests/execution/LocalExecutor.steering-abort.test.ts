import fs from 'node:fs';
import path from 'node:path';
import { LocalExecutor } from '../../src/execution/LocalExecutor';
import { buildExecutionGatewayRequest } from '../../src/execution/execution-gateway/ExecutionGatewayRequestSupport';
import type { ExecutionRequest } from '../../src/contracts/ExecutionContract';
import { ModeGuard } from '../../src/domain/security/ModeGuard';
import { ModeManager, OperationalMode } from '../../src/domain/security/OperationalMode';
type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

const workspace = __dirname.replace(/\\/g, '/');

function buildModeGuard(): ModeGuard {
  return new ModeGuard(new ModeManager(OperationalMode.BUILD));
}

describe('LocalExecutor steering abort', () => {
  function buildRequest(command: string, overrides: Partial<ExecutionRequest> = {}): ExecutionRequest {
    return {
      execution_id: 'exec-abort-1',
      task_id: 'task-abort-1',
      executor: 'local_executor',
      workspace,
      objective: command,
      instructions: [command],
      allowed_paths: [workspace],
      blocked_paths: [],
      allowed_commands: [],
      blocked_commands: [],
      timeout_seconds: 60,
      dry_run: false,
      requires_backup: false,
      metadata: {},
      ...overrides,
    };
  }

  it('kills an in-flight host command and reports EXECUTION_ABORTED', async () => {
    const repoTmp = path.join(__dirname, '..', '..', 'tmp');
    fs.mkdirSync(repoTmp, { recursive: true });
    const watchDir = fs.mkdtempSync(path.join(repoTmp, 'zavorth-abort-watch-'));
    const watchedFile = path.join(watchDir, 'watched.js');
    try {
      fs.writeFileSync(watchedFile, 'console.log("watching");\n', 'utf8');
      const executor = new LocalExecutor({
        modeGuard: buildModeGuard(),
        sandboxExecution: asPartial({
          resolveSandboxTier: () => null,
          shouldSandbox: () => false,
          isDockerAvailable: () => false,
          isFirecrackerAvailable: () => false,
        }),
      });
      const controller = new AbortController();
      const startedAt = Date.now();
      const pending = executor.execute(buildRequest(`node --watch ${watchedFile}`, {
        workspace: watchDir.replace(/\\/g, '/'),
        timeout_seconds: 60,
        signal: controller.signal,
      }));
      await new Promise((resolve) => setTimeout(resolve, 1500));
      controller.abort();
      const result = await pending;

      expect(Date.now() - startedAt).toBeLessThan(30000);
      expect(result.success).toBe(false);
      expect(result.error_code).toBe('EXECUTION_ABORTED');
    } finally {
      fs.rmSync(watchDir, { recursive: true, force: true });
    }
  }, 60000);

  it('refuses to start when already aborted', async () => {
    const shellRunner = jest.fn();
    const executor = new LocalExecutor({
      modeGuard: buildModeGuard(),
      sandboxExecution: asPartial({
        resolveSandboxTier: () => null,
        shouldSandbox: () => false,
        isDockerAvailable: () => false,
        isFirecrackerAvailable: () => false,
      }),
      shellRunner,
    });
    const controller = new AbortController();
    controller.abort();

    const result = await executor.execute(buildRequest('node', { signal: controller.signal }));

    expect(result.success).toBe(false);
    expect(result.error_code).toBe('EXECUTION_ABORTED');
    expect(shellRunner).not.toHaveBeenCalled();
  });
});

describe('ExecutionGateway request signal', () => {
  it('carries an abort signal through to the executor request', () => {
    const controller = new AbortController();
    const request = buildExecutionGatewayRequest({
      correlation: asPartial({
        traceId: 'trace-1',
        runId: 'run-1',
        sessionId: 'session-1',
        approvalId: null,
        artifactId: null,
      }),
      decisionLifecycle: [],
      executorName: 'local',
      plan: asPartial({
        plan_id: 'plan-1',
        objective: 'run',
        steps: [{ command: 'node -v' }],
        workspace_recommendation: '',
        executor_recommendation: 'local',
        risk_level: 0,
      }),
      policyEngine: asPartial({
        getPolicy: () => ({ blocked_paths: [], blocked_commands: [] }),
        getMaxCommandTimeout: () => 30,
      }),
      requestedExecutorName: 'local',
      task: asPartial({ task_id: 'task-1', workspace, metadata: {} }),
      signal: controller.signal,
    });

    expect(request.signal).toBe(controller.signal);
  });
});
