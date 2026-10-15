import type { BotGateway } from '../domain/channels/infrastructure/transports/telegram/BotGateway.js';
import type { DiscordGateway } from '../domain/channels/infrastructure/transports/discord/DiscordGateway.js';
import type { DiscordBridgeGateway } from '../domain/channels/infrastructure/transports/discord/DiscordBridgeGateway.js';
import type { WhatsAppGateway } from '../domain/channels/infrastructure/transports/whatsapp/WhatsAppGateway.js';
import type { CentralChannelRuntimeContract } from '../runtime/channel-core/CentralChannelRuntimeContract.js';
import type { InstagramGateway } from '../gateways/channels/instagram/InstagramGateway.js';
import type { SlackGateway } from '../domain/channels/infrastructure/transports/slack/SlackGateway.js';
import type { SignalGateway } from '../gateways/channels/signal/SignalGateway.js';
import type { IMessageGateway } from '../gateways/channels/imessage/IMessageGateway.js';
import type { TeamsGateway } from '../gateways/channels/teams/TeamsGateway.js';
import type { EmailGateway } from '../gateways/channels/email/EmailGateway.js';
import type { CoreOrchestrator } from '../core/CoreOrchestrator.js';
import type { McpRuntimeService } from '../mcp/McpRuntimeService.js';
import type { TaskManager } from '../orchestrator/TaskManager.js';
import type { AIGatewayProxyService } from '../services/AIGatewayProxyService.js';
import type { AIGatewaySidecarService } from '../services/AIGatewaySidecarService.js';
import type { CapabilityLifecycleService } from '../services/CapabilityLifecycleService.js';
import type { ConfigVersioningService } from '../services/ConfigVersioningService.js';
import type { DiscordBootPolicyService } from '../domain/channels/infrastructure/transports/DiscordBootPolicyService.js';
import type { GatewayChannelRegistryService } from '../domain/channels/infrastructure/gateway/GatewayChannelRegistryService.js';
import type { MaintenanceAutomationService } from '../domain/execution/infrastructure/action/MaintenanceAutomationService.js';
import type { McpCapabilityControlPlaneService } from '../services/McpCapabilityControlPlaneService.js';
import type { PlatformCapabilityService } from '../services/PlatformCapabilityService.js';
import type { ProcessLockService } from '../domain/governance/application/services/ProcessLockService.js';
import type { RuntimeCompositionService } from '../services/RuntimeCompositionService.js';
import type { RuntimeProfileService } from '../domain/execution/infrastructure/scheduler/RuntimeProfileService.js';
import type { SharedSurfaceCommandService } from '../services/SharedSurfaceCommandService.js';
import type { TerminalSidecarService } from '../domain/surface/infrastructure/terminal/TerminalSidecarService.js';
import type { ToolCatalogService } from '../services/tools/ToolCatalogService.js';
import type { SkillCuratorPlaneService } from '../skills/SkillCuratorPlaneService.js';
import type { LogRepository } from '../storage/LogRepository.js';
import type { ZavorthAgentGateway } from '../runtime/agent/index.js';
import type { ContextEngineRuntime } from './bootstrapContextEngine.js';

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

export interface SurfaceGatewayMap {
  telegram: BotGateway;
  discord: DiscordGateway | DiscordBridgeGateway;
  whatsapp: WhatsAppGateway;
  instagram: InstagramGateway;
  slack: SlackGateway;
  signal: SignalGateway;
  imessage: IMessageGateway;
  teams: TeamsGateway;
  email: EmailGateway;
}

export type SurfaceGatewayKey = keyof SurfaceGatewayMap;

export interface BootstrapSurfaceRuntime {
  botGateway: BotGateway;
  coreOrchestrator: CoreOrchestrator;
  sharedSurfaceCommandService: SharedSurfaceCommandService;
  sharedGatewayChannelRegistry: GatewayChannelRegistryService;
  gateways: SurfaceGatewayMap;
  centralChannelRuntime?: CentralChannelRuntimeContract;
}
