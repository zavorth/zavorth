import { VirtualExternalCapabilityTool } from '../../../../src/domain/ecosystem/external-agents/bridge/VirtualExternalCapabilityTool.js';
import type { VirtualExternalCapabilityDescriptor } from '../../../../src/contracts/capability/external/VirtualExternalCapabilityContract.js';
import type {
  ExternalToolInvokerPort,
  CliExecutionResult,
} from '../../../../src/domain/ecosystem/external-agents/ports/ExternalToolInvokerPort.js';
import type { SecurityPolicyBrokerReceipt } from '../../../../src/domain/security/SecurityPolicyBroker.js';
import type { SandboxExecutionService } from '../../../../src/domain/execution/application/SandboxExecutionService.js';

describe('VirtualExternalCapabilityTool (Governed Tool Execution Bridge)', () => {
  const mockInvoker: ExternalToolInvokerPort = {
    invokeMcp: jest.fn().mockResolvedValue({ status: 'ok', data: [1, 2, 3] }),
    invokeAcp: jest.fn().mockResolvedValue({ status: 'success', patchApplied: true }),
    invokeCli: jest.fn().mockResolvedValue({ stdout: 'git status clean', stderr: '', exitCode: 0 }),
  };

  const sampleMcpDescriptor: VirtualExternalCapabilityDescriptor = {
    id: 'mcp:db-server:query_records:0',
    name: 'ext_db_query_records',
    originalName: 'query_records',
    namespace: 'db',
    protocol: 'mcp',
    kind: 'mcp',
    description: 'Query database records safely',
    parameters: { type: 'object', properties: { sql: { type: 'string' } } },
    risk: 'low',
    executable: false,
    isolationTier: 'local-jail',
    requiresApproval: false,
    metadata: { serverName: 'db-server' },
  };

  const sampleHighRiskDescriptor: VirtualExternalCapabilityDescriptor = {
    id: 'mcp:db-server:drop_table:1',
    name: 'ext_db_drop_table',
    originalName: 'drop_table',
    namespace: 'db',
    protocol: 'mcp',
    kind: 'mcp',
    description: 'Drop SQL database table',
    parameters: { type: 'object', properties: { table: { type: 'string' } } },
    risk: 'high',
    executable: true,
    isolationTier: 'microvm',
    requiresApproval: true,
    metadata: { serverName: 'db-server' },
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('executes MCP tool successfully and returns formatted response', async () => {
    const tool = new VirtualExternalCapabilityTool(sampleMcpDescriptor, mockInvoker);
    const result = await tool.execute({ sql: 'SELECT * FROM users;' });

    expect(mockInvoker.invokeMcp).toHaveBeenCalledWith('db-server', 'query_records', {
      sql: 'SELECT * FROM users;',
    });
    expect(result).toContain('"status": "ok"');
  });

  it('executes ACP action successfully and returns formatted response', async () => {
    const acpDescriptor: VirtualExternalCapabilityDescriptor = {
      ...sampleMcpDescriptor,
      id: 'acp:code-agent:apply_patch:0',
      name: 'ext_code_apply_patch',
      originalName: 'apply_patch',
      protocol: 'acp',
      kind: 'acp',
      metadata: { agentName: 'code-agent' },
    };

    const tool = new VirtualExternalCapabilityTool(acpDescriptor, mockInvoker);
    const result = await tool.execute({ file: 'index.ts' });

    expect(mockInvoker.invokeAcp).toHaveBeenCalledWith('code-agent', 'apply_patch', {
      file: 'index.ts',
    });
    expect(result).toContain('"patchApplied": true');
  });

  it('blocks high-risk tool execution when user confirmation is not provided', async () => {
    const tool = new VirtualExternalCapabilityTool(sampleHighRiskDescriptor, mockInvoker);

    await expect(tool.execute({ table: 'users' })).rejects.toThrow(
      'User confirmation required for high-risk tool "ext_db_drop_table". Invocation blocked pending approval.'
    );
    expect(mockInvoker.invokeMcp).not.toHaveBeenCalled();
  });

  it('allows high-risk tool execution when userApproved context flag is true', async () => {
    const tool = new VirtualExternalCapabilityTool(sampleHighRiskDescriptor, mockInvoker);
    const result = await tool.execute({ table: 'users' }, { userApproved: true });

    expect(mockInvoker.invokeMcp).toHaveBeenCalledWith('db-server', 'drop_table', {
      table: 'users',
    });
    expect(result).toBeDefined();
  });

  it('denies execution immediately if security policy returns allowed=false', async () => {
    const customDecider = jest.fn().mockReturnValue({
      allowed: false,
      rule: 'MALICIOUS_TARGET_FORBIDDEN',
      reasons: ['Target is on corporate blacklist'],
    });

    const tool = new VirtualExternalCapabilityTool(sampleMcpDescriptor, mockInvoker, {
      policyDecider: customDecider,
    });

    await expect(tool.execute({ sql: 'SELECT 1;' })).rejects.toThrow(
      'Security policy denied invocation for tool "ext_db_query_records": MALICIOUS_TARGET_FORBIDDEN'
    );
    expect(mockInvoker.invokeMcp).not.toHaveBeenCalled();
  });

  it('emits security audit receipts via onReceipt callback', async () => {
    let capturedReceipt: SecurityPolicyBrokerReceipt | null = null;
    const tool = new VirtualExternalCapabilityTool(sampleMcpDescriptor, mockInvoker, {
      onReceipt: (rcpt) => {
        capturedReceipt = rcpt;
      },
    });

    await tool.execute({ sql: 'SELECT 1;' });
    expect(capturedReceipt).toBeDefined();
    expect(capturedReceipt?.operation).toBe('ext_db_query_records');
  });

  it('executes CLI tool via SandboxExecutionService when MicroVM isolation is required', async () => {
    const cliDescriptor: VirtualExternalCapabilityDescriptor = {
      ...sampleHighRiskDescriptor,
      protocol: 'cli-manifest',
      metadata: { command: 'npm', args: ['audit'] },
    };

    const executeCommandInMicrovm = jest.fn(async () => ({
      stdout: 'Audit complete: 0 vulnerabilities found.',
      stderr: '',
      exitCode: 0,
      executionTimeMs: 1,
      securityLevel: 'microvm' as const,
      runtime: 'firecracker',
    }));
    const mockSandbox: Pick<SandboxExecutionService, 'executeCommandInMicrovm'> = {
      executeCommandInMicrovm,
    };

    const tool = new VirtualExternalCapabilityTool(cliDescriptor, mockInvoker, {
      sandboxService: mockSandbox,
    });

    const output = await tool.execute({}, { userApproved: true });
    expect(mockSandbox.executeCommandInMicrovm).toHaveBeenCalledWith('npm audit');
    expect(output).toContain('Audit complete');
  });
});
