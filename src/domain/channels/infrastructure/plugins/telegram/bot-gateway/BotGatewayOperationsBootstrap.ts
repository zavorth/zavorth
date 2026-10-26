import { resolveCanonicalActorUserId } from "../../../../../actors/CanonicalActorResolver.js";
import type { LiveChannelBroadcastGatewayContract } from "../../../../../../contracts/core/PlatformContract.js";
import { TaskManager } from "../../../../../../domain/execution/orchestrator/TaskManager.js";
import { LogRepository } from "../../../../../../shared/infrastructure/storage/LogRepository.js";
import {
  ZavorthChannelActionService,
  type BroadcastCapableGateway,
} from "../../../../application/services/ZavorthChannelActionService.js";
import { ZavorthControlService } from "../../../../../../services/ZavorthControlService.js";

import { DailyReportService } from "../../../../../../services/DailyReportService.js";
import { OperationsDashboardService as OperationsCockpitService } from "../../../../../../services/OperationsDashboardService.js";
import { OperationsHealthService } from "../../../../../observability/application/OperationsHealthService.js";
import { ServiceRegistry } from "../../../../../../bootstrap/ServiceRegistry.js";
import { ServiceTokens } from "../../../../../../bootstrap/ServiceTokens.js";
import { OperatorBriefService } from "../../../../../../application/services/OperatorBriefService.js";
import { OperationsReportService } from "../../../../../surface/application/OperationsReportService.js";
import { ProductObservabilityService } from "../../../../../observability/application/ProductObservabilityService.js";
import { SessionContinuityService } from "../../../../../surface/application/services/session/SessionContinuityService.js";
import { WorkflowRunService } from "../../../../../../services/WorkflowRunService.js";
import type { LegacyUnifiedGatewayAdapter } from "../../../../../memory/application/context-engine/LegacyUnifiedGatewayAdapter.js";
import type { ZavorthAgentGateway } from "../../../../../../runtime/agent/index.js";
import type { McpRuntimeService } from "../../../../../../domain/ecosystem/mcp/McpRuntimeService.js";
import type { McpCapabilityControlPlaneService } from "../../../../../../services/McpCapabilityControlPlaneService.js";
import type { PermissionService } from "../../../../../../domain/security/application/services/PermissionService.js";
import type { RuntimeDiagnosticsService } from "../../../../../../domain/governance/infrastructure/health/RuntimeDiagnosticsService.js";
import type { EchoOutputStageService } from "../../../../../../services/OutputStageService.js";
import type { SecurityLockService } from "../../../../../../domain/governance/application/services/SecurityLockService.js";
import type { AuditLogger } from "../../../../../observability/monitoring/AuditLogger.js";
import type { WslControlService } from "../../../../../../services/WslControlService.js";
import type { ExecutionGateway } from "../../../../../../domain/execution/infrastructure/gateway/ExecutionGateway.js";

type TelegramOperationsRuntimeOptions = {
  mcpRuntimeService?: McpRuntimeService;
  mcpCapabilityControlPlaneService?: McpCapabilityControlPlaneService;
  legacyUnifiedGateway?: Pick<LegacyUnifiedGatewayAdapter, 'handleEvent'> | null;
  agentGateway?: Pick<ZavorthAgentGateway, 'handle' | 'buildSnapshot'> | null;
};

type BotGatewayOperationsTarget = {
  permissionService: PermissionService;
  runtimeDiagnostics: RuntimeDiagnosticsService;
  echoOutputStage: EchoOutputStageService | null;
  securityLock: SecurityLockService;
  auditLogger: AuditLogger;
  wslControl: WslControlService;
  executionGateway: ExecutionGateway;
  zavorthControlService: ZavorthControlService;
  dailyReportService: DailyReportService;
};

export function initializeTelegramOperationsServices(
  gateway: BotGatewayOperationsTarget,
  taskManager: TaskManager,
  logRepo: LogRepository,
  runtimeOptions?: TelegramOperationsRuntimeOptions,
) {
  const sharedWeb = ServiceRegistry.has(ServiceTokens.OperatorWebControlService)
    ? ServiceRegistry.get(ServiceTokens.OperatorWebControlService)
    : null;
  if (sharedWeb) {
    gateway.zavorthControlService = sharedWeb;
    gateway.dailyReportService = new DailyReportService(
      taskManager,
      logRepo,
      gateway.permissionService,
      gateway.runtimeDiagnostics,
      undefined,
      undefined,
      undefined,
      undefined,
      {
        reportBuilder: ServiceRegistry.get(ServiceTokens.OperatorOperationsReportService),
        reportOverviewReaders:
          gateway.zavorthControlService.getOperationsOverviewReaders(),
      },
    );
    return {
      workflowRunService: ServiceRegistry.get(ServiceTokens.OperatorWorkflowRunService),
      productObservabilityService: ServiceRegistry.get(
        ServiceTokens.OperatorProductObservabilityService,
      ),
    };
  }

  const operationsHealthService = new OperationsHealthService(logRepo);
  const operationsCockpitService = new OperationsCockpitService(logRepo, {
    operationsHealthService,
  });
  const operatorBriefService = new OperatorBriefService(
    operationsCockpitService,
  );
  const sessionContinuityService = new SessionContinuityService(taskManager);
  const workflowRunService = new WorkflowRunService();
  const productObservabilityService = new ProductObservabilityService(
    taskManager,
    gateway.permissionService,
    { workflowRunService },
  );
  const channelActionService = new ZavorthChannelActionService({
    broadcastGateways: {
      telegram: gateway as unknown as LiveChannelBroadcastGatewayContract &
        BroadcastCapableGateway,
    },
  });
  const operationsReportService = new OperationsReportService(
    operationsCockpitService,
    gateway.runtimeDiagnostics,
    taskManager,
    gateway.permissionService,
    operatorBriefService,
    sessionContinuityService,
    resolveCanonicalActorUserId({ surface: 'telegram' }),
  );

  gateway.zavorthControlService = new ZavorthControlService(logRepo, {
    operationsHealthService,
    operationsCockpitService,
    operatorBriefService,
    operationsReportService,
    productObservabilityService,
    channelActionService,
    mcpRuntimeService: runtimeOptions?.mcpRuntimeService,
    legacyUnifiedGateway: runtimeOptions?.legacyUnifiedGateway || null,
    agentGateway: runtimeOptions?.agentGateway || null,
    echoOutputStage: gateway.echoOutputStage || null,
    mcpCapabilityControlPlaneService:
      runtimeOptions?.mcpCapabilityControlPlaneService,
    permissionService: gateway.permissionService,
    securityLock: gateway.securityLock,
    auditLogger: gateway.auditLogger,
    wslControl: gateway.wslControl,
    executionGateway: gateway.executionGateway,
  });

  gateway.dailyReportService = new DailyReportService(
    taskManager,
    logRepo,
    gateway.permissionService,
    gateway.runtimeDiagnostics,
    undefined,
    undefined,
    undefined,
    undefined,
    {
      reportBuilder: operationsReportService,
      reportOverviewReaders:
        gateway.zavorthControlService.getOperationsOverviewReaders(),
    },
  );

  return {
    workflowRunService,
    productObservabilityService,
  };
}
