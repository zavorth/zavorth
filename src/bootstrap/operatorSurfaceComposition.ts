import { OperationsHealthService } from '../domain/observability/application/OperationsHealthService.js';
import { OperationsDashboardService } from '../domain/surface/application/OperationsDashboardService.js';
import { OperatorBriefService } from '../application/services/OperatorBriefService.js';
import { OperationsReportService } from '../domain/surface/application/OperationsReportService.js';
import { ProductObservabilityService } from '../domain/observability/application/ProductObservabilityService.js';
import { SessionContinuityService } from '../domain/surface/application/services/session/SessionContinuityService.js';
import { WorkflowRunService } from '../domain/execution/application/WorkflowRunService.js';
import { RuntimeDiagnosticsService } from '../domain/governance/infrastructure/health/RuntimeDiagnosticsService.js';
import { ZavorthChannelActionService } from '../domain/channels/application/services/ZavorthChannelActionService.js';
import { ZavorthControlService } from '../application/services/ZavorthControlService.js';
import type { PermissionService } from '../../src/domain/security/application/services/PermissionService.js';
import { resolveCanonicalActorUserId } from '../domain/actors/CanonicalActorResolver.js';
import type { LogRepository } from '../shared/infrastructure/storage/LogRepository.js';
import type { TaskManager } from '../domain/execution/orchestrator/TaskManager.js';
import type { McpRuntimeService } from '../domain/ecosystem/mcp/McpRuntimeService.js';
import type { McpCapabilityControlPlaneService } from '../domain/ecosystem/application/McpCapabilityControlPlaneService.js';
import type { UnifiedGatewayAdapter } from '../domain/memory/application/context-engine/UnifiedGatewayAdapter.js';
import type { ZavorthAgentGateway } from '../domain/execution/infrastructure/agent/index.js';
import type { UniversalAgentToolRuntime } from '../domain/execution/infrastructure/agent/flows/AgentRunToolRuntimeHandsExecutor.js';
import type { MeetingPluginOsHost } from '../domain/meeting/MeetingRuntimeContract.js';
import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens } from './ServiceTokens.js';

export type OperatorSurfaceFoundationDeps = {
  readonly logRepo: LogRepository;
  readonly taskManager: TaskManager;
  readonly mcpRuntimeService: McpRuntimeService;
  readonly mcpCapabilityControlPlaneService: McpCapabilityControlPlaneService;
  readonly unifiedGateway: UnifiedGatewayAdapter | null;
  readonly agentGateway: ZavorthAgentGateway;
  readonly toolRuntime?: UniversalAgentToolRuntime | null;
  readonly pluginOs?: MeetingPluginOsHost | null;
};

export type OperatorWebBuilder = (stack: {
  readonly permissionService: PermissionService;
  readonly runtimeDiagnostics: RuntimeDiagnosticsService;
  readonly operationsHealthService: OperationsHealthService;
  readonly operationsCockpitService: OperationsDashboardService;
  readonly operatorBriefService: OperatorBriefService;
  readonly operationsReportService: OperationsReportService;
  readonly productObservabilityService: ProductObservabilityService;
  readonly channelActionService: ZavorthChannelActionService;
}) => ZavorthControlService;

export function composeOperatorSurface(
  deps: OperatorSurfaceFoundationDeps,
  buildWeb: OperatorWebBuilder = defaultOperatorWebBuilder(deps),
): void {
  if (ServiceRegistry.has(ServiceTokens.OperatorWebControlService)) {
    return;
  }

  const permissionService = ServiceRegistry.get(ServiceTokens.OperatorSurfacePermissionService);
  const runtimeDiagnostics = new RuntimeDiagnosticsService(deps.taskManager, deps.logRepo);
  const operationsHealthService = new OperationsHealthService(deps.logRepo);
  const operationsCockpitService = new OperationsDashboardService(deps.logRepo, {
    operationsHealthService,
  });
  const operatorBriefService = new OperatorBriefService(operationsCockpitService);
  const sessionContinuityService = new SessionContinuityService(deps.taskManager);
  const workflowRunService = new WorkflowRunService();
  const productObservabilityService = new ProductObservabilityService(
    deps.taskManager,
    permissionService,
    { workflowRunService },
  );
  const channelActionService = new ZavorthChannelActionService();
  const operationsReportService = new OperationsReportService(
    operationsCockpitService,
    runtimeDiagnostics,
    deps.taskManager,
    permissionService,
    operatorBriefService,
    sessionContinuityService,
    resolveCanonicalActorUserId(),
  );
  const zavorthControlService = buildWeb({
    permissionService,
    runtimeDiagnostics,
    operationsHealthService,
    operationsCockpitService,
    operatorBriefService,
    operationsReportService,
    productObservabilityService,
    channelActionService,
  });

  ServiceRegistry.register(ServiceTokens.RuntimeDiagnosticsService, runtimeDiagnostics);
  ServiceRegistry.register(ServiceTokens.OperatorChannelActionService, channelActionService);
  ServiceRegistry.register(ServiceTokens.OperatorOperationsReportService, operationsReportService);
  ServiceRegistry.register(ServiceTokens.OperatorWorkflowRunService, workflowRunService);
  ServiceRegistry.register(ServiceTokens.OperatorProductObservabilityService, productObservabilityService);
  ServiceRegistry.register(ServiceTokens.OperatorWebControlService, zavorthControlService);
}

function defaultOperatorWebBuilder(deps: OperatorSurfaceFoundationDeps): OperatorWebBuilder {
  return (stack) => new ZavorthControlService(deps.logRepo, {
    operationsHealthService: stack.operationsHealthService,
    operationsCockpitService: stack.operationsCockpitService,
    operatorBriefService: stack.operatorBriefService,
    operationsReportService: stack.operationsReportService,
    productObservabilityService: stack.productObservabilityService,
    channelActionService: stack.channelActionService,
    mcpRuntimeService: deps.mcpRuntimeService,
    unifiedGateway: deps.unifiedGateway,
    agentGateway: deps.agentGateway,
    toolRuntime: deps.toolRuntime ?? null,
    pluginOs: deps.pluginOs ?? null,
    outputStage: ServiceRegistry.get(ServiceTokens.OperatorSurfaceOutputStageService),
    mcpCapabilityControlPlaneService: deps.mcpCapabilityControlPlaneService,
    permissionService: stack.permissionService,
  });
}
