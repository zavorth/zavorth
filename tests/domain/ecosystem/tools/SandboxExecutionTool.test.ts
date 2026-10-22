
import { config } from '../../../../src/config/index';
import {
  SandboxExecutionTool,
  type ContainerRuntimePort,
  type MicrovmRuntimePort,
  type SandboxExecutionFailure,
} from '../../../../src/domain/ecosystem/tools/SandboxExecutionTool';
import type { SandboxResult } from '../../../../src/domain/governance/infrastructure/sandbox/ISandboxRuntime';
import { logger } from '../../../../src/logger';

/**
 * The OS-coupled drivers (Docker daemon, WSL/Firecracker, local jail) are
 * module-mocked so the suite stays deterministic and fail-closed on any host:
 * no daemon probing, no WSL bridges, no real process spawning. Behavior is
 * pinned through injected runtime ports instead.
 */
jest.mock('../../../../src/domain/governance/infrastructure/sandbox/DockerSandboxRuntime.js', () => ({
  DockerSandboxRuntime: class DockerSandboxRuntimeStub {
    public getStatus(): { canRun: boolean; daemonReachable: boolean; detail: string } {
      return { canRun: false, daemonReachable: false, detail: 'module-mocked Docker driver' };
    }
    public execute(): Promise<SandboxResult> {
      return Promise.reject(new Error('module-mocked Docker driver: inject a fake runtime in the test.'));
    }
  },
}));

jest.mock('../../../../src/domain/governance/infrastructure/sandbox/FirecrackerSandboxRuntime.js', () => ({
  FirecrackerSandboxRuntime: class FirecrackerSandboxRuntimeStub {
    public isAvailable(): boolean {
      return false;
    }
    public execute(): Promise<SandboxResult> {
      return Promise.reject(new Error('module-mocked Firecracker driver: inject a fake runtime in the test.'));
    }
  },
}));

jest.mock('../../../../src/domain/governance/infrastructure/sandbox/LocalJailSandboxRuntime.js', () => ({
  LocalJailSandboxRuntime: class LocalJailSandboxRuntimeStub {
    public execute(): Promise<SandboxResult> {
      return Promise.reject(new Error('module-mocked local-jail driver: inject a fake runtime in the test.'));
    }
  },
}));

const ADD_WASM_BASE64 = 'AGFzbQEAAAABBwFgAn9/AX8DAgEABwcBA2FkZAAACgkBBwAgACABags=';
const FALLBACK_ENV = 'ZAVORTH_ALLOW_SANDBOX_ISOLATION_FALLBACK';

const CONTAINER_SUCCESS: SandboxResult = {
  stdout: 'container stdout\n',
  stderr: '',
  exitCode: 0,
  executionTimeMs: 12,
  securityLevel: 'container',
  runtime: 'FakeDocker+gVisor',
};

const MICROVM_SUCCESS: SandboxResult = {
  stdout: 'microvm stdout\n',
  stderr: '',
  exitCode: 0,
  executionTimeMs: 40,
  securityLevel: 'microvm',
  runtime: 'FakeFirecracker',
};

function readyContainerStatus(): { canRun: boolean; daemonReachable: boolean; detail: string } {
  return { canRun: true, daemonReachable: true, detail: 'ready' };
}

function findIsolationDowngradeAudit(callLog: unknown[][]): unknown[] | undefined {
  return callLog.find(([message]) => String(message).includes('isolation downgrade'));
}

describe('SandboxExecutionTool', () => {
  const originalEnabled = config.wasmSandboxEnabled;
  const originalFallbackEnv = process.env[FALLBACK_ENV];

  beforeEach(() => {
    delete process.env[FALLBACK_ENV];
  });

  afterEach(() => {
    (config as Record<string, unknown>).wasmSandboxEnabled = originalEnabled;
    if (originalFallbackEnv === undefined) {
      delete process.env[FALLBACK_ENV];
    } else {
      process.env[FALLBACK_ENV] = originalFallbackEnv;
    }
    jest.restoreAllMocks();
  });

  it('executes a wasm module through the wasm path', async () => {
    (config as Record<string, unknown>).wasmSandboxEnabled = true;
    const tool = new SandboxExecutionTool();

    const output = await tool.execute({
      language: 'wasm',
      code: ADD_WASM_BASE64,
      export_name: 'add',
      args_json: '[7,8]',
      security_level: 'wasm',
      timeout_ms: '5000',
    });

    expect(output).toContain('Sandbox wasm');
    expect(output).toContain('Selected export:');
    expect(output).toContain('Return value: 15');
  });

  it('P8/S8: the chosen mold is a FLOOR — the policy may escalate, never downgrade (shell stays container)', async () => {
    const localJailExecute = jest.fn();
    const tool = new SandboxExecutionTool({ localJail: { execute: localJailExecute } });

    const output = await tool.execute({
      language: 'shell',
      code: 'echo chosen',
      // The LLM chose the cheap tier — but shell always runs container+ at
      // minimum: the gated choice is a floor, the safety ladder escalates.
      mold: 'sandbox.local-jail',
    });

    expect(localJailExecute).not.toHaveBeenCalled();
    // The escalation lands on the (module-mocked) unavailable container and
    // the failure carries the governed provisioning fix (S7), not a dead end.
    expect(output).toContain('Sandbox blocked: policy required a Docker container');
    expect(output).toContain('approve provisioning via system_config');
  });

  it('P8/S8: grant-required molds fail the tool path closed at the GrantKernel gate (the LLM reads the precise reason)', async () => {
    const localJailExecute = jest.fn();
    const tool = new SandboxExecutionTool({ localJail: { execute: localJailExecute } });

    const output = await tool.execute({
      language: 'shell',
      code: 'echo never-runs',
      mold: 'sandbox.docker',
    });

    const blocked = JSON.parse(output) as { ok: boolean; blocked: boolean; blockedBy: string };
    expect(blocked).toMatchObject({ ok: false, blocked: true });
    expect(blocked.blockedBy).toMatch(/requires an active governed grant/);
    expect(localJailExecute).not.toHaveBeenCalled();
  });

  it('P8/S8: a mold rejected by the gates surfaces the precise blocking reason', async () => {
    const localJailExecute = jest.fn();
    const tool = new SandboxExecutionTool({ localJail: { execute: localJailExecute } });

    const output = await tool.execute({
      language: 'wasm',
      code: ADD_WASM_BASE64,
      // Honest capabilities: local-jail does not run wasm.
      mold: 'sandbox.local-jail',
    });

    const blocked = JSON.parse(output) as { ok: boolean; blockedBy: string };
    expect(blocked.ok).toBe(false);
    expect(blocked.blockedBy).toMatch(/does not run wasm/);
    expect(localJailExecute).not.toHaveBeenCalled();
  });

  it('rejects invalid wasm args_json before execution', async () => {
    (config as Record<string, unknown>).wasmSandboxEnabled = true;
    const tool = new SandboxExecutionTool();

    const output = await tool.execute({
      language: 'wasm',
      code: ADD_WASM_BASE64,
      export_name: 'add',
      args_json: '{"a":1}',
    });

    expect(output).toContain('Sandbox failure (wasm)');
    expect(output).toContain('args_json');
  });

  it('returns an explicit failure payload instead of an empty string when execution throws', async () => {
    const executionError = Object.assign(
      new Error('docker daemon exploded during run'),
      { status: 137, stderr: 'docker: no space left on device' },
    );
    const container: ContainerRuntimePort = {
      getStatus: () => readyContainerStatus(),
      execute: jest.fn().mockRejectedValue(executionError),
    };
    const tool = new SandboxExecutionTool({ container });

    const output = await tool.execute({ language: 'shell', code: 'echo hi', security_level: 'container' });

    expect(output).not.toBe('');
    const failure = JSON.parse(output) as SandboxExecutionFailure;
    expect(failure.success).toBe(false);
    expect(failure.exitCode).toBe(137);
    expect(failure.error).toBe('docker daemon exploded during run');
    expect(failure.stderr).toBe('docker: no space left on device');
    expect(failure.securityLevel).toBe('container');
  });

  it('defaults the failure exit code to 1 when the thrown error carries no status', async () => {
    const container: ContainerRuntimePort = {
      getStatus: () => readyContainerStatus(),
      execute: jest.fn().mockRejectedValue(new Error('plain runtime failure')),
    };
    const tool = new SandboxExecutionTool({ container });

    const output = await tool.execute({ language: 'shell', code: 'echo hi', security_level: 'container' });

    const failure = JSON.parse(output) as SandboxExecutionFailure;
    expect(failure.success).toBe(false);
    expect(failure.exitCode).toBe(1);
    expect(failure.error).toBe('plain runtime failure');
    expect(failure.stderr).toBe('');
  });

  it('normalizes non-Error rejections into the failure payload message', async () => {
    const container: ContainerRuntimePort = {
      getStatus: () => readyContainerStatus(),
      execute: jest.fn().mockRejectedValue('raw string rejection'),
    };
    const tool = new SandboxExecutionTool({ container });

    const output = await tool.execute({ language: 'shell', code: 'echo hi', security_level: 'container' });

    const failure = JSON.parse(output) as SandboxExecutionFailure;
    expect(failure.success).toBe(false);
    expect(failure.exitCode).toBe(1);
    expect(failure.error).toBe('raw string rejection');
  });

  it('blocks the container downgrade for strict microvm isolation when the policy has no allowFallback', async () => {
    const containerExecute = jest.fn().mockResolvedValue(CONTAINER_SUCCESS);
    const container: ContainerRuntimePort = {
      getStatus: () => readyContainerStatus(),
      execute: containerExecute,
    };
    const microvm: MicrovmRuntimePort = {
      isAvailable: () => false,
      execute: jest.fn().mockResolvedValue(MICROVM_SUCCESS),
    };
    const tool = new SandboxExecutionTool({ container, microvm });
    const warnSpy = jest.spyOn(logger, 'warn').mockImplementation(() => {});

    const output = await tool.execute({ language: 'shell', code: 'sudo whoami' });

    const failure = JSON.parse(output) as SandboxExecutionFailure;
    expect(failure.success).toBe(false);
    expect(failure.error).toContain('Execution blocked');
    expect(failure.securityLevel).toBe('microvm');
    expect(containerExecute).not.toHaveBeenCalled();
    expect(findIsolationDowngradeAudit(warnSpy.mock.calls)).toBeUndefined();
  });

  it('downgrades to the container and audit-warns before proceeding when allowFallback is authorized', async () => {
    process.env[FALLBACK_ENV] = 'true';
    const events: string[] = [];
    const containerExecute = jest.fn().mockImplementation(async () => {
      events.push('container-execute');
      return CONTAINER_SUCCESS;
    });
    const container: ContainerRuntimePort = {
      getStatus: () => readyContainerStatus(),
      execute: containerExecute,
    };
    const microvm: MicrovmRuntimePort = {
      isAvailable: () => false,
      execute: jest.fn().mockResolvedValue(MICROVM_SUCCESS),
    };
    const tool = new SandboxExecutionTool({ container, microvm });
    const warnSpy = jest.spyOn(logger, 'warn').mockImplementation((message: string) => {
      events.push(`warn:${String(message)}`);
    });

    const output = await tool.execute({ language: 'shell', code: 'sudo whoami' });

    expect(output).toContain('Sandbox container');
    expect(containerExecute).toHaveBeenCalledTimes(1);

    const auditCall = findIsolationDowngradeAudit(warnSpy.mock.calls);
    expect(auditCall).toBeDefined();
    const fields = auditCall?.[1] as {
      policy: string;
      requiredDriver: string;
      usedDriver: string;
      reason: string;
    };
    expect(fields.policy).toContain('sudo');
    expect(fields.requiredDriver).toBe('microvm');
    expect(fields.usedDriver).toBe('container');
    expect(fields.reason).toContain('Firecracker');
    // The audit warn must be written BEFORE proceeding with the downgraded run.
    expect(events).toEqual([
      expect.stringContaining('isolation downgrade'),
      'container-execute',
    ]);
  });

  it('runs the microvm driver and emits no downgrade audit when strict isolation is satisfied', async () => {
    process.env[FALLBACK_ENV] = 'true';
    const containerExecute = jest.fn().mockResolvedValue(CONTAINER_SUCCESS);
    const container: ContainerRuntimePort = {
      getStatus: () => readyContainerStatus(),
      execute: containerExecute,
    };
    const microvmExecute = jest.fn().mockResolvedValue(MICROVM_SUCCESS);
    const microvm: MicrovmRuntimePort = {
      isAvailable: () => true,
      execute: microvmExecute,
    };
    const tool = new SandboxExecutionTool({ container, microvm });
    const warnSpy = jest.spyOn(logger, 'warn').mockImplementation(() => {});

    const output = await tool.execute({ language: 'shell', code: 'sudo whoami' });

    expect(output).toContain('Sandbox microvm');
    expect(microvmExecute).toHaveBeenCalledTimes(1);
    expect(containerExecute).not.toHaveBeenCalled();
    expect(findIsolationDowngradeAudit(warnSpy.mock.calls)).toBeUndefined();
  });
});
