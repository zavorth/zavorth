import type { IBotGateway, ISurfaceGateway } from '../domain/channels/domain/contracts/IBotGateway.js';
import type { CentralChannelRuntimeContract } from '../domain/channels/infrastructure/channel-core/CentralChannelRuntimeContract.js';
import type { CoreOrchestrator } from '../shared/runtime/core/CoreOrchestrator.js';
import type { McpRuntimeService } from '../domain/ecosystem/mcp/McpRuntimeService.js';
import type { TaskManager } from '../domain/execution/orchestrator/TaskManager.js';
import type { AIGatewayProxyService } from '../domain/gateway/application/AIGatewayProxyService.js';
import type { AIGatewaySidecarService } from '../domain/gateway/application/AIGatewaySidecarService.js';
import type { CapabilityLifecycleService } from '../domain/ecosystem/application/CapabilityLifecycleService.js';
import type { ConfigVersioningService } from '../domain/infrastructure/application/ConfigVersioningService.js';
import type { DiscordBootPolicyService } from '../domain/channels/infrastructure/plugins/discord/DiscordBootPolicyService.js';
import type { GatewayChannelRegistryService } from '../domain/channels/infrastructure/gateway/GatewayChannelRegistryService.js';
import type { MaintenanceAutomationService } from '../domain/execution/infrastructure/action/MaintenanceAutomationService.js';
import type { McpCapabilityControlPlaneService } from '../domain/ecosystem/application/McpCapabilityControlPlaneService.js';
import type { PlatformCapabilityService } from '../domain/ecosystem/application/PlatformCapabilityService.js';
import type { ProcessLockService } from '../domain/governance/application/services/ProcessLockService.js';
import type { RuntimeCompositionService } from '../domain/infrastructure/application/RuntimeCompositionService.js';
import type { RuntimeProfileService } from '../domain/execution/infrastructure/scheduler/RuntimeProfileService.js';
import type { SharedSurfaceCommandService } from '../domain/workspace/application/SharedSurfaceCommandService.js';
import type { TerminalSidecarService } from '../domain/surface/infrastructure/terminal/TerminalSidecarService.js';
import type { ToolCatalogService } from '../domain/ecosystem/tools/tools/ToolCatalogService.js';
import type { SkillCuratorPlaneService } from '../domain/ecosystem/skills/SkillCuratorPlaneService.js';
import type { LogRepository } from '../shared/infrastructure/storage/LogRepository.js';
import type { ZavorthAgentGateway } from '../domain/execution/infrastructure/agent/index.js';
import type { ContextEngineRuntime } from './bootstrapContextEngine.js';
import type { MeetingPluginOsHost } from '../domain/meeting/MeetingRuntimeContract.js';
import { CHANNEL_IDS } from '../domain/channels/catalog/ChannelIdentifiers.js';

export interface BootstrapSupervisor {
  readonly supervisedIpcEnabled: boolean;
  updateProgress(stage: string): void;
  markBootReady(): void;
  clear(): void;
  isHttpHealthy(url: string): Promise<boolean>;
}

export interface BootstrapPreflight {
  platformCapabilityService: PlatformCapabilityService;
  capabilities: ReturnType<PlatformCapabilityService['getCapabilities']>;
  summary: ReturnType<PlatformCapabilityService['getSummary']>;
  discordBootPolicy: DiscordBootPolicyService;
}

export interface BootstrapFoundation extends BootstrapPreflight, ContextEngineRuntime {
  processLock: ProcessLockService;
  logRepo: LogRepository;
  taskManager: TaskManager;
  runtimeProfileService: RuntimeProfileService;
  capabilityLifecycleService: CapabilityLifecycleService;
  configVersioningService: ConfigVersioningService;
  maintenanceAutomation: MaintenanceAutomationService;
  skillCuratorPlaneService: SkillCuratorPlaneService;
  stopRuntimeMaintenance(): void;
  runtimeComposition: RuntimeCompositionService;
  toolRuntime: ReturnType<RuntimeCompositionService['getToolRuntime']>;
  pluginOs?: MeetingPluginOsHost | null;
  runtimeToolCatalogService: Pick<ToolCatalogService, 'listTools'>;
  agentGateway: ZavorthAgentGateway;
  mcpRuntime: McpRuntimeService;
  mcpCapabilityControlPlaneService: McpCapabilityControlPlaneService;
}

export interface BootstrapRuntimeServices {
  aiGatewaySidecar: AIGatewaySidecarService;
  aiGatewayGateway: AIGatewayProxyService;
  terminalSidecar: TerminalSidecarService;
  sysMonitor: {
    stopHeartbeat(): void;
  };
}

/**
 * Agnostic surface gateway map: keyed by channel id, typed by structural
 * contracts. Concrete channel classes are never imported here, which keeps
 * deleting any transport folder compile-safe across the repository.
 */
export type SurfaceGatewayKey =
  | typeof CHANNEL_IDS.telegram
  | typeof CHANNEL_IDS.discord
  | 'whatsapp'
  | 'instagram'
  | 'slack'
  | 'signal'
  | 'imessage'
  | 'teams'
  | 'email'
  | (string & {});

export type SurfaceGatewayMap = { [gatewayKey: string]: IBotGateway | ISurfaceGateway };

export interface BootstrapSurfaceRuntime {
  botGateway: IBotGateway;
  coreOrchestrator: CoreOrchestrator;
  sharedSurfaceCommandService: SharedSurfaceCommandService;
  sharedGatewayChannelRegistry: GatewayChannelRegistryService;
  gateways: SurfaceGatewayMap;
  centralChannelRuntime?: CentralChannelRuntimeContract;
}
