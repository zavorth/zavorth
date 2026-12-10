import type { SecurityAuditLogger } from '../domain/security/application/services/SecurityAuditLogger.js';
import type { ToolHookPipelineService } from '../domain/workspace/application/ToolHookPipelineService.js';
import type { TelemetryRuntimeService } from '../domain/governance/infrastructure/telemetry/TelemetryRuntimeService.js';
import type { MessageActionRegistry } from '../domain/surface/application/surface-response/MessageActionRegistry.js';
import type { TaskLifecycleAffordanceService } from '../domain/surface/application/surface-affordance/TaskLifecycleAffordanceService.js';
import type { SurfaceAffordancePortRegistry } from '../domain/surface/application/surface-affordance/SurfaceReactionPort.js';
import type { ChannelCapabilityEvidenceStore } from '../domain/channels/application/capabilities/ChannelCapabilityEvidenceStore.js';
import type { RuntimeCapabilityStateTracker } from '../domain/governance/infrastructure/lifecycle/RuntimeCapabilityStateTracker.js';
import type { PermissionService } from '../domain/security/application/services/PermissionService.js';
import type { OperatorModeService } from '../application/services/OperatorModeService.js';
import type { HostIdentityService } from '../application/services/HostIdentityService.js';
import type { OutputStageService } from '../domain/surface/application/OutputStageService.js';
import type { ZavorthControlService } from '../application/services/ZavorthControlService.js';
import type { ZavorthChannelActionService } from '../domain/channels/application/services/ZavorthChannelActionService.js';
import type { OperationsReportService } from '../domain/surface/application/OperationsReportService.js';
import type { WorkflowRunService } from '../domain/execution/application/WorkflowRunService.js';
import type { ProductObservabilityService } from '../domain/observability/application/ProductObservabilityService.js';
import type { AuditLogger } from '../domain/observability/monitoring/AuditLogger.js';
import type { SecurityLockService } from '../domain/governance/application/services/SecurityLockService.js';
import type { WslControlService } from '../application/services/WslControlService.js';
import type { SurfaceDecisionSpine } from '../domain/governance/infrastructure/approvals/SurfaceDecisionSpine.js';
import type { SurfaceTaskDispatchService } from '../domain/execution/orchestrator/SurfaceTaskDispatchService.js';
import type { BootstrapFoundation } from './bootstrapTypes.js';
import type { LogRepository } from '../shared/infrastructure/storage/LogRepository.js';
import type { TaskManager } from '../domain/execution/orchestrator/TaskManager.js';
import type { McpRuntimeService } from '../domain/ecosystem/mcp/McpRuntimeService.js';
import type { McpCapabilityControlPlaneService } from '../domain/ecosystem/application/McpCapabilityControlPlaneService.js';
import type { UnifiedGatewayAdapter } from '../domain/memory/application/context-engine/UnifiedGatewayAdapter.js';
import type { ZavorthAgentGateway } from '../domain/execution/infrastructure/agent/index.js';
import type { IBotGateway } from '../domain/channels/domain/contracts/IBotGateway.js';
import type { CoreOrchestrator } from '../shared/runtime/core/CoreOrchestrator.js';
import type { DiscordSurfacePolicyService } from '../domain/channels/application/DiscordSurfacePolicyService.js';
import type { RuntimeDiagnosticsService } from '../domain/governance/infrastructure/health/RuntimeDiagnosticsService.js';
import type { GatewaySessionStoreService } from '../domain/surface/infrastructure/session/GatewaySessionStoreService.js';
import type { GatewaySessionService } from '../domain/surface/infrastructure/session/GatewaySessionService.js';
import type { GatewaySessionReadModelService } from '../domain/surface/infrastructure/session/GatewaySessionReadModelService.js';
import type { GatewaySessionToolsService } from '../domain/surface/infrastructure/session/GatewaySessionToolsService.js';
import type { ZavorthSessionToolsService } from '../domain/surface/infrastructure/session/ZavorthSessionToolsService.js';
import type { GatewayChannelRegistryService } from '../domain/channels/infrastructure/gateway/GatewayChannelRegistryService.js';
import type { GatewayChannelRouterService } from '../domain/channels/infrastructure/gateway/GatewayChannelRouterService.js';
import type { MemoryService } from '../domain/memory/infrastructure/persistence/MemoryService.js';
import type { ZavorthSessionPlaneService } from '../domain/sessions/application/ZavorthSessionPlaneService.js';
import type { ZavorthMemoryPlaneService } from '../domain/memory/application/ZavorthMemoryPlaneService.js';
import type { ZavorthToolSurfaceService } from '../domain/surface/application/ZavorthToolSurfaceService.js';
import type { ZavorthGatewayService } from '../domain/gateway/application/ZavorthGatewayService.js';
import type { SelfModificationCommandService } from '../domain/governance/infrastructure/control-planes/SelfModificationCommandService.js';
import type { SharedSurfaceCommandService } from '../domain/workspace/application/SharedSurfaceCommandService.js';
import type { InternalSurfaceApiService } from '../api/internal/InternalSurfaceApiService.js';
import type { ActorSqliteStore } from '../infrastructure/actors/ActorSqliteStore.js';
import type { ActorRegistryService } from '../application/actors/ActorRegistryService.js';
import type { ActorAccessService } from '../application/actors/ActorAccessService.js';
import type { TriggerPolicyService } from '../application/actors/TriggerPolicyService.js';
import type { CouponService } from '../application/actors/CouponService.js';
import type { ActorAuditService } from '../application/actors/ActorAuditService.js';
import type { ActorCommandDispatcher } from '../application/actors/ActorCommandDispatcher.js';

import type { CentralChannelRuntimeContract } from '../domain/channels/infrastructure/channel-core/CentralChannelRuntimeContract.js';
import type { ProofLedgerService } from '../domain/execution/infrastructure/proof/ProofLedgerService.js';
import type { SchedulerService } from '../domain/execution/application/services/SchedulerService.js';
import type { ZavorthA2UIService } from '../application/services/ZavorthA2UIService.js';
import type { AutomationHubService } from '../application/automation/AutomationHubService.js';
import type { ZavorthMiddlewareChainService } from '../application/middleware/ZavorthMiddlewareChainService.js';
import type { ZavorthPersistentApprovalPolicyService } from '../domain/governance/infrastructure/policy/ZavorthPersistentApprovalPolicyService.js';
import type { DistributedRelayControlService } from '../infrastructure/distributed/DistributedRelayControlService.js';
import type { ChatWidgetStreamingService } from '../domain/surface/application/services/ChatWidgetStreamingService.js';
import type { IPrismTemplateRepository } from '../domain/surface/application/contracts/IPrismTemplateRepository.js';
import type { IPrismStateService, IWidgetStateBridgeService } from '../domain/surface/application/contracts/IPrismStateBridge.js';
import type { WidgetStreamRenderService } from '../domain/surface/application/services/WidgetStreamRenderService.js';
import type { ChannelWidgetRenderBridgeService } from '../domain/surface/infrastructure/adapters/ChannelWidgetRenderBridgeService.js';
import type { WidgetRenderTranscript } from '../domain/surface/application/services/WidgetRenderTranscript.js';
import type { IWidgetSandboxPort } from '../domain/surface/contracts/DynamicWidgetContract.js';
import type { GenerativeUIReliabilityService } from '../domain/surface/application/services/GenerativeUIReliabilityService.js';
import type { PrismUIReliabilityService } from '../domain/surface/application/services/PrismUIReliabilityService.js';
import type { PrismSpeculativeUiService } from '../domain/surface/application/services/PrismSpeculativeUiService.js';
import type { PrismMorphicSurfaceBridge } from '../domain/surface/application/services/PrismMorphicSurfaceBridge.js';
import type { IdleCompactionService } from '../domain/execution/application/services/IdleCompactionService.js';
import type { NestedSessionReporter } from '../domain/execution/application/services/NestedSessionReporter.js';
import type { AgentRunRuntimeEventBus } from '../domain/execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';
import type { ZavorthRuntimeStateBusService } from '../domain/infrastructure/application/ZavorthRuntimeStateBusService.js';

export interface ServiceToken<_T> {
  readonly id: symbol;
  readonly description: string;
}

import type { ZavorthTransactionModelConsentResolver } from '../domain/governance/infrastructure/transaction/ZavorthTransactionModelConsentResolver.js';
import type { ZavorthTransactionModelIntentExtractor } from '../domain/governance/infrastructure/transaction/ZavorthTransactionModelIntentExtractor.js';

export const ServiceTokens = {
  A2UIService: {
    id: Symbol.for('zavorth.A2UIService'),
    description: 'ZavorthA2UIService',
  } as ServiceToken<ZavorthA2UIService>,
  SecurityAuditLogger: {
    id: Symbol.for('zavorth.SecurityAuditLogger'),
    description: 'SecurityAuditLogger',
  } as ServiceToken<SecurityAuditLogger>,
  ToolHookPipelineService: {
    id: Symbol.for('zavorth.ToolHookPipelineService'),
    description: 'ToolHookPipelineService',
  } as ServiceToken<ToolHookPipelineService>,
  TelemetryRuntimeService: {
    id: Symbol.for('zavorth.TelemetryRuntimeService'),
    description: 'TelemetryRuntimeService',
  } as ServiceToken<TelemetryRuntimeService>,
  MessageActionRegistry: {
    id: Symbol.for('zavorth.MessageActionRegistry'),
    description: 'MessageActionRegistry',
  } as ServiceToken<MessageActionRegistry>,
  TaskLifecycleAffordanceService: {
    id: Symbol.for('zavorth.TaskLifecycleAffordanceService'),
    description: 'TaskLifecycleAffordanceService',
  } as ServiceToken<TaskLifecycleAffordanceService>,
  SurfaceAffordancePortRegistry: {
    id: Symbol.for('zavorth.SurfaceAffordancePortRegistry'),
    description: 'SurfaceAffordancePortRegistry',
  } as ServiceToken<SurfaceAffordancePortRegistry>,
  ChannelCapabilityEvidenceStore: {
    id: Symbol.for('zavorth.ChannelCapabilityEvidenceStore'),
    description: 'ChannelCapabilityEvidenceStore',
  } as ServiceToken<ChannelCapabilityEvidenceStore>,
  RuntimeCapabilityStateTracker: {
    id: Symbol.for('zavorth.RuntimeCapabilityStateTracker'),
    description: 'RuntimeCapabilityStateTracker',
  } as ServiceToken<RuntimeCapabilityStateTracker>,
  OperatorSurfacePermissionService: {
    id: Symbol.for('zavorth.OperatorSurfacePermissionService'),
    description: 'OperatorSurfacePermissionService',
  } as ServiceToken<PermissionService>,
  OperatorSurfaceModeService: {
    id: Symbol.for('zavorth.OperatorSurfaceModeService'),
    description: 'OperatorSurfaceModeService',
  } as ServiceToken<OperatorModeService>,
  OperatorSurfaceHostIdentityService: {
    id: Symbol.for('zavorth.OperatorSurfaceHostIdentityService'),
    description: 'OperatorSurfaceHostIdentityService',
  } as ServiceToken<HostIdentityService>,
  OperatorSurfaceOutputStageService: {
    id: Symbol.for('zavorth.OperatorSurfaceOutputStageService'),
    description: 'OperatorSurfaceOutputStageService',
  } as ServiceToken<OutputStageService>,
  OperatorWebControlService: {
    id: Symbol.for('zavorth.OperatorWebControlService'),
    description: 'OperatorWebControlService',
  } as ServiceToken<ZavorthControlService>,
  OperatorChannelActionService: {
    id: Symbol.for('zavorth.OperatorChannelActionService'),
    description: 'OperatorChannelActionService',
  } as ServiceToken<ZavorthChannelActionService>,
  OperatorOperationsReportService: {
    id: Symbol.for('zavorth.OperatorOperationsReportService'),
    description: 'OperatorOperationsReportService',
  } as ServiceToken<OperationsReportService>,
  OperatorWorkflowRunService: {
    id: Symbol.for('zavorth.OperatorWorkflowRunService'),
    description: 'OperatorWorkflowRunService',
  } as ServiceToken<WorkflowRunService>,
  OperatorProductObservabilityService: {
    id: Symbol.for('zavorth.OperatorProductObservabilityService'),
    description: 'OperatorProductObservabilityService',
  } as ServiceToken<ProductObservabilityService>,
  OperatorAuditLogger: {
    id: Symbol.for('zavorth.OperatorAuditLogger'),
    description: 'OperatorAuditLogger',
  } as ServiceToken<AuditLogger>,
  OperatorSecurityLockService: {
    id: Symbol.for('zavorth.OperatorSecurityLockService'),
    description: 'OperatorSecurityLockService',
  } as ServiceToken<SecurityLockService>,
  OperatorWslControlService: {
    id: Symbol.for('zavorth.OperatorWslControlService'),
    description: 'OperatorWslControlService',
  } as ServiceToken<WslControlService>,
  OperatorSurfaceDecisionSpine: {
    id: Symbol.for('zavorth.OperatorSurfaceDecisionSpine'),
    description: 'OperatorSurfaceDecisionSpine',
  } as ServiceToken<SurfaceDecisionSpine>,
  OperatorSurfaceTaskDispatchService: {
    id: Symbol.for('zavorth.OperatorSurfaceTaskDispatchService'),
    description: 'OperatorSurfaceTaskDispatchService',
  } as ServiceToken<SurfaceTaskDispatchService>,
  FoundationBootstrap: {
    id: Symbol.for('zavorth.FoundationBootstrap'),
    description: 'FoundationBootstrap',
  } as ServiceToken<BootstrapFoundation>,
  FoundationLogRepository: {
    id: Symbol.for('zavorth.FoundationLogRepository'),
    description: 'FoundationLogRepository',
  } as ServiceToken<LogRepository>,
  FoundationTaskManager: {
    id: Symbol.for('zavorth.FoundationTaskManager'),
    description: 'FoundationTaskManager',
  } as ServiceToken<TaskManager>,
  FoundationMcpRuntimeService: {
    id: Symbol.for('zavorth.FoundationMcpRuntimeService'),
    description: 'FoundationMcpRuntimeService',
  } as ServiceToken<McpRuntimeService>,
  FoundationMcpCapabilityControlPlaneService: {
    id: Symbol.for('zavorth.FoundationMcpCapabilityControlPlaneService'),
    description: 'FoundationMcpCapabilityControlPlaneService',
  } as ServiceToken<McpCapabilityControlPlaneService>,
  FoundationUnifiedGateway: {
    id: Symbol.for('zavorth.FoundationUnifiedGateway'),
    description: 'FoundationUnifiedGateway',
  } as ServiceToken<UnifiedGatewayAdapter>,
  FoundationAgentGateway: {
    id: Symbol.for('zavorth.FoundationAgentGateway'),
    description: 'FoundationAgentGateway',
  } as ServiceToken<ZavorthAgentGateway>,
  BotGateway: {
    id: Symbol.for('zavorth.BotGateway'),
    description: 'BotGateway',
  } as ServiceToken<IBotGateway>,
  CoreOrchestrator: {
    id: Symbol.for('zavorth.CoreOrchestrator'),
    description: 'CoreOrchestrator',
  } as ServiceToken<CoreOrchestrator>,
  DiscordSurfacePolicyService: {
    id: Symbol.for('zavorth.DiscordSurfacePolicyService'),
    description: 'DiscordSurfacePolicyService',
  } as ServiceToken<DiscordSurfacePolicyService>,
  RuntimeDiagnosticsService: {
    id: Symbol.for('zavorth.RuntimeDiagnosticsService'),
    description: 'RuntimeDiagnosticsService',
  } as ServiceToken<RuntimeDiagnosticsService>,
  GatewaySessionStoreService: {
    id: Symbol.for('zavorth.GatewaySessionStoreService'),
    description: 'GatewaySessionStoreService',
  } as ServiceToken<GatewaySessionStoreService>,
  GatewaySessionService: {
    id: Symbol.for('zavorth.GatewaySessionService'),
    description: 'GatewaySessionService',
  } as ServiceToken<GatewaySessionService>,
  GatewaySessionReadModelService: {
    id: Symbol.for('zavorth.GatewaySessionReadModelService'),
    description: 'GatewaySessionReadModelService',
  } as ServiceToken<GatewaySessionReadModelService>,
  GatewaySessionToolsService: {
    id: Symbol.for('zavorth.GatewaySessionToolsService'),
    description: 'GatewaySessionToolsService',
  } as ServiceToken<GatewaySessionToolsService>,
  ZavorthSessionToolsService: {
    id: Symbol.for('zavorth.ZavorthSessionToolsService'),
    description: 'ZavorthSessionToolsService',
  } as ServiceToken<ZavorthSessionToolsService>,
  GatewayChannelRegistryService: {
    id: Symbol.for('zavorth.GatewayChannelRegistryService'),
    description: 'GatewayChannelRegistryService',
  } as ServiceToken<GatewayChannelRegistryService>,
  GatewayChannelRouterService: {
    id: Symbol.for('zavorth.GatewayChannelRouterService'),
    description: 'GatewayChannelRouterService',
  } as ServiceToken<GatewayChannelRouterService>,
  MemoryService: {
    id: Symbol.for('zavorth.MemoryService'),
    description: 'MemoryService',
  } as ServiceToken<MemoryService>,
  ZavorthSessionPlaneService: {
    id: Symbol.for('zavorth.ZavorthSessionPlaneService'),
    description: 'ZavorthSessionPlaneService',
  } as ServiceToken<ZavorthSessionPlaneService>,
  ZavorthMemoryPlaneService: {
    id: Symbol.for('zavorth.ZavorthMemoryPlaneService'),
    description: 'ZavorthMemoryPlaneService',
  } as ServiceToken<ZavorthMemoryPlaneService>,
  ZavorthToolSurfaceService: {
    id: Symbol.for('zavorth.ZavorthToolSurfaceService'),
    description: 'ZavorthToolSurfaceService',
  } as ServiceToken<ZavorthToolSurfaceService>,
  ZavorthGatewayService: {
    id: Symbol.for('zavorth.ZavorthGatewayService'),
    description: 'ZavorthGatewayService',
  } as ServiceToken<ZavorthGatewayService>,
  SelfModificationCommandService: {
    id: Symbol.for('zavorth.SelfModificationCommandService'),
    description: 'SelfModificationCommandService',
  } as ServiceToken<SelfModificationCommandService>,
  SharedSurfaceCommandService: {
    id: Symbol.for('zavorth.SharedSurfaceCommandService'),
    description: 'SharedSurfaceCommandService',
  } as ServiceToken<SharedSurfaceCommandService>,
  InternalSurfaceApiService: {
    id: Symbol.for('zavorth.InternalSurfaceApiService'),
    description: 'InternalSurfaceApiService',
  } as ServiceToken<InternalSurfaceApiService>,
  ActorSqliteStore: {
    id: Symbol.for('zavorth.ActorSqliteStore'),
    description: 'ActorSqliteStore',
  } as ServiceToken<ActorSqliteStore>,
  ActorRegistryService: {
    id: Symbol.for('zavorth.ActorRegistryService'),
    description: 'ActorRegistryService',
  } as ServiceToken<ActorRegistryService>,
  ActorAccessService: {
    id: Symbol.for('zavorth.ActorAccessService'),
    description: 'ActorAccessService',
  } as ServiceToken<ActorAccessService>,
  TriggerPolicyService: {
    id: Symbol.for('zavorth.TriggerPolicyService'),
    description: 'TriggerPolicyService',
  } as ServiceToken<TriggerPolicyService>,
  CouponService: {
    id: Symbol.for('zavorth.CouponService'),
    description: 'CouponService',
  } as ServiceToken<CouponService>,
  ActorAuditService: {
    id: Symbol.for('zavorth.ActorAuditService'),
    description: 'ActorAuditService',
  } as ServiceToken<ActorAuditService>,
  ActorCommandDispatcher: {
    id: Symbol.for('zavorth.ActorCommandDispatcher'),
    description: 'ActorCommandDispatcher',
  } as ServiceToken<ActorCommandDispatcher>,
  CentralChannelRuntime: {
    id: Symbol.for('zavorth.CentralChannelRuntime'),
    description: 'CentralChannelRuntime',
  } as ServiceToken<CentralChannelRuntimeContract>,
  ProofLedger: {
    id: Symbol.for('zavorth.ProofLedger'),
    description: 'ProofLedger',
  } as ServiceToken<ProofLedgerService>,
  SchedulerEngine: {
    id: Symbol.for('zavorth.SchedulerEngine'),
    description: 'SchedulerEngine',
  } as ServiceToken<SchedulerService>,
  AutomationHub: {
    id: Symbol.for('zavorth.AutomationHub'),
    description: 'AutomationHub',
  } as ServiceToken<AutomationHubService>,
  MiddlewareChainService: {
    id: Symbol.for('zavorth.MiddlewareChainService'),
    description: 'MiddlewareChainService',
  } as ServiceToken<ZavorthMiddlewareChainService>,
  PersistentApprovalPolicyService: {
    id: Symbol.for('zavorth.PersistentApprovalPolicyService'),
    description: 'PersistentApprovalPolicyService',
  } as ServiceToken<ZavorthPersistentApprovalPolicyService>,
  DistributedRelayControlService: {
    id: Symbol.for('zavorth.DistributedRelayControlService'),
    description: 'DistributedRelayControlService',
  } as ServiceToken<DistributedRelayControlService>,
  ChatWidgetStreamingService: {
    id: Symbol.for('zavorth.ChatWidgetStreamingService'),
    description: 'ChatWidgetStreamingService',
  } as ServiceToken<ChatWidgetStreamingService>,
  AgentRunRuntimeEventBus: {
    id: Symbol.for('zavorth.AgentRunRuntimeEventBus'),
    description: 'AgentRunRuntimeEventBus',
  } as ServiceToken<AgentRunRuntimeEventBus>,
  IdleCompactionService: {
    id: Symbol.for('zavorth.IdleCompactionService'),
    description: 'IdleCompactionService',
  } as ServiceToken<IdleCompactionService>,
  NestedSessionReporter: {
    id: Symbol.for('zavorth.NestedSessionReporter'),
    description: 'NestedSessionReporter',
  } as ServiceToken<NestedSessionReporter>,
  PrismTemplateCatalog: {
    id: Symbol.for('zavorth.PrismTemplateCatalog'),
    description: 'PrismTemplateCatalog',
  } as ServiceToken<IPrismTemplateRepository>,
  PrismStateService: {
    id: Symbol.for('zavorth.PrismStateService'),
    description: 'PrismStateService',
  } as ServiceToken<IPrismStateService>,
  WidgetStateBridgeService: {
    id: Symbol.for('zavorth.WidgetStateBridgeService'),
    description: 'WidgetStateBridgeService',
  } as ServiceToken<IWidgetStateBridgeService>,
  WidgetRenderService: {
    id: Symbol.for('zavorth.WidgetRenderService'),
    description: 'WidgetStreamRenderService',
  } as ServiceToken<WidgetStreamRenderService>,
  WidgetSandboxPort: {
    id: Symbol.for('zavorth.WidgetSandboxPort'),
    description: 'HtmlWidgetSandboxAdapter',
  } as ServiceToken<IWidgetSandboxPort>,
  ChannelWidgetRenderBridge: {
    id: Symbol.for('zavorth.ChannelWidgetRenderBridge'),
    description: 'ChannelWidgetRenderBridgeService',
  } as ServiceToken<ChannelWidgetRenderBridgeService>,
  WidgetRenderTranscript: {
    id: Symbol.for('zavorth.WidgetRenderTranscript'),
    description: 'WidgetRenderTranscript',
  } as ServiceToken<WidgetRenderTranscript>,
  GenerativeUIReliabilityService: {
    id: Symbol.for('zavorth.GenerativeUIReliabilityService'),
    description: 'GenerativeUIReliabilityService',
  } as ServiceToken<GenerativeUIReliabilityService>,
  PrismUIReliabilityService: {
    id: Symbol.for('zavorth.PrismUIReliabilityService'),
    description: 'PrismUIReliabilityService',
  } as ServiceToken<PrismUIReliabilityService>,
  PrismSpeculativeUiService: {
    id: Symbol.for('zavorth.PrismSpeculativeUiService'),
    description: 'PrismSpeculativeUiService',
  } as ServiceToken<PrismSpeculativeUiService>,
  PrismMorphicSurfaceBridge: {
    id: Symbol.for('zavorth.PrismMorphicSurfaceBridge'),
    description: 'PrismMorphicSurfaceBridge',
  } as ServiceToken<PrismMorphicSurfaceBridge>,
  ZavorthRuntimeStateBusService: {
    id: Symbol.for('zavorth.ZavorthRuntimeStateBusService'),
    description: 'ZavorthRuntimeStateBusService',
  } as ServiceToken<ZavorthRuntimeStateBusService>,
  JitConsentResolver: {
    id: Symbol.for('zavorth.JitConsentResolver'),
    description: 'Model-driven consent resolver for the JIT transaction circuit',
  } as ServiceToken<ZavorthTransactionModelConsentResolver>,
  JitIntentExtractor: {
    id: Symbol.for('zavorth.JitIntentExtractor'),
    description: 'Model-driven intent extractor for the JIT transaction circuit',
  } as ServiceToken<ZavorthTransactionModelIntentExtractor>,
  ExternalAgentTransportAdapterRegistry: {
    id: Symbol.for('zavorth.ExternalAgentTransportAdapterRegistry'),
    description: 'ExternalAgentTransportAdapterRegistry',
  } as ServiceToken<import('../application/external-agents/ExternalAgentTransportAdapterRegistry.js').ExternalAgentTransportAdapterRegistry>,
  ExternalAgentGateway: {
    id: Symbol.for('zavorth.ExternalAgentGateway'),
    description: 'ZavorthExternalAgentGatewayService',
  } as ServiceToken<import('../domain/execution/application/ZavorthExternalAgentGatewayService.js').ZavorthExternalAgentGatewayService>,
  ContentNegotiationInterceptor: {
    id: Symbol.for('zavorth.ContentNegotiationInterceptor'),
    description: 'Canonical LLM pipeline interceptor for content negotiation, streaming document extraction and optimistic rollback',
  } as ServiceToken<import('../domain/providers/application/interceptors/ContentNegotiationInterceptor.js').ContentNegotiationInterceptor>,
  UniversalDocumentExtractionAdapter: {
    id: Symbol.for('zavorth.UniversalDocumentExtractionAdapter'),
    description: 'Universal document extraction adapter with O(1) streaming chunking and tabular normalization',
  } as ServiceToken<import('../domain/ecosystem/infrastructure/adapters/UniversalDocumentExtractionAdapter.js').UniversalDocumentExtractionAdapter>,
  DecisionStore: {
    id: Symbol.for('zavorth.DecisionStore'),
    description: 'Canonical persistent DecisionStorePort (SqliteDecisionStore)',
  } as ServiceToken<import('../domain/decisions/infrastructure/DecisionStore.js').DecisionStorePort>,
  DecisionService: {
    id: Symbol.for('zavorth.DecisionService'),
    description: 'Canonical DecisionService shared across approvals, inquiries, and Value Hub',
  } as ServiceToken<import('../domain/decisions/application/DecisionService.js').DecisionService>,
  TelemetryLedgerService: {
    id: Symbol.for('zavorth.TelemetryLedgerService'),
    description: 'Canonical SQLite TelemetryLedgerService',
  } as ServiceToken<import('../domain/governance/infrastructure/telemetry/TelemetryLedgerService.js').TelemetryLedgerService>,
  ZavorthTelemetryLedgerService: {
    id: Symbol.for('zavorth.ZavorthTelemetryLedgerService'),
    description: 'Observability snapshot service backed by canonical telemetry',
  } as ServiceToken<import('../domain/observability/application/ZavorthTelemetryLedgerService.js').ZavorthTelemetryLedgerService>,
  DesktopBillingBridgeService: {
    id: Symbol.for('zavorth.DesktopBillingBridgeService'),
    description: 'Desktop billing and usage analytics bridge backed by canonical telemetry',
  } as ServiceToken<import('../domain/surface/infrastructure/adapters/desktop-bridge/DesktopBillingBridgeService.js').DesktopBillingBridgeService>,
  ValueHubApprovalIntegrationService: {
    id: Symbol.for('zavorth.ValueHubApprovalIntegrationService'),
    description: 'Value Hub approval integration wired to canonical DecisionService',
  } as ServiceToken<import('../domain/value-hub/chat/ValueHubApprovalIntegrationService.js').ValueHubApprovalIntegrationService>,
  ValueHubStore: {
    id: Symbol.for('zavorth.ValueHubStore'),
    description: 'Canonical persistent SQLite store for Value Hub buckets, virtual cards, and PIX charges',
  } as ServiceToken<import('../domain/value-hub/infrastructure/SqliteValueHubStore.js').SqliteValueHubStore>,
  DisposableVirtualCardService: {
    id: Symbol.for('zavorth.DisposableVirtualCardService'),
    description: 'Canonical DisposableVirtualCardService for single-use masked virtual cards',
  } as ServiceToken<import('../domain/governance/infrastructure/transaction/DisposableVirtualCardService.js').DisposableVirtualCardService>,
  PixMultiSurfaceNegotiator: {
    id: Symbol.for('zavorth.PixMultiSurfaceNegotiator'),
    description: 'Canonical PixMultiSurfaceNegotiator for multi-surface PIX payloads',
  } as ServiceToken<import('../domain/value-hub/chat/PixMultiSurfaceNegotiator.js').PixMultiSurfaceNegotiator>,
  BootOverlayConfig: {
    id: Symbol.for('zavorth.BootOverlayConfig'),
    description: 'Declarative YAML boot overlay parsed from zavorth.yml',
  } as ServiceToken<import('./composition/yamlBootOverlay.js').ZavorthBootOverlay>,
} as const;

const dynamicTokens = new Map<string, ServiceToken<unknown>>();

export function registerDynamicToken<T>(name: string, description?: string): ServiceToken<T> {
  const existing = dynamicTokens.get(name);
  if (existing) {
    return existing as ServiceToken<T>;
  }
  const token: ServiceToken<T> = {
    id: Symbol.for(`zavorth.dynamic.${name}`),
    description: description || (name.startsWith('Dynamic:') ? name : `Dynamic:${name}`),
  };
  dynamicTokens.set(name, token as ServiceToken<unknown>);
  return token;
}

export function isDynamicToken<T>(token: ServiceToken<T>): boolean {
  if (!token || !token.id) return false;
  return Array.from(dynamicTokens.values()).some(
    (t) => t === token || (t.id === token.id && t.description === token.description),
  );
}
