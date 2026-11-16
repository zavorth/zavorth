import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { ToolRegistry } from '../../../../src/domain/ecosystem/tools/ToolRegistry.js';
import { VirtualCapabilityBridgeService } from '../../../../src/domain/ecosystem/external-agents/bridge/VirtualCapabilityBridgeService.js';
import { CapabilityIntakeService } from '../../../../src/domain/ecosystem/application/CapabilityIntakeService.js';
import { ExternalAgentIntakeAdapter } from '../../../../src/domain/ecosystem/external-agents/adapters/ExternalAgentIntakeAdapter.js';
import type { McpIntrospectionReport } from '../../../../src/contracts/capability/external/ExternalAgentIntrospectionContract.js';
import type { ExternalToolInvokerPort } from '../../../../src/domain/ecosystem/external-agents/ports/ExternalToolInvokerPort.js';

describe('Python Thin SDK Integration (ACP + Embedded MCP Server)', () => {
  let root: string;
  let toolRegistry: ToolRegistry;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'python-sdk-test-'));
    toolRegistry = new ToolRegistry();
  });

  afterEach(async () => {
    if (toolRegistry) {
      await toolRegistry.clear();
    }
    if (root && fs.existsSync(root)) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('intakes Python MCP tools, validates trust, bridges to ToolRegistry, and invokes with governance', async () => {
    // 1. Python SDK exposes tools via MCP report
    const pythonMcpReport: McpIntrospectionReport = {
      protocol: 'mcp',
      serverInfo: { name: 'python-numpy-tools', version: '1.0.0' },
      tools: [
        {
          name: 'compute_matrix_covariance',
          description: 'Calculates the covariance matrix of numerical features via NumPy',
          inputSchema: {
            type: 'object',
            properties: {
              data: { type: 'array' },
            },
            required: ['data'],
          },
        },
      ],
      resources: [],
      prompts: [],
    };

    // 2. Intake via CapabilityIntakeService & ExternalAgentIntakeAdapter
    const intakeService = new CapabilityIntakeService({ projectRoot: root });
    const adapter = new ExternalAgentIntakeAdapter(intakeService);

    const intakeResult = await adapter.ingest(pythonMcpReport, {
      namespace: 'python/data-science',
      publisher: '@python-datascience-team',
      trustPolicy: {
        kind: 'trusted-publisher',
        allowedPublishers: ['@python-datascience-team'],
        maxRiskLevel: 'high',
        allowExecutable: false,
        requireSignature: false,
      },
      stageRootDir: root,
      apply: false,
    });

    expect(intakeResult.ok).toBe(true);
    expect(intakeResult.status).toBe('preview-only');

    // 3. Convert introspected report to granular tool candidates
    const granularCandidates = adapter.convertToCandidates(
      pythonMcpReport,
      '@python-datascience-team'
    );
    expect(granularCandidates.length).toBe(1);

    const pythonCandidate = granularCandidates[0]!;
    expect(pythonCandidate.name).toBe('compute_matrix_covariance');
    expect(pythonCandidate.risk).toBe('low');

    // 4. Bridge the candidate into Zavorth ToolRegistry
    const mockInvoker: ExternalToolInvokerPort = {
      invokeMcp: jest.fn().mockResolvedValue({
        covariance: [
          [1.0, 0.8],
          [0.8, 1.0],
        ],
      }),
      invokeAcp: jest.fn().mockResolvedValue({}),
      invokeCli: jest.fn().mockResolvedValue({ stdout: '', stderr: '', exitCode: 0 }),
    };

    const bridgeService = new VirtualCapabilityBridgeService(toolRegistry);
    const bridgeResult = bridgeService.bridgeCandidates([pythonCandidate], mockInvoker, {
      namespace: 'python_science',
    });

    expect(bridgeResult.registeredCount).toBe(1);
    expect(bridgeResult.toolNames[0]).toBe('ext_python_science_compute_matrix_covariance');

    // 5. Verify tool registered in ToolRegistry with security catalog
    const registeredTool = toolRegistry.getTool('ext_python_science_compute_matrix_covariance');
    expect(registeredTool).toBeDefined();

    const secDef = toolRegistry.getToolSecurityDefinition('ext_python_science_compute_matrix_covariance');
    expect(secDef?.defaultRisk).toBe('review');
    expect(secDef?.capabilities).toContain('mcp');

    // 6. Execute tool as an LLM would
    const executionOutput = await registeredTool!.execute({
      data: [
        [1, 2],
        [3, 4],
      ],
    });

    expect(mockInvoker.invokeMcp).toHaveBeenCalledWith(
      'python-numpy-tools',
      'compute_matrix_covariance',
      {
        data: [
          [1, 2],
          [3, 4],
        ],
      }
    );
    expect(executionOutput).toContain('"covariance"');
  });
});
