import type {
  ISandboxRuntime,
  SandboxRequest,
  SandboxResult,
  SandboxSecurityLevel,
} from '../../src/services/sandbox/ISandboxRuntime';
import { SandboxExecutionService } from '../../src/services/SandboxExecutionService';
import { SandboxPolicyService } from '../../src/services/sandbox/SandboxPolicyService';
import { SecurityOrchestratorEngine } from '../../src/services/sandbox/SecurityOrchestratorEngine';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;



describe('sandbox fail-closed execution', () => {
  it('fails closed when the preferred microvm runtime is unavailable', async () => {
    const microvm = fakeRuntime('microvm', false);
    const container = fakeRuntime('container', true);
    const wasm = fakeRuntime('wasm', true);
    const localJail = fakeRuntime('local-jail', true);
    const engine = buildEngine({ microvm, container, wasm, localJail });

    // Fail closed: microvm unavailable -> no weaker isolation may run.
    await expect(engine.executeSecurely(request(), 'microvm')).rejects.toMatchObject({
      name: 'SandboxUnavailableException',
      code: 'SANDBOX_UNAVAILABLE',
      requestedLevel: 'microvm',
    });

    expect(microvm.execute).not.toHaveBeenCalled();
    expect(container.execute).not.toHaveBeenCalled();
    expect(wasm.execute).not.toHaveBeenCalled();
    expect(localJail.execute).not.toHaveBeenCalled();
  });

  it('fails closed when the required container runtime fails during execution', async () => {
    const executionFailure = new Error('container runtime failed after start');
    const container = fakeRuntime('container', true, executionFailure);
    const microvm = fakeRuntime('microvm', true);
    const wasm = fakeRuntime('wasm', true);
    const localJail = fakeRuntime('local-jail', true);
    const engine = buildEngine({ microvm, container, wasm, localJail });

    // Fail closed: container execution failure -> wasm/local-jail must never run.
    await expect(engine.executeSecurely(request(), 'container')).rejects.toMatchObject({
      name: 'SandboxUnavailableException',
      code: 'SANDBOX_UNAVAILABLE',
      requestedLevel: 'container',
      attemptedLevels: ['container'],
    });

    expect(container.execute).toHaveBeenCalledTimes(1);
    expect(wasm.execute).not.toHaveBeenCalled();
    expect(localJail.execute).not.toHaveBeenCalled();
  });

  it('downgrades microvm to container only with explicit isolation-fallback authorization', async () => {
    const previousFallback = process.env.ZAVORTH_ALLOW_SANDBOX_ISOLATION_FALLBACK;
    try {
      const microvm = fakeRuntime('microvm', false);
      const container = fakeRuntime('container', true);
      const wasm = fakeRuntime('wasm', true);
      const localJail = fakeRuntime('local-jail', true);

      // Without authorization: no downgrade at all.
      delete process.env.ZAVORTH_ALLOW_SANDBOX_ISOLATION_FALLBACK;
      const engine = buildEngine({ microvm, container, wasm, localJail });
      await expect(engine.executeSecurely(request(), 'microvm')).rejects.toMatchObject({
        code: 'SANDBOX_UNAVAILABLE',
      });
      expect(container.execute).not.toHaveBeenCalled();

      // With explicit authorization: microvm -> container is the only allowed fallback.
      process.env.ZAVORTH_ALLOW_SANDBOX_ISOLATION_FALLBACK = 'true';
      const microvm2 = fakeRuntime('microvm', false);
      const container2 = fakeRuntime('container', true);
      const wasm2 = fakeRuntime('wasm', true);
      const localJail2 = fakeRuntime('local-jail', true);
      const engine2 = buildEngine({ microvm: microvm2, container: container2, wasm: wasm2, localJail: localJail2 });

      const result = await engine2.executeSecurely(request(), 'microvm');
      expect(result.securityLevel).toBe('container');

      expect(microvm2.execute).not.toHaveBeenCalled();
      expect(container2.execute).toHaveBeenCalledTimes(1);
      expect(wasm2.execute).not.toHaveBeenCalled();
      expect(localJail2.execute).not.toHaveBeenCalled();
    } finally {
      if (previousFallback === undefined) {
        delete process.env.ZAVORTH_ALLOW_SANDBOX_ISOLATION_FALLBACK;
      } else {
        process.env.ZAVORTH_ALLOW_SANDBOX_ISOLATION_FALLBACK = previousFallback;
      }
    }
  });

  it('propagates governed local-jail authorization through SandboxExecutionService', async () => {
    const service = new SandboxExecutionService();
    const localJail = fakeRuntime('local-jail', true);
    (asPartial(service)).localJailRuntime = localJail;

    const result = await service.executeCode({
      code: 'console.log("ok")',
      language: 'javascript',
      preferredLevel: 'local-jail',
      allowTrustedLocalJail: true,
    });

    expect(result.securityLevel).toBe('local-jail');
    expect(localJail.execute).toHaveBeenCalledTimes(1);
  });

  it.each([
    'telegram',
    'discord',
    'slack',
    'email',
    'whatsapp',
    'signal',
    'home-assistant',
    'api',
    'custom-channel-installed-later',
  ])('transport surface imposes no isolation on its own: %s', (sourceChannel) => {
    // Isolation is a harness/execution capability. A channel only carries
    // messages; it must never force the host into a sandbox.
    const policy = new SandboxPolicyService();
    expect(policy.requiresMicrovmForExecution(executionRequest({
      metadata: { sourceChannel, sourceTrust: 'trusted-user' },
      instructions: ['git status'],
    }))).toBe(false);
  });

  it('a chat channel running arbitrary code still resolves to an isolation tier', () => {
    const policy = new SandboxPolicyService();
    const request = executionRequest({
      metadata: { sourceChannel: 'whatsapp', sourceTrust: 'trusted-user' },
      instructions: ['python3 -c "print(1)"'],
    });
    expect(policy.requiresMicrovmForExecution(request)).toBe(false);
    expect(policy.requiresContainerForExecution(request)).toBe(true);
  });

  it('fails closed to container when isolation cannot be determined', () => {
    const policy = new SandboxPolicyService();
    const request = executionRequest({
      metadata: {},
      instructions: ['python3 deploy.py'],
    });
    expect(policy.requiresMicrovmForExecution(request)).toBe(false);
    expect(policy.requiresContainerForExecution(request)).toBe(true);
  });

  it('grants no isolation only for strictly safe local read-only commands', () => {
    const policy = new SandboxPolicyService();
    const request = executionRequest({
      metadata: {},
      instructions: ['git status'],
    });
    expect(policy.requiresMicrovmForExecution(request)).toBe(false);
    expect(policy.requiresContainerForExecution(request)).toBe(false);
  });

  it('honours a producer-declared microvm requirement regardless of transport', () => {
    const policy = new SandboxPolicyService();
    expect(policy.requiresMicrovmForExecution(executionRequest({
      metadata: { isolation: { requirement: 'microvm', basis: 'ingress:api' } },
      instructions: ['git status'],
    }))).toBe(true);
  });

  it('a declared none requirement cannot downgrade untrusted content', () => {
    const policy = new SandboxPolicyService();
    expect(policy.requiresMicrovmForExecution(executionRequest({
      metadata: { isolation: { requirement: 'none' }, untrustedContent: true },
    }))).toBe(true);
  });

  it('a declared none requirement cannot downgrade high-risk content', () => {
    const policy = new SandboxPolicyService();
    expect(policy.requiresMicrovmForExecution(executionRequest({
      metadata: { isolation: { requirement: 'none' } },
      instructions: ['sudo rm -rf /'],
    }))).toBe(true);
  });

  it('a declared none requirement cannot downgrade dynamic code to no isolation', () => {
    const policy = new SandboxPolicyService();
    expect(policy.requiresContainerForExecution(executionRequest({
      metadata: { isolation: { requirement: 'none' } },
      instructions: ['python3 deploy.py'],
    }))).toBe(true);
  });

  it('requires microvm for untrusted content regardless of channel', () => {
    const policy = new SandboxPolicyService();
    expect(policy.requiresMicrovmForExecution(executionRequest({
      metadata: { untrustedContent: true },
    }))).toBe(true);
  });

  it('requires microvm for god-mode autonomous execution', () => {
    const policy = new SandboxPolicyService();
    expect(policy.requiresMicrovmForExecution(executionRequest({
      metadata: { godModeAutonomous: true },
    }))).toBe(true);
  });

  it('requires microvm for high-risk code patterns in instructions', () => {
    const policy = new SandboxPolicyService();
    expect(policy.requiresMicrovmForExecution(executionRequest({
      instructions: ['sudo rm -rf /'],
    }))).toBe(true);
  });

  it('does not require microvm for safe local instructions', () => {
    const policy = new SandboxPolicyService();
    expect(policy.requiresMicrovmForExecution(executionRequest({
      instructions: ['git status'],
    }))).toBe(false);
  });
});

function request(): SandboxRequest {
  return {
    language: 'javascript',
    code: 'console.log("ok")',
  };
}

function executionRequest(overrides: Record<string, unknown> = {}) {
  return asPartial({
    execution_id: 'exec-source-trust',
    task_id: 'task-source-trust',
    executor: 'local_executor',
    workspace: __dirname,
    objective: 'Inspect repository status',
    instructions: ['git status'],
    allowed_paths: [],
    blocked_paths: [],
    allowed_commands: [],
    blocked_commands: [],
    timeout_seconds: 30,
    dry_run: false,
    requires_backup: false,
    metadata: {},
    ...overrides,
  });
}

function fakeRuntime(
  securityLevel: SandboxSecurityLevel,
  available: boolean,
  failure?: Error,
): ISandboxRuntime & { execute: jest.Mock } {
  const execute = failure
    ? jest.fn().mockRejectedValue(failure)
    : jest.fn().mockResolvedValue({
        stdout: 'ok\n',
        stderr: '',
        exitCode: 0,
        executionTimeMs: 1,
        securityLevel,
        runtime: `Fake${securityLevel}`,
      } satisfies SandboxResult);
  return {
    securityLevel,
    isAvailable: jest.fn().mockReturnValue(available),
    execute,
  };
}

function buildEngine(runtimes: {
  microvm: ISandboxRuntime;
  container: ISandboxRuntime;
  wasm: ISandboxRuntime;
  localJail: ISandboxRuntime;
}): SecurityOrchestratorEngine {
  return new SecurityOrchestratorEngine({
    getFirecrackerRuntime: () => asPartial(runtimes.microvm),
    getDockerRuntime: () => asPartial(runtimes.container),
    getWasmRuntime: () => asPartial(runtimes.wasm),
    getLocalJailRuntime: () => asPartial(runtimes.localJail),
  });
}
