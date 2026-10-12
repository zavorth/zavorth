import {
  PolyglotSandboxAdapter,
  RunnerRegistry,
  NodeVmRunner,
  PythonSandboxRunner,
  SandboxExecutionContext,
  SandboxExecutionPolicy,
} from '../../../../src/domain/execution/infrastructure/PolyglotSandboxAdapter.js';

describe('Unit Test: Polyglot Sandbox Dynamic Runners & Egress Controls', () => {
  const context: SandboxExecutionContext = {
    workspaceId: 'sandbox-unit-workspace',
    injectedGlobals: { factor: 5 },
  };

  it('registers NodeVmRunner and executes sandboxed JavaScript computation', async () => {
    const registry = new RunnerRegistry();
    registry.registerRunner(new NodeVmRunner('javascript'));

    const adapter = new PolyglotSandboxAdapter(registry);
    const policy: SandboxExecutionPolicy = {
      timeoutMs: 3000,
      egressPolicy: 'deny-all',
    };

    const result = await adapter.execute('javascript', 'return factor * 10;', context, policy);

    expect(result.success).toBe(true);
    expect(result.output).toBe(50);
  });

  it('enforces network deny-all egress policy in NodeVmRunner', async () => {
    const runner = new NodeVmRunner('javascript');
    const policy: SandboxExecutionPolicy = {
      timeoutMs: 3000,
      egressPolicy: 'deny-all',
    };

    const result = await runner.execute(
      'return await fetch("https://example.com");',
      context,
      policy,
    );

    expect(result.success).toBe(false);
    expect(result.error).toContain('deny-all');
  });

  it('enforces allowlist egress policy in NodeVmRunner', async () => {
    const runner = new NodeVmRunner('javascript');
    const policy: SandboxExecutionPolicy = {
      timeoutMs: 3000,
      egressPolicy: 'allowlist',
      allowedHosts: ['internal.service.local'],
    };

    // Disallowed host should fail
    const blockedResult = await runner.execute(
      'return await fetch("https://external.service.com/api");',
      context,
      policy,
    );

    expect(blockedResult.success).toBe(false);
    expect(blockedResult.error).toContain('is not in the allowedHosts list');
  });

  it('gracefully degrades when python binary is not found', async () => {
    const pythonRunner = new PythonSandboxRunner('missing_python_binary_for_test');
    const policy: SandboxExecutionPolicy = {
      timeoutMs: 2000,
      egressPolicy: 'deny-all',
    };

    const result = await pythonRunner.execute('print("hello")', context, policy);

    expect(result.success).toBe(false);
    expect(result.error).toContain('was not found in PATH');
  });
});
