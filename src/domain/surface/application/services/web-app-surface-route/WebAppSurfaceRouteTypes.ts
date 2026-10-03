import * as http from 'http';
import type { ZavorthChannelMeshService } from '../../../../../services/ZavorthChannelMeshService.js';
import type { ZavorthChannelActionService } from '../../../../../services/ZavorthChannelActionService.js';
import type { ChannelSetupAssistantService } from '../../../../../services/ChannelSetupAssistantService.js';
import type { ChannelInstallScaffoldService } from '../../../../../services/ChannelInstallScaffoldService.js';
import type { ChannelProviderDoctorService } from '../../../../../services/ChannelProviderDoctorService.js';
import type { NaturalChannelSetupTurnService } from '../../../../../services/NaturalChannelSetupTurnService.js';
import type { ZavorthRemoteTransportService } from '../../../../../services/ZavorthRemoteTransportService.js';
import type { ZavorthRemoteTransportActionService } from '../../../../../services/ZavorthRemoteTransportActionService.js';
import type { RemoteTransportDoctorService } from '../../../../../services/RemoteTransportDoctorService.js';
import type { ZavorthToolSurfaceService } from '../../../../../services/ZavorthToolSurfaceService.js';
import type { ZavorthPluginRegistryService } from '../../../../../services/ZavorthPluginRegistryService.js';
import type { ZavorthPluginActionService } from '../../../../../services/ZavorthPluginActionService.js';
import type { ZavorthPlatformRegistryService } from '../../../../../services/ZavorthPlatformRegistryService.js';
import type { ZavorthPlatformActionService } from '../../../../../services/ZavorthPlatformActionService.js';
import type { ZavorthPlatformCatalogSyncService } from '../../../../../services/ZavorthPlatformCatalogSyncService.js';
import type { ZavorthPackagePublisher } from '../../../../../platform/publish/ZavorthPackagePublisher.js';
import type { ZavorthHookPlaneService } from '../../../../../services/ZavorthHookPlaneService.js';
import type { ZavorthHookPipelineService } from '../../../../../services/ZavorthHookPipelineService.js';
import type { WorkspaceExtensionRegistryService } from '../../../../../services/WorkspaceExtensionRegistryService.js';
import type { ZavorthRuntimeModesService } from '../../../../../services/ZavorthRuntimeModesService.js';
import type { ZavorthSecurityMeshService } from '../../../../../services/ZavorthSecurityMeshService.js';
import type { ZavorthTrustPlaneService } from '../../../../../services/ZavorthTrustPlaneService.js';
import type { ZavorthTrustPlaneActionService } from '../../../../../services/ZavorthTrustPlaneActionService.js';
import type { ZavorthTeamCatalogService } from '../../../../../services/ZavorthTeamCatalogService.js';
import type { ZavorthTenantGovernanceService } from '../../../../../services/ZavorthTenantGovernanceService.js';
import type { ZavorthTenantGovernanceActionService } from '../../../../../services/ZavorthTenantGovernanceActionService.js';
import type { ZavorthAgentOperatingSystemService } from '../../../../../services/ZavorthAgentOperatingSystemService.js';
import type { ZavorthAgentOperatingSystemActionService } from '../../../../../services/ZavorthAgentOperatingSystemActionService.js';
import type { OperationsActionService } from '../../../../../services/OperationsActionService.js';
import type { ZavorthBridgeMobileAccessService } from '../../../../../services/ZavorthBridgeMobileAccessService.js';
import type { AIGatewayProxyService } from '../../../../../services/AIGatewayProxyService.js';
import type { GatewayCompatibilityDoctorService } from '../../../../../services/GatewayCompatibilityDoctorService.js';
import type { GatewayUpstreamSyncService } from '../../../../../services/GatewayUpstreamSyncService.js';
import type { ZavorthGatewayLauncherService } from '../../../../../services/ZavorthGatewayLauncherService.js';
import type { IntegrationHubService } from '../../../../../services/IntegrationHubService.js';
import type { ProviderControlPlaneService } from '../../../../../services/ProviderControlPlaneService.js';
import type { GatewayChannelRegistryService } from '../../../../../services/GatewayChannelRegistryService.js';

// Gateway snapshot input
interface GatewaySnapshotInput {
  sessionId: string;
  chatId: string;
  userId: string;
}

// Gateway channel router interface
export interface GatewayChannelRouter {
  getChannel: (id: string) => unknown;
  sendToSession: (...args: unknown[]) => Promise<unknown>;
  spawnSession: (...args: unknown[]) => unknown;
}

// Control plane snapshot options
interface ControlPlaneSnapshotOptions {
  selectedId?: string | null;
  query?: string | null;
  recommendFor?: string | null;
  recipeId?: string | null;
  workspace?: string | null;
  sourceSurface?: string | null;
  executor?: string | null;
  workflow?: string | null;
  profile?: string | null;
  limit?: number;
  refresh?: boolean;
  includeSources?: boolean;
  scope?: string | null;
  channelId?: string | null;
  mode?: string | null;
  intentText?: string | null;
  autoApply?: boolean;
  autoDoctor?: boolean;
  autoTest?: boolean;
  localOnly?: boolean;
  sessionId?: string;
  userId?: string | null;
  platform?: string;
  chatId?: string | null;
}

// Skill catalog snapshot
interface SkillCatalogSnapshot {
  selected: unknown;
  selectedRecipe: unknown;
  recipes: Array<{
    skillIds?: string[];
    [key: string]: unknown;
  }>;
  recommendations: unknown;
  summary: unknown;
}

// Skill catalog API
interface SkillCatalogApi {
  buildSnapshot: (options: ControlPlaneSnapshotOptions) => SkillCatalogSnapshot;
}

// Skill library presentation
interface SkillLibraryPresentation {
  buildSnapshot: (options: ControlPlaneSnapshotOptions) => {
    catalog?: SkillCatalogSnapshot;
    actions?: unknown[];
    [key: string]: unknown;
  };
}

// Skill install plan presentation
interface SkillInstallPlanPresentation {
  buildSnapshot: (options: ControlPlaneSnapshotOptions) => {
    focus: unknown;
    steps: unknown;
    actions: unknown;
    [key: string]: unknown;
  };
}

// Skill MCP sidecar
interface SkillMcpSidecar {
  buildSnapshot: (options: ControlPlaneSnapshotOptions) => unknown;
}

// Skill bridge activation
interface SkillBridgeActivation {
  executeCommand: (options: {
    args: string;
    channel: string;
    actorId: string;
  }) => Promise<{
    status: string;
    registry: unknown;
    surfaceActions: unknown;
    [key: string]: unknown;
  }>;
}

// MCP capability control plane
interface McpCapabilityControlPlane {
  buildSnapshot: () => {
    entries?: Array<{
      id?: string;
      [key: string]: unknown;
    }>;
    [key: string]: unknown;
  };
}

// MCP runtime
interface McpRuntime {
  readSnapshot: () => {
    entries?: Array<{
      id?: string;
      [key: string]: unknown;
    }>;
    [key: string]: unknown;
  };
  reloadServer: (serverId: string) => Promise<unknown>;
  stopServer: (serverId: string) => Promise<boolean>;
}

// MCP browser doctor
interface McpBrowserDoctor {
  run: () => Promise<{
    ok: boolean;
    [key: string]: unknown;
  }>;
}

// Product observability
interface ProductObservability {
  buildSnapshot: (options: ControlPlaneSnapshotOptions) => Promise<unknown>;
}

// Eval control plane
interface EvalControlPlane {
  buildSnapshot: (options: ControlPlaneSnapshotOptions) => Promise<unknown>;
}

// QA control plane
export interface QaControlPlane {
  buildSnapshot: (options: ControlPlaneSnapshotOptions) => unknown;
}

// Governance control plane
export interface GovernanceControlPlane {
  buildSnapshot: (options: ControlPlaneSnapshotOptions) => unknown;
}

// Replay learning control plane
export interface ReplayLearningControlPlane {
  buildSnapshot: (options: ControlPlaneSnapshotOptions) => Promise<unknown>;
}

// Ecosystem control plane
export interface EcosystemControlPlane {
  buildSnapshot: (options: ControlPlaneSnapshotOptions) => unknown;
}

// Distributed runtime control plane
export interface DistributedRuntimeControlPlane {
  buildSnapshot: (options: ControlPlaneSnapshotOptions) => Promise<unknown>;
}

// Runtime stability control plane
export interface RuntimeStabilityControlPlane {
  buildSnapshot: () => unknown;
}

// Rollout readiness control plane
export interface RolloutReadinessControlPlane {
  buildSnapshot: (options: ControlPlaneSnapshotOptions) => Promise<unknown>;
}

// Natural setup control plane
export // Natural setup control plane — mirrors the concrete service contract
type NaturalSetupControlPlane = Pick<
  import('../../../../../services/ZavorthNaturalSetupControlPlaneService.js').ZavorthNaturalSetupControlPlaneService,
  'buildSnapshot'
>;

// Automation control plane
export interface AutomationControlPlane {
  buildSnapshot: (options?: ControlPlaneSnapshotOptions) => Promise<unknown>;
}

// Automation actions
// Automation actions — mirrors the concrete service contract
export type AutomationActions = Pick<
  import('../../../../../services/ZavorthAutomationActionService.js').ZavorthAutomationActionService,
  'execute' | 'apply'
>;

// Watch mode control plane
export interface WatchModeControlPlane {
  buildSnapshot: (options?: ControlPlaneSnapshotOptions) => unknown;
}

// Hub control plane
export interface HubControlPlane {
  buildSnapshot: (options?: ControlPlaneSnapshotOptions) => unknown;
}

// Hub actions
export interface HubActions {
  execute: (options: {
    actionId: string;
    requestedBy: string;
    workspace?: string;
    selectedId?: string | null;
    query?: string | null;
    recommendFor?: string | null;
  }) => Promise<{
    ok: boolean;
    hub?: unknown;
    [key: string]: unknown;
  }>;
}

// Codex remote
interface CodexRemote {
  buildSnapshot: (options: {
    runtimeUserId: string;
    selectedSessionId?: string;
  }) => Promise<{
    sessionBroker: {
      sessions: unknown;
      summary: unknown;
      selected: unknown;
    };
    [key: string]: unknown;
  }>;
}

// Codex remote actions
interface CodexRemoteActions {
  execute: (input: CodexRemoteActionInput) => Promise<{
    ok: boolean;
    [key: string]: unknown;
  }>;
}

// Codex remote action input
interface CodexRemoteActionInput {
  actionId: string;
  profileId: string | null;
  profileLabel: string | null;
  profileDescription: string | null;
  codexCliPath: string | null;
  codexHome: string | null;
  prompt: string | null;
  title: string | null;
  sessionId: string | null;
  permissionId: string | null;
  decisionNote: string | null;
  workspaceRoot: string | null;
  runtimeUserId: string;
  sourceSurface: string;
  requireApproval: boolean;
  sessionSpawner: GatewayChannelRouter | null;
}

// Natural setup mutation planner
export interface NaturalSetupMutationPlanner {
  apply: (options: {
    planId: string;
    requestedBy: string;
  }) => Promise<{
    ok: boolean;
    status?: string;
    snapshot?: unknown;
    mutationPlan?: unknown;
    results?: unknown;
    summary?: unknown;
    [key: string]: unknown;
  }>;
  preview: (options: {
    channelId?: string | null;
    mode?: string | null;
    intentText?: string | null;
    doctor?: boolean;
    test?: boolean;
    localOnly?: boolean;
    sourceSurface: string;
  }) => Promise<{
    trustDecision?: unknown;
    [key: string]: unknown;
  }>;
}

// Natural setup mutation planner service constructor

// Capability catalog
interface CapabilityCatalog {
  buildSnapshot: () => unknown;
}

// Operator brief
interface OperatorBrief {
  readSnapshot: () => unknown;
}

// Memory plane snapshot
interface MemoryPlaneSnapshot {
  [key: string]: unknown;
}

// WebAppSurfaceRouteDeps with proper types
export type WebAppSurfaceRouteDeps = {
  // Core functions
  writeJson: (res: http.ServerResponse, body: unknown, statusCode?: number) => void;
  readJsonBody: (req: http.IncomingMessage) => Promise<Record<string, unknown>>;
  resolveSessionId: (url: URL) => string;
  buildMemoryPlaneSnapshot: (sessionId: string) => Promise<MemoryPlaneSnapshot>;

  // Runtime and realtime
  runtime: { webUserId?: string | null } | null;
  realtime: { createSession: () => string; getChatId: (sessionId: string) => string | null } | null;

  // Gateway services
  runtimeGateway: {
    buildHydratedSnapshot: (input: GatewaySnapshotInput) => Promise<Record<string, unknown>>;
    buildDomainSummarySnapshot?: () => unknown;
    buildDomainSnapshot?: () => unknown;
  } | null;
  // eslint-disable-next-line @typescript-eslint/ban-types
  gateway: {
    buildHydratedSnapshot: (input: GatewaySnapshotInput) => Promise<Record<string, unknown>>;
    buildDomainSummarySnapshot?: () => unknown;
    buildDomainSnapshot?: () => unknown;
  } | null;
  gatewayRuntime?: {
    buildCanonicalSnapshot: (input: GatewaySnapshotInput) => Promise<unknown>;
  } | null;
  gatewayChannelRouter: GatewayChannelRouter | null;

  // Skill services
  skillCatalogApi?: SkillCatalogApi;
  skillLibraryPresentation?: SkillLibraryPresentation;
  skillInstallPlanPresentation?: SkillInstallPlanPresentation;
  skillMcpSidecar?: SkillMcpSidecar;
  skillBridgeActivation?: SkillBridgeActivation;

  // MCP services
  mcpCapabilityControlPlane?: McpCapabilityControlPlane;
  mcpRuntime?: McpRuntime;
  mcpBrowserDoctor?: McpBrowserDoctor;

  // Control planes
  productObservability?: ProductObservability;
  evalControlPlane?: EvalControlPlane;
  qaControlPlane?: QaControlPlane;
  governanceControlPlane?: GovernanceControlPlane;
  replayLearningControlPlane?: ReplayLearningControlPlane;
  ecosystemControlPlane?: EcosystemControlPlane;
  distributedRuntimeControlPlane?: DistributedRuntimeControlPlane;
  runtimeStabilityControlPlane?: RuntimeStabilityControlPlane;
  rolloutReadinessControlPlane?: RolloutReadinessControlPlane;
  naturalSetupControlPlane?: NaturalSetupControlPlane;
  automationControlPlane?: AutomationControlPlane;
  watchModeControlPlane?: WatchModeControlPlane;
  hubControlPlane?: HubControlPlane;

  // Action services
  automationActions?: AutomationActions;
  hubActions?: HubActions;
  codexRemote?: CodexRemote;
  codexRemoteActions?: CodexRemoteActions;

  // Other services
  naturalSetupMutationPlanner?: NaturalSetupMutationPlanner;
  capabilityCatalog?: CapabilityCatalog;
  operatorBrief?: OperatorBrief;
  workspaceRoot?: string;

  // Channel and transport services
  channelMesh?: ZavorthChannelMeshService;
  channelActions?: ZavorthChannelActionService;
  channelInstall?: ChannelInstallScaffoldService;
  channelProviderDoctor?: ChannelProviderDoctorService;
  channelSetupAssistant?: ChannelSetupAssistantService;
  gatewayChannelRegistry?: GatewayChannelRegistryService;
  naturalChannelSetupTurn?: NaturalChannelSetupTurnService;
  remoteTransports?: ZavorthRemoteTransportService;
  remoteTransportActions?: ZavorthRemoteTransportActionService;
  remoteTransportDoctor?: RemoteTransportDoctorService;

  // Tooling and platform services
  runtimeToolSurface?: ZavorthToolSurfaceService;
  toolSurface?: ZavorthToolSurfaceService;
  pluginRegistry?: ZavorthPluginRegistryService;
  pluginActions?: ZavorthPluginActionService;
  platformRegistry?: ZavorthPlatformRegistryService;
  platformActions?: ZavorthPlatformActionService;
  platformCatalogSync?: ZavorthPlatformCatalogSyncService;
  platformPublisher?: ZavorthPackagePublisher;
  hookPlane?: ZavorthHookPlaneService;
  hookPipeline?: ZavorthHookPipelineService;
  workspaceExtensions?: WorkspaceExtensionRegistryService;
  runtimeModes?: ZavorthRuntimeModesService;
  securityMesh?: ZavorthSecurityMeshService;
  trustPlane?: ZavorthTrustPlaneService;
  trustPlaneActions?: ZavorthTrustPlaneActionService;
  teamCatalog?: ZavorthTeamCatalogService;
  tenantGovernance?: ZavorthTenantGovernanceService;
  tenantGovernanceActions?: ZavorthTenantGovernanceActionService;
  agentOperatingSystem?: ZavorthAgentOperatingSystemService;
  agentOperatingSystemActions?: ZavorthAgentOperatingSystemActionService;
  operationsActions?: OperationsActionService;
  zavorthBridgeMobileAccess?: ZavorthBridgeMobileAccessService;
  AIGatewayGateway?: AIGatewayProxyService;
  AIGatewayCompatibilityDoctor?: GatewayCompatibilityDoctorService;
  AIGatewayUpstreamSync?: GatewayUpstreamSyncService;
  AIGatewayGatewayLauncher?: ZavorthGatewayLauncherService;
  integrationHub?: IntegrationHubService;
  providerControlPlane?: ProviderControlPlaneService;
};
