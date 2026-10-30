import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { CodeReviewTool } from '../domain/ecosystem/tools/CodeReviewTool.js';
import { ReviewCouncilTool } from '../domain/ecosystem/tools/ReviewCouncilTool.js';
import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens } from './ServiceTokens.js';
import { ZavorthCodeIntelligenceTool } from '../domain/ecosystem/tools/ZavorthCodeIntelligenceTool.js';
import { ZavorthLspDiagnosticsTool } from '../domain/ecosystem/tools/ZavorthLspDiagnosticsTool.js';
import { ZavorthCodebaseGraphTool } from '../domain/ecosystem/tools/ZavorthCodebaseGraphTool.js';
import { ZavorthCodeFormatterTool } from '../domain/ecosystem/tools/ZavorthCodeFormatterTool.js';
import { ZavorthDependencyAnalyzerTool } from '../domain/ecosystem/tools/ZavorthDependencyAnalyzerTool.js';
import { ZavorthGitLockTool } from '../domain/ecosystem/tools/ZavorthGitLockTool.js';
import { ZavorthMultiRepoTool } from '../domain/ecosystem/tools/ZavorthMultiRepoTool.js';
import { ZavorthGitAdvancedTool } from '../domain/ecosystem/tools/ZavorthGitAdvancedTool.js';
import { ZavorthWorktreeTool } from '../domain/ecosystem/tools/ZavorthWorktreeTool.js';
import { ZavorthCheckpointTool } from '../domain/ecosystem/tools/ZavorthCheckpointTool.js';
import { ZavorthSnapshotRollbackTool } from '../domain/ecosystem/tools/ZavorthSnapshotRollbackTool.js';
import { ZavorthAutoRepairTool } from '../domain/ecosystem/tools/ZavorthAutoRepairTool.js';
import { ZavorthBenchmarkTool } from '../domain/ecosystem/tools/ZavorthBenchmarkTool.js';
import { ZavorthTrajectoryExportTool } from '../domain/ecosystem/tools/ZavorthTrajectoryExportTool.js';
import { ZavorthTrajectoryCompressorTool } from '../domain/ecosystem/tools/ZavorthTrajectoryCompressorTool.js';
import { BatchTrajectoryTool } from '../domain/ecosystem/tools/BatchTrajectoryTool.js';
import { ZavorthAgentEvalTool } from '../domain/ecosystem/tools/ZavorthAgentEvalTool.js';
import { ZavorthContextMeterTool } from '../domain/ecosystem/tools/ZavorthContextMeterTool.js';
import { ZavorthBlueprintTool } from '../domain/ecosystem/tools/ZavorthBlueprintTool.js';
import { ZavorthBm25SearchTool } from '../domain/ecosystem/tools/ZavorthBm25SearchTool.js';

export function registerCodingTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new CodeReviewTool());
  const eventBus = ServiceRegistry.has(ServiceTokens.AgentRunRuntimeEventBus)
    ? ServiceRegistry.get(ServiceTokens.AgentRunRuntimeEventBus)
    : null;
  toolRegistry.register(new ReviewCouncilTool({ eventBus }));
  toolRegistry.register(new ZavorthBm25SearchTool());
  toolRegistry.register(new ZavorthCheckpointTool());
  toolRegistry.register(new ZavorthLspDiagnosticsTool());
  toolRegistry.register(new ZavorthBlueprintTool());
  toolRegistry.register(new ZavorthContextMeterTool());
  toolRegistry.register(new ZavorthWorktreeTool());
  toolRegistry.register(new ZavorthCodebaseGraphTool());
  toolRegistry.register(new ZavorthSnapshotRollbackTool());
  toolRegistry.register(new ZavorthTrajectoryCompressorTool());
  toolRegistry.register(new ZavorthAutoRepairTool());
  toolRegistry.register(new ZavorthBenchmarkTool());
  toolRegistry.register(new ZavorthTrajectoryExportTool());
  toolRegistry.register(new BatchTrajectoryTool());
  toolRegistry.register(new ZavorthCodeIntelligenceTool());
  toolRegistry.register(new ZavorthAgentEvalTool());
  toolRegistry.register(new ZavorthGitLockTool());
  toolRegistry.register(new ZavorthMultiRepoTool());
  toolRegistry.register(new ZavorthCodeFormatterTool());
  toolRegistry.register(new ZavorthDependencyAnalyzerTool());
  toolRegistry.register(new ZavorthGitAdvancedTool());
}
