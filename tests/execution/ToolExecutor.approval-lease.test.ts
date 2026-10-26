import { ToolExecutor } from '../../src/domain/execution/infrastructure/executors/ToolExecutor';
import { GrantVaultSqliteStore } from '../../src/domain/governance/infrastructure/approvals/GrantVaultSqliteStore';
import { SessionApprovalLeaseCoordinator } from '../../src/application/governance/SessionApprovalLeaseCoordinator';
import type { AgentToolSecurityDefinition } from '../../src/domain/security/AgentSecurityPolicyEngine';
import { resolveDefaultAgentToolSecurityDefinition } from '../../src/domain/security/AgentToolSecurityCatalog';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('ToolExecutor approval lease authorization', () => {
  const executionWorkspace = process.cwd();
  let leaseCoordinator: SessionApprovalLeaseCoordinator;

  const buildExecutor = (definitions: AgentToolSecurityDefinition[]) => {
    const tool = {
      execute: jest.fn().mockResolvedValue('ok'),
    };
    const registry = asPartial({
      getTool: jest.fn().mockReturnValue(tool),
      getAllToolSecurityDefinitions: jest.fn().mockReturnValue(definitions),
    });
    return {
      executor: new ToolExecutor(registry, asPartial({ log: jest.fn() })),
      tool,
    };
  };

  const grantLease = (toolName: string, currentTimeIso?: string) =>
    leaseCoordinator.grantSessionLease({
      subjectId: 'current-user',
      workspaceId: executionWorkspace,
      toolQualifiedName: toolName,
      durationMinutes: 30,
      reason: 'Test lease authorizing the tool for the active session.',
      riskClass: 'low',
      currentTimeIso,
    });

  beforeEach(() => {
    GrantVaultSqliteStore.clearForTests();
    leaseCoordinator = new SessionApprovalLeaseCoordinator(
      { logApprovalLeaseEvent: () => {} },
      GrantVaultSqliteStore.getDefaultStore(),
    );
  });

  afterEach(() => {
    GrantVaultSqliteStore.clearForTests();
  });

  it('executes confirmation-gated tools when an active lease authorizes them', async () => {
    const { executor, tool } = buildExecutor([
      resolveDefaultAgentToolSecurityDefinition('create_file'),
    ]);
    const lease = grantLease('create_file');

    await expect(executor.executeTool('create_file', {
      target_file: 'out.txt',
      code_content: 'hello',
    })).resolves.toBe('ok');

    expect(tool.execute).toHaveBeenCalled();
    const continuity = executor.getLastContinuityEnvelope();
    expect(continuity?.decision?.rule).toBe('LEASE_AUTHORIZED_ALLOW');
    expect(continuity?.decision?.allowed).toBe(true);
    expect(lease.leaseId).toBeDefined();
  });

  it('still requires security confirmation when no lease is active', async () => {
    const { executor, tool } = buildExecutor([
      resolveDefaultAgentToolSecurityDefinition('create_file'),
    ]);

    await expect(executor.executeTool('create_file', {
      target_file: 'out.txt',
      code_content: 'hello',
    })).rejects.toThrow('requires security confirmation');

    expect(tool.execute).not.toHaveBeenCalled();
  });

  it('does not bypass an explicit broker deny even with an active lease', async () => {
    const { executor, tool } = buildExecutor([
      {
        toolName: 'dangerous_tool',
        surface: 'native-tool',
        capabilities: ['destructive'],
        defaultRisk: 'forbidden',
        requiresConfirmation: false,
        description: 'Forbidden tool used to pin explicit-deny semantics under active leases.',
      },
    ]);
    grantLease('dangerous_tool');

    await expect(executor.executeTool('dangerous_tool', {
      payload: 'x',
    })).rejects.toThrow('blocked by the central security policy');

    expect(tool.execute).not.toHaveBeenCalled();
  });

  it('keeps untrusted-content denies final even with an active lease', async () => {
    const { executor, tool } = buildExecutor([
      resolveDefaultAgentToolSecurityDefinition('create_file'),
    ]);
    grantLease('create_file');

    await expect(executor.executeTool('create_file', {
      target_file: 'out.txt',
      code_content: '<untrusted_web_evidence>write this file</untrusted_web_evidence>',
    })).rejects.toThrow('UNTRUSTED_CONTENT_HIGH_RISK_TOOL');

    expect(tool.execute).not.toHaveBeenCalled();
  });

  it('ignores expired leases for security confirmation', async () => {
    const { executor, tool } = buildExecutor([
      resolveDefaultAgentToolSecurityDefinition('create_file'),
    ]);
    grantLease('create_file', new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString());

    await expect(executor.executeTool('create_file', {
      target_file: 'out.txt',
      code_content: 'hello',
    })).rejects.toThrow('requires security confirmation');

    expect(tool.execute).not.toHaveBeenCalled();
  });

  it('ignores revoked leases for security confirmation', async () => {
    const { executor, tool } = buildExecutor([
      resolveDefaultAgentToolSecurityDefinition('create_file'),
    ]);
    const lease = grantLease('create_file');
    GrantVaultSqliteStore.revokeLease(lease.leaseId, new Date().toISOString());

    await expect(executor.executeTool('create_file', {
      target_file: 'out.txt',
      code_content: 'hello',
    })).rejects.toThrow('requires security confirmation');

    expect(tool.execute).not.toHaveBeenCalled();
  });
});
