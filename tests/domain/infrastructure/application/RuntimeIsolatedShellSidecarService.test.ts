import { RuntimeIsolatedShellSidecarService } from '../../../../src/domain/infrastructure/application/RuntimeIsolatedShellSidecarService.js';

describe('RuntimeIsolatedShellSidecarService', () => {
  const originalRequireMicrovm = process.env.ZAVORTH_REMOTE_SHELL_SIDECAR_REQUIRE_MICROVM;

  function createCrm(result: {
    stdout?: string;
    stderr?: string;
    exitCode?: number;
    durationMs?: number;
    engine?: string;
  } = {}) {
    const handle = { id: 'container-1', engine: result.engine || 'docker' } as never;
    return {
      handle,
      create: jest.fn(async () => handle),
      exec: jest.fn(async () => ({
        stdout: result.stdout ?? 'container ok\n',
        stderr: result.stderr ?? '',
        exitCode: result.exitCode ?? 0,
        durationMs: result.durationMs ?? 12,
      })),
      remove: jest.fn(async () => undefined),
    };
  }

  afterEach(() => {
    if (originalRequireMicrovm === undefined) {
      delete process.env.ZAVORTH_REMOTE_SHELL_SIDECAR_REQUIRE_MICROVM;
    } else {
      process.env.ZAVORTH_REMOTE_SHELL_SIDECAR_REQUIRE_MICROVM = originalRequireMicrovm;
    }
  });

  it('runs broad shell commands in the container sandbox without host fallback', async () => {
    const crm = createCrm();
    const receiptService = {
      createAuditId: jest.fn(() => 'audit-container'),
      record: jest.fn(),
    };
    const service = new RuntimeIsolatedShellSidecarService({
      crm: crm as never,
      receiptService,
    });

    const result = await service.execute({
      command: 'echo hello | wc -c',
      timeoutMs: 5000,
      requiredLevel: 'container',
    });

    expect(result.policyLevel).toBe('container');
    expect(result.stdout).toContain('container ok');
    expect(crm.create).toHaveBeenCalledWith(expect.objectContaining({
      image: 'zavorth/sandbox:latest',
      command: ['sh', '-lc', 'echo hello | wc -c'],
      workingDir: '/workspace',
      network: { type: 'none' },
      security: expect.objectContaining({
        capDropAll: true,
        noNewPrivileges: true,
        readOnlyRootfs: true,
      }),
      ttlMs: 5000,
    }));
    expect(crm.exec).toHaveBeenCalledWith(crm.handle, {
      command: 'sh',
      args: ['-lc', 'echo hello | wc -c'],
      timeoutMs: 5000,
    });
    expect(crm.remove).toHaveBeenCalledWith(crm.handle);
    expect(receiptService.record).toHaveBeenCalledWith(expect.objectContaining({
      sidecarId: 'runtime-shell-sidecar',
      kind: 'shell',
      action: 'echo#audit-container',
      status: 'succeeded',
      isolationLevel: 'container',
    }));
  });

  it('blocks container-required execution when Docker is unavailable', async () => {
    const service = new RuntimeIsolatedShellSidecarService({
      sandbox: {
        isDockerAvailable: () => false,
        isFirecrackerAvailable: () => false,
        executeCode: jest.fn(),
        executeCommandInMicrovm: jest.fn(),
      },
      receiptService: null,
    });

    await expect(service.execute({
      command: 'echo hello',
      timeoutMs: 5000,
      requiredLevel: 'container',
    })).rejects.toThrow('container is required');
  });

  it('requires Firecracker when policy resolves to microvm', async () => {
    const service = new RuntimeIsolatedShellSidecarService({
      receiptService: null,
    });

    await expect(service.execute({
      command: 'sudo whoami',
      timeoutMs: 5000,
      requiredLevel: 'auto',
    })).rejects.toThrow('MicroVM is required');
  });

  it('runs in Firecracker when microvm is explicitly required and available', async () => {
    const crm = createCrm({
      stdout: 'microvm ok\n',
      durationMs: 21,
      engine: 'firecracker',
    });
    const receiptService = {
      createAuditId: jest.fn(() => 'audit-microvm'),
      record: jest.fn(),
    };
    const service = new RuntimeIsolatedShellSidecarService({
      crm: crm as never,
      receiptService,
    });

    const result = await service.execute({
      command: 'echo isolated',
      timeoutMs: 5000,
      requiredLevel: 'microvm',
    });

    expect(result.policyLevel).toBe('microvm');
    expect(result.stdout).toContain('microvm ok');
    expect(crm.exec).toHaveBeenCalledWith(crm.handle, {
      command: 'sh',
      args: ['-lc', 'echo isolated'],
      timeoutMs: 5000,
    });
    expect(receiptService.record).toHaveBeenCalledWith(expect.objectContaining({
      action: 'echo#audit-microvm',
      isolationLevel: 'microvm',
      status: 'succeeded',
    }));
  });
});
