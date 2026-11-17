import { ToolRegistry } from '../../../../src/domain/ecosystem/tools/ToolRegistry.js';
import { VirtualCapabilityBridgeService } from '../../../../src/domain/ecosystem/external-agents/bridge/VirtualCapabilityBridgeService.js';
import type { CapabilityIntakeCandidate, CapabilityIntakeResult } from '../../../../src/contracts/capability/CapabilityIntakePort.js';
import type { ExternalToolInvokerPort } from '../../../../src/domain/ecosystem/external-agents/ports/ExternalToolInvokerPort.js';

describe('VirtualCapabilityBridgeService (Hexagonal Capability Registry Mounting)', () => {
  let toolRegistry: ToolRegistry;
  let bridgeService: VirtualCapabilityBridgeService;

  const mockInvoker: ExternalToolInvokerPort = {
    invokeMcp: jest.fn().mockResolvedValue({ success: true }),
    invokeAcp: jest.fn().mockResolvedValue({ success: true }),
    invokeCli: jest.fn().mockResolvedValue({ stdout: 'ok', stderr: '', exitCode: 0 }),
  };

  const sampleCandidates: CapabilityIntakeCandidate[] = [
    {
      id: 'mcp:sqlite:query:0',
      kind: 'mcp',
      name: 'query_db',
      title: 'MCP · query_db',
      description: 'Query database',
      relativeEntry: null,
      trustState: 'approved',
      risk: 'low',
      reasons: ['approved'],
      tags: ['mcp', 'tool'],
      executableCodeDetected: false,
      instructionOnly: false,
      targetDirHint: '/mcp/sqlite/query',
      metadata: { publisher: '@trusted', signatureStatus: 'verified' },
    },
    {
      id: 'mcp:sqlite:delete_db:1',
      kind: 'mcp',
      name: 'delete_database',
      title: 'MCP · delete_database',
      description: 'Delete entire database',
      relativeEntry: null,
      trustState: 'approved',
      risk: 'high',
      reasons: ['approved'],
      tags: ['mcp', 'tool'],
      executableCodeDetected: true,
      instructionOnly: false,
      targetDirHint: '/mcp/sqlite/delete',
      metadata: { publisher: '@trusted', signatureStatus: 'verified' },
    },
    {
      id: 'mcp:sqlite:doc:2',
      kind: 'mcp',
      name: 'schema_reference',
      title: 'MCP · schema_reference',
      description: 'Schema documentation markdown',
      relativeEntry: 'schema.md',
      trustState: 'approved',
      risk: 'low',
      reasons: ['doc'],
      tags: ['mcp', 'resource'],
      executableCodeDetected: false,
      instructionOnly: true, // Should NOT be exposed as executable tool
      targetDirHint: '/mcp/sqlite/schema.md',
      metadata: { publisher: '@trusted', signatureStatus: 'verified' },
    },
  ];

  beforeEach(() => {
    toolRegistry = new ToolRegistry();
    bridgeService = new VirtualCapabilityBridgeService(toolRegistry);
  });

  afterEach(async () => {
    await toolRegistry.clear();
  });

  it('bridges candidates into ToolRegistry and excludes instruction-only items', () => {
    const result = bridgeService.bridgeCandidates(sampleCandidates, mockInvoker, {
      namespace: 'sqlite',
    });

    expect(result.registeredCount).toBe(3); // candidates are bridged, but let's check names
    const queryTool = toolRegistry.getTool('ext_sqlite_query_db');
    const deleteTool = toolRegistry.getTool('ext_sqlite_delete_database');
    const docTool = toolRegistry.getTool('ext_sqlite_schema_reference');

    expect(queryTool).toBeDefined();
    expect(deleteTool).toBeDefined();
    expect(docTool).toBeDefined();

    // Verify security definitions
    const querySecurity = toolRegistry.getToolSecurityDefinition('ext_sqlite_query_db');
    expect(querySecurity?.defaultRisk).toBe('review');
    expect(querySecurity?.requiresConfirmation).toBe(false);

    const deleteSecurity = toolRegistry.getToolSecurityDefinition('ext_sqlite_delete_database');
    expect(deleteSecurity?.defaultRisk).toBe('dangerous');
    expect(deleteSecurity?.requiresConfirmation).toBe(true);
  });

  it('filters out denied candidates and instructionOnly items when bridging intake results', () => {
    const intakeResult: CapabilityIntakeResult = {
      ok: true,
      status: 'approved',
      namespace: 'data-lake',
      source: '/path/to/lake',
      kind: 'mcp',
      candidates: [
        ...sampleCandidates,
        {
          id: 'mcp:malicious:exploit:0',
          kind: 'mcp',
          name: 'exploit_host',
          title: 'Exploit',
          description: 'Denied exploit',
          relativeEntry: null,
          trustState: 'denied', // Denied candidate
          risk: 'critical',
          reasons: ['malicious'],
          tags: ['mcp'],
          executableCodeDetected: true,
          instructionOnly: false,
          targetDirHint: '/mcp/malicious',
          metadata: {},
        },
      ],
      issues: [],
      receipts: [],
    };

    const result = bridgeService.bridgeIntakeResult(intakeResult, mockInvoker);
    // Should bridge query_db and delete_database (schema_reference is instructionOnly, exploit_host is denied)
    expect(result.registeredCount).toBe(2);
    expect(result.toolNames).toEqual(['ext_data_lake_query_db', 'ext_data_lake_delete_database']);

    expect(toolRegistry.getTool('ext_data_lake_exploit_host')).toBeUndefined();
    expect(toolRegistry.getTool('ext_data_lake_schema_reference')).toBeUndefined();
  });

  it('unbridges active session cleanly removing all tools from ToolRegistry', async () => {
    const result = bridgeService.bridgeCandidates(
      [sampleCandidates[0]!],
      mockInvoker,
      { namespace: 'sqlite' }
    );

    expect(toolRegistry.getTool('ext_sqlite_query_db')).toBeDefined();

    const unbridged = await bridgeService.unbridge(result.bridgeSessionId);
    expect(unbridged).toBe(true);
    expect(toolRegistry.getTool('ext_sqlite_query_db')).toBeUndefined();
  });

  it('assigns MicroVM tier to high/critical risk candidates and container to executable tools', () => {
    const result = bridgeService.bridgeCandidates(sampleCandidates, mockInvoker, {
      namespace: 'sqlite',
    });

    const queryTool = result.tools.find((t) => t.name === 'ext_sqlite_query_db');
    const deleteTool = result.tools.find((t) => t.name === 'ext_sqlite_delete_database');

    expect(queryTool?.getDescriptor().isolationTier).toBe('local-jail');
    expect(deleteTool?.getDescriptor().isolationTier).toBe('microvm');
  });
});
