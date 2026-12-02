import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'node:module';

const requireFromTest = createRequire(__filename);
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tool-batch2-'));

type ToolModuleSpec = {
  toolName: string;
  modulePath: string;
  exportName: string;
  expectedId?: string;
};

const TOOL_SPECS: ToolModuleSpec[] = [
  { toolName: 'ZavorthEdgeComputingTool', modulePath: '../../../../src/domain/ecosystem/tools/ZavorthEdgeComputingTool', exportName: 'ZavorthEdgeComputingTool', expectedId: 'zavorth_edge_computing' },
  { toolName: 'ZavorthFileSystemAdvancedTool', modulePath: '../../../../src/domain/ecosystem/tools/ZavorthFileSystemAdvancedTool', exportName: 'ZavorthFileSystemAdvancedTool', expectedId: 'zavorth_file_system_advanced' },
  { toolName: 'ZavorthGitAdvancedTool', modulePath: '../../../../src/domain/ecosystem/tools/ZavorthGitAdvancedTool', exportName: 'ZavorthGitAdvancedTool', expectedId: 'zavorth_git_advanced' },
  { toolName: 'ZavorthMcpMarketplaceTool', modulePath: '../../../../src/domain/ecosystem/tools/ZavorthMcpMarketplaceTool', exportName: 'ZavorthMcpMarketplaceTool', expectedId: 'zavorth_mcp_marketplace' },
  { toolName: 'ZavorthMemoryGraphTool', modulePath: '../../../../src/domain/ecosystem/tools/ZavorthMemoryGraphTool', exportName: 'ZavorthMemoryGraphTool', expectedId: 'zavorth_memory_graph' },
  { toolName: 'ZavorthMlOpsTool', modulePath: '../../../../src/domain/ecosystem/tools/ZavorthMlOpsTool', exportName: 'ZavorthMlOpsTool', expectedId: 'zavorth_ml_ops' },
  { toolName: 'ZavorthMultiRepoTool', modulePath: '../../../../src/domain/ecosystem/tools/ZavorthMultiRepoTool', exportName: 'ZavorthMultiRepoTool', expectedId: 'zavorth_multi_repo' },
  { toolName: 'ZavorthNetworkDiagnosticsTool', modulePath: '../../../../src/domain/ecosystem/tools/ZavorthNetworkDiagnosticsTool', exportName: 'ZavorthNetworkDiagnosticsTool', expectedId: 'zavorth_network_diagnostics' },
  { toolName: 'ZavorthNotificationTool', modulePath: '../../../../src/domain/ecosystem/tools/ZavorthNotificationTool', exportName: 'ZavorthNotificationTool', expectedId: 'zavorth_notification' },
  { toolName: 'ZavorthPrivacyVaultTool', modulePath: '../../../../src/domain/ecosystem/tools/ZavorthPrivacyVaultTool', exportName: 'ZavorthPrivacyVaultTool', expectedId: 'zavorth_privacy_vault' },
  { toolName: 'ZavorthPromptLibraryTool', modulePath: '../../../../src/domain/ecosystem/tools/ZavorthPromptLibraryTool', exportName: 'ZavorthPromptLibraryTool', expectedId: 'zavorth_prompt_library' },
  { toolName: 'ZavorthRagBuilderTool', modulePath: '../../../../src/domain/ecosystem/tools/ZavorthRagBuilderTool', exportName: 'ZavorthRagBuilderTool', expectedId: 'zavorth_rag_builder' },
  { toolName: 'ZavorthSandboxCloudTool', modulePath: '../../../../src/domain/ecosystem/tools/ZavorthSandboxCloudTool', exportName: 'ZavorthSandboxCloudTool', expectedId: 'zavorth_sandbox_cloud' },
  { toolName: 'ZavorthSecurityScannerTool', modulePath: '../../../../src/domain/ecosystem/tools/ZavorthSecurityScannerTool', exportName: 'ZavorthSecurityScannerTool', expectedId: 'zavorth_security_scanner' },
  { toolName: 'ZavorthTokenBudgetTool', modulePath: '../../../../src/domain/ecosystem/tools/ZavorthTokenBudgetTool', exportName: 'ZavorthTokenBudgetTool', expectedId: 'zavorth_token_budget' },
  { toolName: 'ZavorthWorkflowBuilderTool', modulePath: '../../../../src/domain/ecosystem/tools/ZavorthWorkflowBuilderTool', exportName: 'ZavorthWorkflowBuilderTool', expectedId: 'zavorth_workflow_builder' },
  { toolName: 'ZavorthActionTool', modulePath: '../../../../src/domain/ecosystem/tools/ZavorthActionTool', exportName: 'ZavorthActionTool' },
  { toolName: 'EchoHandsTool', modulePath: '../../../../src/domain/ecosystem/tools/ToolRuntimeHandsTool', exportName: 'EchoHandsTool' },
  { toolName: 'ConfigureLlmProfileTool', modulePath: '../../../../src/domain/ecosystem/tools/ConfigureLlmProfileTool', exportName: 'ConfigureLlmProfileTool' },
  { toolName: 'MediaAnalysisTool', modulePath: '../../../../src/domain/ecosystem/tools/MediaAnalysisTool', exportName: 'MediaAnalysisTool' },
  { toolName: 'NodeMeshTool', modulePath: '../../../../src/domain/ecosystem/tools/NodeMeshTool', exportName: 'NodeMeshTool' },
  { toolName: 'KanbanTool', modulePath: '../../../../src/domain/ecosystem/tools/KanbanTool', exportName: 'KanbanTool' },
  { toolName: 'RemoteShellTool', modulePath: '../../../../src/domain/ecosystem/tools/RemoteShellTool', exportName: 'RemoteShellTool' },
  { toolName: 'SandboxExecutionTool', modulePath: '../../../../src/domain/ecosystem/tools/SandboxExecutionTool', exportName: 'SandboxExecutionTool' },
  { toolName: 'CreateFileTool', modulePath: '../../../../src/domain/ecosystem/tools/CreateFileTool', exportName: 'CreateFileTool', expectedId: 'create_file' },
  { toolName: 'ReadFileTool', modulePath: '../../../../src/domain/ecosystem/tools/ReadFileTool', exportName: 'ReadFileTool', expectedId: 'read_file' },
  { toolName: 'ListDirectoryTool', modulePath: '../../../../src/domain/ecosystem/tools/ListDirectoryTool', exportName: 'ListDirectoryTool', expectedId: 'list_directory' },
];

describe('Tool Tests - Batch 2 (Tools E-Z)', () => {
  let dir: string;
  beforeEach(() => { dir = tmpDir(); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  for (const spec of TOOL_SPECS) {
    describe(spec.toolName, () => {
      it('loads and creates instance', () => {
        const mod = requireFromTest(spec.modulePath);
        const ToolConstructor = mod[spec.exportName];
        expect(ToolConstructor).toEqual(expect.any(Function));
        const tool = new ToolConstructor();
        expect(tool).toBeDefined();
        if (spec.expectedId) {
          expect(tool.name).toBe(spec.expectedId);
        }
      });
    });
  }
});
