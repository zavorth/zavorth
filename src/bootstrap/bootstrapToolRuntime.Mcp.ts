import fs from 'node:fs';
import path from 'node:path';
import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import type { LogRepository } from '../shared/infrastructure/storage/LogRepository.js';
import { McpRuntimeService } from '../domain/ecosystem/mcp/McpRuntimeService.js';
import { McpCostEstimateRegistry } from '../domain/ecosystem/mcp/McpCostEstimateRegistry.js';
import type { McpCostEstimateData } from '../domain/ecosystem/mcp/McpCostEstimateRegistry.js';
import { McpCapabilityControlPlaneService } from '../domain/ecosystem/application/McpCapabilityControlPlaneService.js';
import { ZavorthMcpDoctorTool } from '../domain/ecosystem/tools/ZavorthMcpDoctorTool.js';
import { ZavorthMcpMarketplaceTool } from '../domain/ecosystem/tools/ZavorthMcpMarketplaceTool.js';
import { setPluginOsMcpRuntime } from '../domain/ecosystem/application/PluginOsMcpRuntimeAccess.js';
import { MnemosScopeArgumentEnricher } from '../domain/memory/application/scope/MnemosScopeArgumentEnricher.js';
import { memoryScopeProvider } from '../domain/memory/application/scope/MemoryScopeProvider.js';
import { executionContextScope } from '../domain/execution/infrastructure/context/ExecutionContextScope.js';

export function registerMcpTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new ZavorthMcpDoctorTool());
  toolRegistry.register(new ZavorthMcpMarketplaceTool());
}

/**
 * Operator-owned cost estimates (config/mcp-cost-estimates.json) feed the F7
 * session cost cap. Data not code: unknown tools count $0 unless a default is
 * configured; a broken/missing file soft-fails to call-counting only.
 */
function loadCostEstimates(): McpCostEstimateRegistry | undefined {
  try {
    const estimatesPath = path.resolve(process.cwd(), 'config', 'mcp-cost-estimates.json');
    if (!fs.existsSync(estimatesPath)) return undefined;
    const data = JSON.parse(fs.readFileSync(estimatesPath, 'utf8')) as McpCostEstimateData;
    return new McpCostEstimateRegistry(data);
  } catch {
    return undefined;
  }
}

export function initializeMcpRuntime(
  toolRegistry: ToolRegistry,
  logRepo: LogRepository,
): {
  mcpRuntime: McpRuntimeService;
  mcpCapabilityControlPlaneService: McpCapabilityControlPlaneService;
} {
  // The vault is scoped: the runtime resolves which scopes a Mnemos call may
  // touch and hands them over with the call. The model never chooses a scope
  // and the operator is never asked.
  const mnemosScope = new MnemosScopeArgumentEnricher({
    currentActorId: () => executionContextScope.current()?.requestedBy || 'mnemos',
    recallScopeIds: () => memoryScopeProvider().recallScopeIds(),
    writeScopeIdFor: (input) => memoryScopeProvider().writeScopeIdFor(input),
  });

  const mcpRuntime = new McpRuntimeService(
    toolRegistry,
    logRepo,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    loadCostEstimates(),
    (input) => mnemosScope.enrich(input),
  );
  try {
    setPluginOsMcpRuntime(mcpRuntime);
  } catch {
    /* soft-fail */
  }

  return {
    mcpRuntime,
    mcpCapabilityControlPlaneService: new McpCapabilityControlPlaneService(),
  };
}
