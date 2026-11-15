import * as http from 'http';
import type { ChannelMeshActionExecution, ChannelMeshSnapshot } from '../../../../../contracts/channel/ChannelMeshContract.js';
import type { IntegrationInstallDraft } from '../../../../../contracts/core/IntegrationHubContract.js';
import type { PlatformKey } from '../../../../../contracts/core/PlatformContract.js';
import type { ZavorthPackagePublisher } from '../../../../../domain/platform-ecosystem/platform/publish/ZavorthPackagePublisher.js';
import type {
  ChannelSetupAssistantApplyResult,
  ChannelSetupAssistantDoctorResult,
} from '../../../../../domain/channels/application/setup-guidance/ChannelSetupAssistantService.js';
import type { CodexRemoteActionExecution } from '../../../../../contracts/CodexRemoteActionContract.js';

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
  import('../../../../infrastructure/application/ZavorthNaturalSetupControlPlaneService.js').ZavorthNaturalSetupControlPlaneService,
  'buildSnapshot'
>;

// Automation control plane
export interface AutomationControlPlane {
  buildSnapshot: (options?: ControlPlaneSnapshotOptions) => Promise<unknown>;
}

// Automation actions
// Automation actions — mirrors the concrete service contract
export type AutomationActions = Pick<
  import('../../../../../../src/domain/execution/infrastructure/action/ZavorthAutomationActionService.js').ZavorthAutomationActionService,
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

// Codex remote actions (the execute result is the service execution snapshot;
// surface routes overlay their own ok envelope on top of it)
interface CodexRemoteActions {
  execute: (input: CodexRemoteActionInput) => Promise<CodexRemoteActionExecution>;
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
  readSnapshot: () => Promise<unknown>;
}

// Memory plane snapshot
interface MemoryPlaneSnapshot {
  [key: string]: unknown;
}

// Channel mesh catalog port (structural view of the channel mesh service)
interface ChannelMeshCatalogApi {
  buildSnapshot: (options?: { selectedId?: string | null }) => ChannelMeshSnapshot;
}

// Channel mesh action port (contract execution shared with the mutation planner)
interface ChannelMeshActionApi {
  execute: (input: {
    channelId: string;
    actionId: string;
    requestedBy?: string | null;
  }) => Promise<ChannelMeshActionExecution>;
}

// Channel setup assistant session fields consumed by the surface routes
interface ChannelSetupAssistantSessionView {
  channels: unknown;
  selected: { channelId?: string } | null;
}

// Channel setup assistant port (buildSession serves the routes; apply and
// runDoctor serve the natural setup mutation planner passthrough, so they
// declare the full service results the planner persists in its receipts)
interface ChannelSetupAssistantApi {
  buildSession: (input?: {
    channelId?: string | null;
    mode?: string | null;
    intentText?: string | null;
  }) => ChannelSetupAssistantSessionView;
  apply: (input: {
    channelId: string;
    mode?: string | null;
    extraEntries?: Array<{ key: string; value: string }>;
    requestedBy?: string | null;
  }) => Promise<ChannelSetupAssistantApplyResult>;
  runDoctor: (input?: {
    selectedId?: string | null;
    localOnly?: boolean;
  }) => Promise<ChannelSetupAssistantDoctorResult>;
}

// Channel install scaffold modes accepted by the scaffold contract
type ChannelInstallScaffoldMode =
  | 'native'
  | 'bridge'
  | 'local'
  | 'stub'
  | 'cloud-api'
  | 'baileys'
  | 'signal-cli'
  | 'mac-bridge'
  | 'graph-bot'
  | 'meta-messaging'
  | 'local-outbox'
  | 'smtp-imap';

// Channel install report fields consumed by the surface routes
type ChannelInstallReportEntryView = {
  channelId?: string;
  modes?: ChannelInstallScaffoldMode[];
};

type ChannelInstallReportView = {
  channels: ChannelInstallReportEntryView[];
};

// Channel install scaffold port (buildPlanForChannel is optional: the route probes it)
interface ChannelInstallScaffoldApi {
  buildReport: () => ChannelInstallReportView;
  buildPlanForChannel?: (channelId: PlatformKey, mode?: ChannelInstallScaffoldMode | null) => unknown;
  applyScaffold: (input: {
    channelId: PlatformKey;
    mode: ChannelInstallScaffoldMode;
    extraEntries?: Array<{ key: string; value: string }>;
  }) => { report?: unknown };
}

// Channel provider doctor port
interface ChannelProviderDoctorApi {
  run: (options?: { localOnly?: boolean }) => Promise<unknown>;
}

// Gateway channel registry port
interface GatewayChannelRegistryApi {
  getChannel: (id: string) => unknown;
}

// Natural channel setup turn port
interface NaturalChannelSetupTurnApi {
  buildTurn: (input: {
    intentText?: string | null;
    channelId?: string | null;
    mode?: string | null;
    requestedBy?: string | null;
    autoApply?: boolean;
    autoDoctor?: boolean;
    autoTest?: boolean;
    localOnly?: boolean;
    previewOnly?: boolean;
  }) => Promise<{
    channelId?: string | null;
    assistant: ChannelSetupAssistantSessionView;
  }>;
}

// Remote transport catalog port
interface RemoteTransportCatalogApi {
  buildSnapshot: (options?: { selectedId?: string | null }) => { selected: unknown };
}

// Remote transport action port (readHistory is optional: the route probes it)
interface RemoteTransportActionApi {
  execute: (input: {
    transportId: string;
    actionId: string;
    requestedBy?: string | null;
    workspace?: string | null;
  }) => Promise<{ ok: boolean }>;
  readHistory?: (input: { transportId?: string | null; limit?: number | null }) => unknown;
}

// Remote transport doctor port (readLastReport is optional: the route probes it)
interface RemoteTransportDoctorApi {
  run: (input?: { selectedId?: string | null }) => Promise<{ status: unknown }>;
  readLastReport?: (input?: { selectedId?: string | null }) => unknown;
}

// Tool surface port (shared by runtimeToolSurface and toolSurface)
interface ToolSurfaceApi {
  buildSnapshot: (input?: {
    sessionId?: string;
    chatId?: string;
    userId?: string;
    query?: string | null;
    selectedId?: string | null;
  }) => unknown;
}

// Plugin registry port
interface PluginRegistryApi {
  buildSnapshot: (options?: { selectedId?: string | null; query?: string | null }) => unknown;
}

// Plugin action port
interface PluginActionApi {
  execute: (input: {
    pluginId: string;
    actionId: string;
    requestedBy?: string | null;
    workspace?: string | null;
  }) => Promise<unknown>;
}

// Platform registry port
interface PlatformRegistryApi {
  buildSnapshot: (options?: { selectedId?: string | null; query?: string | null }) => unknown;
}

// Platform action port
interface PlatformActionApi {
  execute: (input: {
    entryId: string;
    actionId: string;
    requestedBy?: string | null;
    workspace?: string | null;
  }) => Promise<{ snapshot?: unknown }>;
}

// Platform catalog sync port
interface PlatformCatalogSyncApi {
  sync: () => Promise<{ ok: boolean }>;
}

// Hook plane port
interface HookPlaneApi {
  buildSnapshot: () => unknown;
}

// Hook pipeline port
interface HookPipelineApi {
  buildExecutionPlan: (input: { workspace: string; event: string }) => Promise<unknown>;
  runEvent: (input: { workspace: string; event: string; dryRun?: boolean }) => Promise<{ ok: unknown }>;
  buildSnapshot: (workspace?: string | null) => Promise<unknown>;
}

// Workspace extensions port
interface WorkspaceExtensionsApi {
  buildSnapshot: (options?: { selectedId?: string | null; query?: string | null }) => unknown;
}

// Runtime modes port
interface RuntimeModesApi {
  buildSnapshot: (options?: { live?: boolean }) => unknown;
}

// Security mesh port
interface SecurityMeshApi {
  buildSnapshot: (options?: { live?: boolean }) => unknown;
}

// Trust plane port
interface TrustPlaneApi {
  buildSnapshot: () => unknown;
}

// Trust plane action outcome fields consumed by the surface routes
interface TrustPlaneActionOutcome {
  ok?: unknown;
  status?: unknown;
  snapshot?: unknown;
}

// Trust plane action port (apply and rollback are optional: the route probes them)
interface TrustPlaneActionApi {
  execute: (input: {
    actionId: string;
    profile?: string | null;
    toolName?: string | null;
    defaultPolicy?: string | null;
    sourceId?: string | null;
    mode?: string | null;
    skillNames?: string[] | null;
    requestedBy?: string | null;
    sourceSurface?: string | null;
    approvalScope?: string | null;
  }) => Promise<TrustPlaneActionOutcome>;
  apply?: (input: { planId: string; requestedBy?: string | null }) => Promise<TrustPlaneActionOutcome>;
  rollback?: (input: {
    ledgerId: string;
    requestedBy?: string | null;
    sourceSurface?: string | null;
  }) => Promise<TrustPlaneActionOutcome>;
}

// Team catalog port
interface TeamCatalogApi {
  buildSnapshot: (options?: { workspace?: string | null }) => unknown;
}

// Tenant governance port
interface TenantGovernanceApi {
  buildSnapshot: (options?: { limit?: number }) => unknown;
}

// Tenant governance guided action ids accepted by the governance contract
type TenantGovernanceGuidedActionId =
  | 'inspect-tenant'
  | 'review-teams'
  | 'review-channels'
  | 'review-runtime'
  | 'review-memoryplane'
  | 'review-sessions'
  | 'start-onboarding-review'
  | 'start-tenant-audit';

// Tenant governance action port
interface TenantGovernanceActionApi {
  execute: (input: {
    tenantId: string;
    actionId: TenantGovernanceGuidedActionId;
    workspace?: string | null;
  }) => Promise<{ action?: { status?: unknown } }>;
}

// Agent operating system port
interface AgentOperatingSystemApi {
  buildSnapshot: (options?: { workspace?: string | null }) => unknown;
}

// Agent operating system action port
interface AgentOperatingSystemActionApi {
  execute: (input: {
    actionId: 'start_loop' | 'resume_loop';
    teamId?: string | null;
    objective?: string | null;
    featureId?: string | null;
    workflowRunId?: string | null;
    resumeStageId?: string | null;
    workspace?: string | null;
    runtimeUserId?: string | null;
  }) => Promise<{
    action?: unknown;
    agentOs?: unknown;
    teams?: unknown;
    capabilities?: unknown;
  }>;
}

// Operations action port (positional actionId; status feeds the HTTP status code)
interface OperationsActionApi {
  execute: (actionId: string) => { status: unknown };
}

// ZavorthBridge mobile access port
interface ZavorthBridgeMobileAccessApi {
  status: () => Promise<unknown>;
  guide: () => Promise<unknown>;
  start: (input?: { requestedBy?: string | null; forceRepair?: boolean }) => Promise<{ ok: unknown }>;
  stop: (input?: { requestedBy?: string | null }) => Promise<unknown>;
}

// AIGateway proxy port
interface AIGatewayProxyApi {
  readStatus: () => unknown;
}

// AIGateway compatibility doctor port
interface AIGatewayCompatibilityDoctorApi {
  run: () => Promise<unknown>;
}

// AIGateway upstream sync port
interface AIGatewayUpstreamSyncApi {
  sync: () => Promise<unknown>;
  promote: (options?: { autoRollback?: boolean }) => Promise<unknown>;
  rollback: () => Promise<unknown>;
}

// AIGateway launcher port
interface AIGatewayLauncherApi {
  ensureStarted: () => Promise<unknown>;
}

// Integration hub port
interface IntegrationHubApi {
  buildCatalogSnapshot: (selectedId?: string | null) => unknown;
  buildDraft: (input: {
    requestedId: string;
    requestedBy?: string | null;
    nickname?: string | null;
    selectedMode?: string | null;
    enabledCapabilities?: string[] | null;
    answers?: Record<string, string | string[] | boolean> | null;
    persist?: boolean;
  }) => IntegrationInstallDraft;
  getStoredSecretKeys: (id: string) => unknown;
  executeGuidedAction: (
    integrationId: string,
    actionId: string,
    options?: { requestedBy?: string | null; workspace?: string | null },
  ) => Promise<{ status: unknown }>;
}

// Provider control plane port (profile selection result feeds the provider profile payload)
interface ProviderControlPlaneApi {
  applyProfileSelection: (profileId: string) => {
    profile: { id: string; label: string; summary: string; preferredOrder: string[] };
    selection: {
      replyLabel: unknown;
      selectionKind: unknown;
      effectiveProviderName: unknown;
      modelName?: unknown;
    };
    target: { id: unknown; label: unknown; currentModel?: unknown };
  };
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
  channelMesh?: ChannelMeshCatalogApi;
  channelActions?: ChannelMeshActionApi;
  channelInstall?: ChannelInstallScaffoldApi;
  channelProviderDoctor?: ChannelProviderDoctorApi;
  channelSetupAssistant?: ChannelSetupAssistantApi;
  gatewayChannelRegistry?: GatewayChannelRegistryApi;
  naturalChannelSetupTurn?: NaturalChannelSetupTurnApi;
  remoteTransports?: RemoteTransportCatalogApi;
  remoteTransportActions?: RemoteTransportActionApi;
  remoteTransportDoctor?: RemoteTransportDoctorApi;

  // Tooling and platform services
  runtimeToolSurface?: ToolSurfaceApi;
  toolSurface?: ToolSurfaceApi;
  pluginRegistry?: PluginRegistryApi;
  pluginActions?: PluginActionApi;
  platformRegistry?: PlatformRegistryApi;
  platformActions?: PlatformActionApi;
  platformCatalogSync?: PlatformCatalogSyncApi;
  platformPublisher?: ZavorthPackagePublisher;
  hookPlane?: HookPlaneApi;
  hookPipeline?: HookPipelineApi;
  workspaceExtensions?: WorkspaceExtensionsApi;
  runtimeModes?: RuntimeModesApi;
  securityMesh?: SecurityMeshApi;
  trustPlane?: TrustPlaneApi;
  trustPlaneActions?: TrustPlaneActionApi;
  teamCatalog?: TeamCatalogApi;
  tenantGovernance?: TenantGovernanceApi;
  tenantGovernanceActions?: TenantGovernanceActionApi;
  agentOperatingSystem?: AgentOperatingSystemApi;
  agentOperatingSystemActions?: AgentOperatingSystemActionApi;
  operationsActions?: OperationsActionApi;
  zavorthBridgeMobileAccess?: ZavorthBridgeMobileAccessApi;
  AIGatewayGateway?: AIGatewayProxyApi;
  AIGatewayCompatibilityDoctor?: AIGatewayCompatibilityDoctorApi;
  AIGatewayUpstreamSync?: AIGatewayUpstreamSyncApi;
  AIGatewayGatewayLauncher?: AIGatewayLauncherApi;
  integrationHub?: IntegrationHubApi;
  providerControlPlane?: ProviderControlPlaneApi;
};
