import { config } from '../../../../../src/config/index';
import type { ZavorthCapabilityRunEnvelope } from '../../../../../src/contracts/ZavorthMutationPlaneContract';
import { SandboxExecutionService } from '../../../../../src/domain/ecosystem/infrastructure/sandbox/SandboxExecutionService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('SandboxExecutionService', () => {
  const originalEnabled = config.dockerSandboxEnabled;
  const originalImage = config.dockerSandboxImage;
  const originalJavascriptImage = config.dockerSandboxJavascriptImage;
  const originalPythonImage = config.dockerSandboxPythonImage;
  const originalShellImage = config.dockerSandboxShellImage;

  afterEach(() => {
    (asPartial(config)).dockerSandboxEnabled = originalEnabled;
    (asPartial(config)).dockerSandboxImage = originalImage;
    (asPartial(config)).dockerSandboxJavascriptImage = originalJavascriptImage;
    (asPartial(config)).dockerSandboxPythonImage = originalPythonImage;
    (asPartial(config)).dockerSandboxShellImage = originalShellImage;
  });

  it('resolves sandbox tier correctly based on policy', () => {
    (asPartial(config)).dockerSandboxEnabled = true;
    const service = new SandboxExecutionService();

    // Container required for tests
    expect(
      service.resolveSandboxTier(asPartial({
        executor: 'local',
        instructions: ['npm test'],
        metadata: {},
      }))?.tier,
    ).toBe('container');

    // Microvm required for untrusted metadata
    expect(
      service.resolveSandboxTier(asPartial({
        executor: 'local',
        instructions: ['node build.js'],
        metadata: { untrustedContent: true },
      }))?.tier,
    ).toBe('microvm');

    // Microvm required for high risk code
    expect(
      service.resolveSandboxTier(asPartial({
        executor: 'local',
        instructions: ['eval(foo)'],
        metadata: {},
      }))?.tier,
    ).toBe('microvm');

    // Microvm required for discord channel
    expect(
      service.resolveSandboxTier(asPartial({
        executor: 'local',
        instructions: ['echo hello'],
        metadata: { sourceChannel: 'discord' },
      }))?.tier,
    ).toBe('microvm');
  });

  it('builds an ephemeral docker command', () => {
    (asPartial(config)).dockerSandboxEnabled = true;
    (asPartial(config)).dockerSandboxImage = 'node:22-bullseye';
    (asPartial(config)).dockerSandboxJavascriptImage = 'node:22-bullseye';
    (asPartial(config)).dockerSandboxPythonImage = 'python:3.12-slim';
    const service = new SandboxExecutionService();
    const command = service.buildSandboxCommand('npm test', 'C:/repo');
    const pythonCommand = service.buildSandboxCommand('pytest', 'C:/repo');

    expect(command).toContain('docker');
    expect(command).toContain('node:22-bullseye');
    expect(command).toContain('npm test');
    expect(pythonCommand).toContain('python:3.12-slim');
    expect(pythonCommand).toContain('pytest');
  });

  it('wraps microvm command execution as a shell script', async () => {
    const service = new SandboxExecutionService();
    const execute = jest.fn().mockResolvedValue({
      stdout: 'ok',
      stderr: '',
      exitCode: 0,
      executionTimeMs: 1,
      securityLevel: 'microvm',
      runtime: 'FirecrackerSandboxRuntime',
    });

    (asPartial(service)).firecrackerRuntime = { execute };

    await service.executeCommandInMicrovm('node build.js', 1234);

    expect(execute).toHaveBeenCalledWith({
      language: 'javascript',
      code: expect.stringContaining(`const command = ${JSON.stringify('node build.js')};`),
      timeoutMs: 1234,
    });
  });

  it('delegates wasm module execution to the wasm runtime', async () => {
    const service = new SandboxExecutionService();
    const execute = jest.fn().mockResolvedValue({
      stdout: '5\n',
      stderr: '',
      exitCode: 0,
      executionTimeMs: 1,
      securityLevel: 'wasm',
      runtime: 'WasmSandboxRuntime',
      selectedExport: 'add',
      returnValue: '5',
    });

    (asPartial(service)).wasmRuntime = { execute };

    const result = await service.executeModuleInWasm('AAA=', 'add', [2, 3], 4321);

    expect(execute).toHaveBeenCalledWith({
      moduleBase64: 'AAA=',
      exportName: 'add',
      args: [2, 3],
      timeoutMs: 4321,
    });
    expect(result.returnValue).toBe('5');
  });

  it('executes ready envelopes through the selected sandbox profile and budget', async () => {
    const service = new SandboxExecutionService();
    const execute = jest.fn().mockResolvedValue({
      stdout: 'ok\n',
      stderr: '',
      exitCode: 0,
      executionTimeMs: 3,
      securityLevel: 'local-jail',
      runtime: 'LocalJailSandboxRuntime',
    });
    (asPartial(service)).localJailRuntime = { execute };

    const envelope = buildEnvelope({
      mode: 'dry-run',
      status: 'ready',
      sandboxProfile: 'process',
      riskLevel: 'low',
      budget: {
        ...buildEnvelope().budget,
        maxDurationMs: 1234,
      },
    });

    const report = await service.executeEnvelope(envelope, {
      code: 'console.log("ok")',
      language: 'javascript',
    });

    expect(execute).toHaveBeenCalledWith(expect.objectContaining({
      code: 'console.log("ok")',
      language: 'javascript',
      timeoutMs: 1234,
      env: expect.objectContaining({
        ZAVORTH_SANDBOX_ENVELOPE_ID: envelope.id,
        ZAVORTH_SANDBOX_TEMP_ONLY: 'true',
      }),
    }));
    expect(report).toEqual(expect.objectContaining({
      envelopeId: envelope.id,
      auditId: envelope.auditId,
      sandboxProfile: 'process',
      cleanup: expect.objectContaining({ completed: true }),
    }));
  });

  it('refuses unsafe envelopes before any runtime is started', async () => {
    const service = new SandboxExecutionService();
    const execute = jest.fn();
    (asPartial(service)).localJailRuntime = { execute };

    await expect(service.executeEnvelope(buildEnvelope({
      status: 'waiting_approval',
      mode: 'preview',
    }), {
      code: 'console.log("blocked")',
      language: 'javascript',
    })).rejects.toThrow('is not ready for execution');

    await expect(service.executeEnvelope(buildEnvelope({
      mode: 'apply',
      status: 'ready',
      sandboxProfile: 'process',
      riskLevel: 'high',
    }), {
      code: 'require("fs").writeFileSync("escape", "x")',
      language: 'javascript',
    })).rejects.toThrow('cannot use process/local-jail profile');

    expect(execute).not.toHaveBeenCalled();
  });
});

function buildEnvelope(overrides: Partial<ZavorthCapabilityRunEnvelope> = {}): ZavorthCapabilityRunEnvelope {
  return {
    id: 'sandbox-run:test',
    capabilityId: 'sandbox-execution',
    requestedBy: 'tester',
    sourceSurface: 'jest',
    mode: 'preview',
    trustDecisionId: null,
    budget: {
      cpuCores: 1,
      memoryMb: 512,
      diskMb: 512,
      maxDurationMs: 30000,
      maxNetworkCalls: 0,
      maxFilesystemWrites: 0,
      maxProcesses: 8,
      maxInvocations: 1,
    },
    sandboxProfile: 'process',
    networkPolicy: 'none',
    filesystemPolicy: {
      tempWorkspaceOnly: true,
      hostMountsReadOnly: true,
      deniedHostWrite: true,
      allowlistedMounts: [],
      artifactCollection: 'explicit',
    },
    inputRefs: ['inline:test'],
    outputRefs: [],
    cleanupPlan: {
      killOnTimeout: true,
      removeWorkspace: true,
      removeContainerOrVm: true,
      ttlMs: 86400000,
      notes: [],
    },
    auditId: 'audit:sandbox:test',
    riskLevel: 'low',
    status: 'ready',
    reasons: [],
    ...overrides,
  };
}
