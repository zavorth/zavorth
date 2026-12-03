import fs from 'node:fs';
import path from 'node:path';

import {
  ZAVORTH_CAPABILITY_ATLAS_CONTRACT_VERSION,
  type ZavorthCapabilityAtlasCategory,
  type ZavorthCapabilityAtlasEntry,
  type ZavorthCapabilityAtlasSnapshot,
  type ZavorthCapabilityAtlasStatus,
  type ZavorthCapabilityAtlasSurface,
  type ZavorthRuntimeCapabilityEntry,
  type ZavorthRuntimeCapabilityReadiness,
} from '../../../contracts/capability/ZavorthCapabilityAtlasContract.js';
import type { RuntimeReadinessResult } from '../../../contracts/runtime/RuntimeCapabilityDescriptor.js';
import {
  defaultChannelGatewayRegistry,
  type ChannelGatewayRegistry,
  type SurfacePlatformDescriptor,
} from '../../channels/infrastructure/gateway/ChannelGatewayRegistry.js';
import type { ZavorthProviderActivationRoute } from '../../providers/application/services/ZavorthProviderActivationService.js';
import type {
  RuntimeCapabilityStateRecord,
} from '../../governance/infrastructure/lifecycle/RuntimeCapabilityStateTracker.js';
import type {
  ZavorthRuntimeCapabilityLiveState,
} from '../../../contracts/capability/ZavorthCapabilityAtlasContract.js';
import { CHANNEL_IDS } from '../../channels/catalog/ChannelIdentifiers.js';

type AtlasDefinition = Omit<ZavorthCapabilityAtlasEntry, 'status' | 'statusReason' | 'missing'>;

export type ZavorthCapabilityAtlasRuntime = {
  projectRoot?: string | null;
  now?: () => Date;
  existsSync?: typeof fs.existsSync;
  env?: Record<string, string | undefined>;
  channelDescriptorRegistry?: Pick<ChannelGatewayRegistry, 'listPlatformDescriptors'>;
  providerActivationRoutes?: readonly ZavorthProviderActivationRoute[] | null;
  capabilityStates?: readonly RuntimeCapabilityStateRecord[] | null;
};

export type ZavorthCapabilityAtlasInput = {
  query?: string | null;
  category?: ZavorthCapabilityAtlasCategory | null;
  limit?: number | null;
};

const CATEGORY_ORDER: ZavorthCapabilityAtlasCategory[] = [
  'agent-core',
  'memory',
  'voice',
  'channels',
  'providers',
  'skills',
  'automation',
  'execution',
  'interfaces',
  'extensions',
  'governance',
];

export class ZavorthCapabilityAtlasService {
  private readonly projectRoot: string;
  private readonly now: () => Date;
  private readonly existsSyncImpl: typeof fs.existsSync;
  private readonly env: Record<string, string | undefined>;
  private readonly channelDescriptorRegistry: Pick<ChannelGatewayRegistry, 'listPlatformDescriptors'>;
  private readonly providerActivationRoutes: readonly ZavorthProviderActivationRoute[];
  private readonly capabilityStates: Map<string, RuntimeCapabilityStateRecord>;

  public constructor(runtime: ZavorthCapabilityAtlasRuntime = {}) {
    this.projectRoot = path.resolve(runtime.projectRoot || process.cwd());
    this.now = runtime.now || (() => new Date());
    this.existsSyncImpl = runtime.existsSync || fs.existsSync;
    this.env = runtime.env || process.env;
    this.channelDescriptorRegistry = runtime.channelDescriptorRegistry || defaultChannelGatewayRegistry;
    this.providerActivationRoutes = runtime.providerActivationRoutes ?? [];
    this.capabilityStates = new Map(
      (runtime.capabilityStates ?? []).map((record) => [record.capabilityId, record]),
    );
  }

  public buildSnapshot(input: ZavorthCapabilityAtlasInput = {}): ZavorthCapabilityAtlasSnapshot {
    const entries = this.filterEntries(this.buildEntries(), input);
    const ready = entries.filter((entry) => entry.status === 'ready').length;
    const partial = entries.filter((entry) => entry.status === 'partial').length;
    const missing = entries.filter((entry) => entry.status === 'missing').length;
    const status: ZavorthCapabilityAtlasStatus = missing > 0
      ? 'partial'
      : partial > 0
        ? 'partial'
        : 'ready';
    const categories = Object.fromEntries(CATEGORY_ORDER.map((category) => [
      category,
      entries.filter((entry) => entry.category === category).length,
    ])) as Record<ZavorthCapabilityAtlasCategory, number>;
    return {
      contractVersion: ZAVORTH_CAPABILITY_ATLAS_CONTRACT_VERSION,
      generatedAt: this.now().toISOString(),
      surface: 'capability-atlas',
      projectRoot: this.projectRoot,
      status,
      summary: {
        total: entries.length,
        ready,
        partial,
        missing,
        llmVisible: entries.filter((entry) => entry.surfaces.llm).length,
        actionHarnessBacked: entries.filter((entry) => entry.surfaces.actionHarness).length,
        cliVisible: entries.filter((entry) => entry.surfaces.cli).length,
        zavorthControlVisible: entries.filter((entry) => entry.surfaces.zavorthControl).length,
        tuiVisible: entries.filter((entry) => entry.surfaces.tui).length,
      },
      categories,
      entries,
      runtimeCapabilities: this.buildRuntimeCapabilities(),
      llmContextBlock: this.buildLlmContextBlock(entries),
      commands: {
        status: 'zavorth atlas',
        json: 'npm run zavorth:capability-atlas:json --silent',
        lookup: 'zavorth atlas --query "<capability>"',
        actionLookup: 'zavorth actions lookup capability atlas',
      },
      safety: {
        readOnlyInventory: true,
        noSecretsSerialized: true,
        missingMeansNotDiscoverableNotAbsent: true,
        actionHarnessRemainsSourceForMutation: true,
      },
    };
  }

  public renderText(snapshot = this.buildSnapshot()): string {
    const lines = [
      'Zavorth Capability Atlas',
      '',
      `status=${snapshot.status}`,
      `capabilities=${snapshot.summary.total} ready=${snapshot.summary.ready} partial=${snapshot.summary.partial} missing=${snapshot.summary.missing}`,
      `visible: llm=${snapshot.summary.llmVisible} actions=${snapshot.summary.actionHarnessBacked} cli=${snapshot.summary.cliVisible} zavorthControl=${snapshot.summary.zavorthControlVisible} tui=${snapshot.summary.tuiVisible}`,
      '',
    ];
    for (const entry of snapshot.entries) {
      lines.push(`${entry.status.toUpperCase()} ${entry.id} - ${entry.title}`);
      lines.push(`  ${entry.description}`);
      lines.push(`  use: ${entry.dailyUse}`);
      if (entry.commands.length) lines.push(`  command: ${entry.commands[0]}`);
      if (entry.actionIds.length) lines.push(`  action: ${entry.actionIds.join(', ')}`);
      if (entry.missing.length) lines.push(`  missing: ${entry.missing.join(', ')}`);
      lines.push('');
    }
    lines.push('Runtime capability spine (live boot view):');
    for (const capability of snapshot.runtimeCapabilities) {
      lines.push(
        `  ${capability.id}: readiness=${capability.readiness.status}` +
          `${capability.readiness.mode ? `/${capability.readiness.mode}` : ''}` +
          `${capability.readiness.fixCommand ? `; activate: ${capability.readiness.fixCommand}` : ''}`,
      );
    }
    lines.push('');
    return lines.join('\n');
  }

  public buildLlmContextBlock(entries = this.buildEntries()): string {
    const visible = entries
      .filter((entry) => entry.status !== 'missing')
      .slice(0, 18);
    return [
      'Capability Atlas (canonical Zavorth ability map; read-only inventory):',
      ...visible.map((entry) =>
        `- ${entry.shortName}: ${entry.dailyUse} [${entry.status}; surfaces=${surfaceList(entry.surfaces).join('/') || 'internal'}; actions=${entry.actionIds.join(',') || 'none'}].`,
      ),
      ...this.buildRuntimeSpineContextLines(),
      '- Discovery rule: when a user asks what Zavorth can do, use the Capability Atlas before guessing from filenames.',
      '- Execution rule: Atlas explains abilities; mutations still go through Action Harness preview/apply/receipts.',
    ].join('\n');
  }

  private buildRuntimeSpineContextLines(): string[] {
    const capabilities = this.buildRuntimeCapabilities();
    const lines = ['Runtime capability spine (derived from the live registry; not hand-maintained):'];
    for (const capability of capabilities) {
      if (capability.category !== 'channels') {
        continue;
      }
      const mode = capability.readiness.mode ? `/${capability.readiness.mode}` : '';
      const reason = capability.readiness.reason ? ` (${capability.readiness.reason})` : '';
      const activation = capability.readiness.fixCommand ? `; activate: ${capability.readiness.fixCommand}` : '';
      const live = capability.runtimeState ? `; runtime=${capability.runtimeState.state}` : '';
      lines.push(
        `- ${capability.id} [${capability.category}; ${capability.riskPosture}; ${capability.isPublicSurface ? 'public' : 'local'}]: readiness=${capability.readiness.status}${mode}${reason}${activation}${live}.`,
      );
    }
    const providers = capabilities.filter((capability) => capability.category === 'providers');
    if (providers.length > 0) {
      const ready = providers.filter((capability) => capability.readiness.status === 'pass');
      const actionable = providers.filter((capability) => capability.readiness.status !== 'pass');
      lines.push(
        `- providers: ${ready.length} execution-ready (${ready.map((capability) => capability.id).join(', ') || 'none'}).`,
      );
      for (const capability of actionable) {
        const reason = capability.readiness.reason ? ` (${capability.readiness.reason})` : '';
        const activation = capability.readiness.fixCommand ? `; prove with: ${capability.readiness.fixCommand}` : '';
        lines.push(`- ${capability.id} [providers; external-gated]: readiness=${capability.readiness.status}${reason}${activation}.`);
      }
    }
    return lines;
  }

  public buildRuntimeCapabilities(): ZavorthRuntimeCapabilityEntry[] {
    return [
      ...this.channelDescriptorRegistry.listPlatformDescriptors().map((descriptor): ZavorthRuntimeCapabilityEntry => ({
        id: descriptor.id,
        label: descriptor.label,
        category: descriptor.category,
        riskPosture: descriptor.riskPosture ?? 'safe-read',
        isPublicSurface: descriptor.isPublicSurface,
        bootProgressStage: descriptor.boot?.progressStage,
        readiness: this.resolveSyncReadiness(descriptor),
        runtimeState: this.liveStateFor(descriptor.id),
      })),
      ...this.providerActivationRoutes.map((route): ZavorthRuntimeCapabilityEntry => ({
        id: route.id,
        label: route.label,
        category: 'providers',
        riskPosture: 'external-gated',
        isPublicSurface: false,
        readiness: {
          status: route.status === 'ready' ? 'pass' : route.status === 'attention' ? 'warn' : 'fail',
          mode: route.status === 'ready' ? 'live' : route.status === 'attention' ? 'degraded' : 'unavailable',
          reason: route.status === 'ready'
            ? `execution route ready (${route.modelCount} models: ${route.modalities.join('/') || 'unspecified'})`
            : route.status === 'attention' ? route.setupAction : route.connectorAction || route.setupAction,
          fixCommand: route.liveProofCommand || null,
        },
        runtimeState: this.liveStateFor(route.id),
      })),
    ];
  }

  private liveStateFor(capabilityId: string): ZavorthRuntimeCapabilityLiveState | undefined {
    const record = this.capabilityStates.get(capabilityId);
    if (!record) {
      return undefined;
    }
    return { state: record.state, detail: record.detail, recordedAt: record.recordedAt };
  }

  private resolveSyncReadiness(descriptor: SurfacePlatformDescriptor): ZavorthRuntimeCapabilityReadiness {
    let result: unknown;
    try {
      result = descriptor.probeReadiness(this.env);
    } catch (error: unknown) {
      return {
        status: 'warn',
        reason: `readiness probe failed: ${error instanceof Error ? error.message : String(error)}`,
        fixCommand: 'zavorth channels atlas',
      };
    }
    if (result && typeof (result as { then?: unknown }).then === 'function') {
      return {
        status: 'warn',
        reason: 'readiness probe is async; consult the channel atlas for live status',
        fixCommand: 'zavorth channels atlas',
      };
    }
    const readiness = result as RuntimeReadinessResult;
    return {
      status: readiness.status,
      mode: readiness.mode,
      reason: readiness.reason,
      fixCommand: readiness.fixCommand ?? null,
    };
  }

  private buildEntries(): ZavorthCapabilityAtlasEntry[] {
    return definitions().map((definition) => this.materialize(definition));
  }

  private materialize(definition: AtlasDefinition): ZavorthCapabilityAtlasEntry {
    const missing = [
      ...definition.keyFiles.filter((file) => !this.existsSyncImpl(path.join(this.projectRoot, file))),
      ...definition.docs.filter((file) => !this.existsSyncImpl(path.join(this.projectRoot, file))),
    ];
    const requiredFilesMissing = definition.keyFiles.filter((file) => !this.existsSyncImpl(path.join(this.projectRoot, file)));
    const status: ZavorthCapabilityAtlasStatus = requiredFilesMissing.length === 0
      ? missing.length === 0
        ? 'ready'
        : 'partial'
      : requiredFilesMissing.length < definition.keyFiles.length ? 'partial'
        : 'missing';
    return {
      ...definition,
      status,
      statusReason: status === 'ready'
        ? 'Core files and public discovery surfaces are present.'
        : status === 'partial'
          ? 'Core implementation exists, but at least one discovery surface or supporting file is missing.'
          : 'Atlas could not find the core implementation files in this workspace.',
      missing,
    };
  }

  private filterEntries(
    entries: ZavorthCapabilityAtlasEntry[],
    input: ZavorthCapabilityAtlasInput,
  ): ZavorthCapabilityAtlasEntry[] {
    const query = normalize(input.query);
    const limit = positive(input.limit) || 200;
    return entries
      .filter((entry) => !input.category || entry.category === input.category)
      .filter((entry) => !query || queryMatches(searchable(entry), query))
      .sort((left, right) =>
        CATEGORY_ORDER.indexOf(left.category) - CATEGORY_ORDER.indexOf(right.category)
        || left.title.localeCompare(right.title),
      )
      .slice(0, limit);
  }
}

function definitions(): AtlasDefinition[] {
  return [
    entry('action-harness', 'Action Harness', 'Actions', 'agent-core',
      'Central gateway for natural requests, lookup, preview, apply and receipts.',
      'Turn natural configuration/runtime requests into governed first-class actions.',
      ['actions', 'zavorth_action', 'action gateway', 'natural action harness'],
      ['action.schema.lookup', 'action.preview', 'action.apply', 'action.receipts'],
      ['zavorth actions lookup "<request>"'],
      ['src/runtime/actions/ZavorthActionGateway.ts', 'src/runtime/actions/ZavorthActionCatalog.ts'],
      ['docs/operations.md'],
      surfaces({ llm: true, actionHarness: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'approval-gated'),
    entry('agent-kernel', 'Agent Kernel Snapshot', 'Kernel', 'agent-core',
      'Canonical runtime snapshot for profile, provider, channels, intent, autonomy and performance memory.',
      'Tell the LLM what this installation can do before it routes a request.',
      ['kernel', 'passport', 'capability passport', 'runtime snapshot'],
      ['config.status'],
      ['npm run zavorth:agent-kernel:json --silent'],
      ['src/services/ZavorthAgentKernelSnapshotService.ts', 'src/contracts/ZavorthAgentKernelSnapshotContract.ts'],
      ['docs/runtime-readiness.md'],
      surfaces({ llm: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'safe-read'),
    entry('capability-atlas', 'Capability Atlas', 'Atlas', 'agent-core',
      'Canonical inventory of Zavorth abilities, aliases, surfaces, actions and discovery status.',
      'Answer what Zavorth can do without relying on scattered repo search.',
      ['atlas', 'capability atlas', 'ability map', 'what can zavorth do'],
      ['capabilities.atlas'],
      ['zavorth atlas', 'npm run zavorth:capability-atlas:json --silent'],
      ['src/services/ZavorthCapabilityAtlasService.ts', 'src/contracts/ZavorthCapabilityAtlasContract.ts'],
      ['docs/capability-atlas.md'],
      surfaces({ llm: true, actionHarness: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'safe-read'),
    entry('mnemos', 'Mnemos Memory', 'Mnemos', 'memory',
      'local memory, recall, FTS, lifecycle hooks, forget/correct/promote and procedural candidates.',
      'Recall prior context, search memory and manage facts through reversible contracts.',
      ['mnemos', 'memory', 'recall', 'forget', 'procedural memory'],
      ['memory.search', 'mnemos.session_recall', 'memory.forget'],
      ['zavorth mnemos query "<text>"', 'npm run mnemos:query:json --silent'],
      ['src/services/ZavorthMnemosQueryService.ts', 'src/services/ZavorthMnemosFtsIndexService.ts', 'src/services/ZavorthMnemosLifecycleHookService.ts'],
      ['docs/mnemos-memory-os.md'],
      surfaces({ llm: true, actionHarness: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'approval-gated'),
    entry('echo', 'Echo Voice', 'Echo', 'voice',
      'Voice, wake privacy session state and local-first capture controls.',
      'Arm or inspect voice/wake state without keeping raw audio by default.',
      ['echo', 'voice', 'wake word', 'microphone', 'speech'],
      ['echo.wake.status'],
      ['zavorth echo wake status'],
      ['src/services/ZavorthEchoService.ts', 'src/services/EchoVoiceService.ts', 'src/services/VoiceWakeRuntimeService.ts'],
      ['docs/experience-core.md'],
      surfaces({ llm: true, actionHarness: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'external-gated'),
    entry('nexus', 'Nexus', 'Nexus', 'agent-core',
      'Facade for connected runtime areas and graph-like operator navigation.',
      'Find connected runtime areas when work spans memory, tools, channels and nodes.',
      ['nexus', 'graph', 'mesh', 'runtime nexus'],
      [],
      ['zavorth nexus'],
      ['src/services/NexusFacadeService.ts'],
      ['docs/overview.md'],
      surfaces({ llm: true, cli: true, zavorthControl: true, tui: false, docs: true }),
      'safe-read'),
    entry('provider-mesh', 'Provider Mesh', 'Providers', 'providers',
      'Provider catalog, activation, model capabilities, live canaries and route readiness.',
      'Select, doctor and use configured model routes across text, tool, image, audio and compatible gateways.',
      ['providers', 'models', 'llm routes', 'model catalog'],
      ['providers.status', 'providers.xai.doctor', 'providers.xai.search'],
      ['zavorth providers doctor', 'npm run zavorth:provider-activation:json --silent'],
      ['src/services/ZavorthProviderActivationService.ts', 'src/services/ZavorthProviderReadinessMatrixService.ts', 'src/domain/providers/catalog/zavorthProviderCapabilityInventory.ts'],
      ['docs/provider-mesh.md'],
      surfaces({ llm: true, actionHarness: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'external-gated'),
    entry('provider-capability-matrix', 'Provider Capability Matrix', 'Provider Matrix', 'providers',
      'Canonical map of provider ids, modalities, route level, credential state, doctor commands and live canaries.',
      'Understand every Zavorth provider route without guessing from one folder or confusing catalog entries with live proof.',
      ['provider matrix', 'provider capability matrix', 'image providers', 'video providers', 'audio providers', 'llm providers'],
      ['providers.status'],
      ['npm run zavorth:provider-capability-matrix:json --silent', 'zavorth providers matrix --query "<provider>"'],
      ['src/services/ZavorthProviderCapabilityMatrixService.ts', 'src/contracts/ZavorthProviderCapabilityMatrixContract.ts'],
      ['docs/capabilities.md'],
      surfaces({ llm: true, actionHarness: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'safe-read'),
    entry('channel-mesh', 'Channel Mesh', 'Channels', 'channels',
      'Governed inbound/outbound channels with normalized intents, policies, progress and receipts.',
      'Receive requests from channels and send approved replies without bypassing policy.',
      ['channels', CHANNEL_IDS.telegram, CHANNEL_IDS.discord, 'slack', 'whatsapp', 'email', 'channel mesh'],
      ['channels.readiness', 'channels.progress.status', 'channels.progress.publish'],
      ['zavorth channels doctor', 'npm run zavorth:channel-live-canary:json --silent'],
      ['src/services/ZavorthChannelMeshService.ts', 'src/services/GatewayRuntimeChannelAdapters.ts', 'src/services/ChannelProgressSurfaceService.ts'],
      ['docs/channel-mesh.md'],
      surfaces({ llm: true, actionHarness: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'external-gated'),
    entry('channel-capability-atlas', 'Channel Capability Atlas', 'Channel Atlas', 'channels',
      'Canonical map of core channels and long-tail native configurable channels.',
      'See which channels are native, which need token/webhook/bridge, and which explicit command proves readiness.',
      ['channel atlas', 'channel capability atlas', 'long-tail channels', 'remote channels', 'telegram feishu weixin'],
      ['channels.readiness'],
      ['npm run zavorth:channel-capability-atlas:json --silent', 'zavorth channels atlas --query "<channel>"'],
      ['src/services/ZavorthChannelCapabilityAtlasService.ts', 'src/contracts/ZavorthChannelCapabilityAtlasContract.ts'],
      ['docs/capabilities.md'],
      surfaces({ llm: true, actionHarness: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'safe-read'),
    entry('skill-curator', 'Skill Curator Plane', 'Curator', 'skills',
      'Skill lifecycle, telemetry, archive/restore, pin, rollback and optional review loop.',
      'Let Zavorth organize and improve local skills with quiet reversible maintenance.',
      ['skills', 'curator', 'skill curation', 'skill lifecycle'],
      ['skills.governance.status', 'skills.governance.set'],
      ['zavorth skills status', 'npm run zavorth:skills-curator-plane:check --silent'],
      ['src/domain/ecosystem/skills/SkillCuratorPlaneService.ts', 'src/domain/ecosystem/skills/CanonicalSkillLoader.ts', 'src/domain/ecosystem/skills/UniversalSkillIntakeService.ts'],
      ['docs/capabilities-and-plugins.md'],
      surfaces({ llm: true, actionHarness: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'approval-gated'),
    entry('task-goal-plane', 'Task And Goal Plane', 'Tasks/Goals', 'automation',
      'Persistent tasks, background work, task board, goal loop, daemon and worker continuation.',
      'Queue work, run background continuations and keep long objectives visible.',
      ['tasks', 'background', 'goals', 'goal loop', 'daemon'],
      ['tasks.status', 'background.run', 'goals.status', 'goals.loop.step', 'goals.loop.worker'],
      ['zavorth tasks list', 'zavorth goals status'],
      ['src/services/TaskPlaneService.ts', 'src/services/GoalLoopService.ts', 'src/services/GoalLoopDaemonService.ts', 'src/services/GoalLoopWorkerService.ts'],
      ['docs/operations.md'],
      surfaces({ llm: true, actionHarness: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'approval-gated'),
    entry('swarm-scale-plane', 'Swarm Scale Plane', 'Swarm', 'automation',
      'Dynamic workload assessment, massive subagent planning, ledger and reducer boundaries.',
      'Escalate large tasks into many scoped workers when complexity/cost/risk justify it.',
      ['swarm', 'subagents', 'scale plane', 'massive work'],
      [],
      ['zavorth swarm plan', 'npm run zavorth:swarm-scale-plane:json --silent'],
      ['src/domain/execution/infrastructure/SwarmScalePlaneService.ts', 'src/domain/execution/application/SwarmScalePlaneRuntimeService.ts', 'src/domain/execution/infrastructure/agent/SwarmWorkloadAssessmentService.ts'],
      ['docs/operations.md'],
      surfaces({ llm: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'approval-gated'),
    entry('sandbox-control-plane', 'Sandbox Control Plane', 'Sandbox', 'execution',
      'local/process/Docker/WSL/remote sandbox readiness, limits, policies and receipts.',
      'Preview or run risky commands through the strongest available execution boundary.',
      ['sandbox', 'execution', 'docker', 'wsl', 'safe run'],
      ['sandbox.status'],
      ['zavorth sandbox doctor'],
      ['src/services/ZavorthSandboxControlPlaneService.ts', 'src/services/SandboxExecutionReceiptService.ts', 'src/services/ZavorthSandboxActionService.ts'],
      ['docs/execution.md'],
      surfaces({ llm: true, actionHarness: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'sandboxed'),
    entry('runtime-tui', 'Runtime TUI', 'TUI', 'interfaces',
      'Daily terminal surface for chat, approvals, tasks, memory, providers, channels, voice, sandbox and logs.',
      'Use Zavorth from the terminal with a compact operational zavorthControl.',
      ['tui', 'terminal ui', 'hud', 'daily terminal'],
      [],
      ['zavorth tui --json --once'],
      ['src/presentation/cli//hud/ZavorthCliRuntimeTuiProjection.ts', 'src/presentation/cli//hud/ZavorthCliRuntimeTuiRenderer.ts'],
      ['docs/zavorth-cli.md'],
      surfaces({ llm: true, cli: true, zavorthControl: false, tui: true, docs: true }),
      'safe-read'),
    entry('integration-connectors', 'Integration Connector Mesh', 'Connectors', 'extensions',
      'Composio, Nango, n8n, Pipedream, Zapier and Workato readiness, doctor and governed execution.',
      'Connect external tool brokers and run their workflows only through preview, policy and receipts.',
      ['composio', 'nango', 'n8n', 'zapier', 'pipedream', 'workato', 'connectors'],
      ['integration.connectors.status', 'integration.connectors.doctor', 'integration.connectors.execute'],
      ['npm run zavorth:integration-connectors:json --silent'],
      ['src/services/IntegrationConnectorMeshService.ts', 'src/contracts/IntegrationConnectorMeshContract.ts'],
      ['docs/capability-plugins.md'],
      surfaces({ llm: true, actionHarness: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'external-gated'),
    entry('satellite-companion', 'Satellite Companion', 'Satellite', 'interfaces',
      'local/PWA companion for approvals, readiness, pairing and mobile-style operator decisions.',
      'Review approval cards and readiness away from the main zavorthControl without direct execution.',
      ['satellite', 'companion', 'approval companion', 'pwa'],
      [],
      ['zavorth satellite status', 'npm run zavorth:satellite-approval-companion:json --silent'],
      ['src/services/ZavorthSatelliteApprovalCompanionService.ts', 'src/services/SatellitePwaRouteService.ts'],
      ['docs/node-mesh-live-native.md'],
      surfaces({ llm: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'approval-gated'),
    entry('operational-state-db', 'Operational StateDB', 'StateDB', 'governance',
      'Unified local state for sessions, turns, events, receipts, tasks, goals and searchable continuity.',
      'Persist operational memory and audit trails behind long-running agent work.',
      ['state db', 'operational state', 'sqlite', 'receipts'],
      ['state.status'],
      ['zavorth state status'],
      ['src/services/ZavorthOperationalStateDbService.ts'],
      ['docs/operations.md'],
      surfaces({ llm: true, actionHarness: true, cli: true, zavorthControl: false, tui: true, docs: true }),
      'safe-read'),
    entry('transaction-approval-plane', 'Transaction And Approval Plane', 'Approvals', 'governance',
      'Preview, approval, receipt and rollback boundaries for risky changes and external effects.',
      'Keep dangerous work visible and reversible instead of asking for every harmless background step.',
      ['approvals', 'receipts', 'transaction plane', 'mutation gate'],
      ['approvals.status'],
      ['zavorth approvals status'],
      ['src/services/ZavorthMutationPlaneService.ts', 'src/services/ZavorthPersistentApprovalPolicyService.ts', 'src/contracts/ZavorthTransactionApprovalContract.ts'],
      ['docs/effect-boundary.md'],
      surfaces({ llm: true, actionHarness: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'approval-gated'),
    entry('codebase-graph', 'AST Codebase Scope & Call Graph', 'CodeGraph', 'automation',
      'Symbol definitions, interfaces, cross-file caller dependencies, and breaking contract impact analysis.',
      'Analyze caller impact before modifying functions, classes, or shared interfaces.',
      ['codebase graph', 'ast graph', 'call graph', 'symbol index', 'impact analysis'],
      ['graph.impact', 'graph.symbols'],
      ['/graph <symbol>', 'zavorth graph query "<symbol>"'],
      ['src/domain/memory/graph/ZavorthCodebaseGraphService.ts', 'src/domain/ecosystem/tools/ZavorthCodebaseGraphTool.ts'],
      ['docs/overview.md'],
      surfaces({ llm: true, actionHarness: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'safe-read'),
    entry('auto-repair-plane', 'Closed-Loop Auto-Repair Orchestrator', 'AutoRepair', 'automation',
      'Autonomous diagnosis, surgical patch application, pre-commit test validation, and automatic rollback recovery.',
      'Automatically resolve test failures and compiler diagnostics through verified surgical rollback cycles.',
      ['auto repair', 'self repair', 'patch validation', 'rollback recovery'],
      ['repair.orchestrate'],
      ['/repair <file>', 'zavorth repair file "<path>"'],
      ['src/domain/governance/infrastructure/self-modification/ZavorthAutoRepairOrchestratorService.ts', 'src/domain/ecosystem/tools/ZavorthAutoRepairTool.ts', 'src/domain/workspace/snapshot/ZavorthSnapshotRollbackService.ts'],
      ['docs/operations.md'],
      surfaces({ llm: true, actionHarness: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'approval-gated'),
    entry('session-continuum', 'Session Continuum & Trajectory Compaction', 'Continuum', 'agent-core',
      'Transactional session snapshotting, instant resumption of long-running missions, and 70% trajectory token compaction.',
      'Pause and resume multi-hour subagent workflows without token waste or loss of reasoning continuity.',
      ['session continuum', 'trajectory compression', 'session restore', 'token saver'],
      ['session.save', 'session.restore'],
      ['zavorth session status', '/compress'],
      ['src/domain/sessions/session/ZavorthSessionContinuumService.ts', 'src/infrastructure/compression/ZavorthTrajectoryCompressorService.ts', 'src/domain/ecosystem/tools/ZavorthTrajectoryCompressorTool.ts'],
      ['docs/overview.md'],
      surfaces({ llm: true, actionHarness: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'safe-read'),
    entry('speculative-review-engine', 'Speculative Code Review & Diff Inspector', 'DiffReview', 'governance',
      'Pre-commit risk evaluation, credential leak detection, public API signature protection, and terminal diff paging.',
      'Audit changes for breaking contracts or security vulnerabilities before code touches disk.',
      ['speculative review', 'diff inspector', 'security audit', 'credential leak check'],
      ['review.diff'],
      ['/diff', 'zavorth diff review'],
      ['src/domain/governance/review/ZavorthSpeculativeReviewEngine.ts', 'src/domain/execution/diff/ZavorthDiffPagerService.ts'],
      ['docs/effect-boundary.md'],
      surfaces({ llm: true, actionHarness: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'safe-read'),
    entry('universal-tool-emulation', 'Universal Emulated Tool Calling & JSON Repair', 'ToolEmulation', 'providers',
      'Dynamic dual-track tool execution and deterministic balanced bracket JSON repair for any LLM model without native API support.',
      'Enable models without function calling APIs to autonomously invoke all Zavorth tools reliably.',
      ['tool emulation', 'universal tools', 'json repair', 'dual track llm'],
      ['tools.emulate'],
      ['zavorth tools status'],
      ['src/services/llm/emulation/ZavorthUniversalToolCallingAdapterService.ts', 'src/services/llm/repair/ZavorthJsonSchemaRepairService.ts'],
      ['docs/capabilities.md'],
      surfaces({ llm: true, actionHarness: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'safe-read'),
    entry('autonomy-benchmark-harness', 'Autonomy Benchmark & SWE-Bench Suite', 'Benchmark', 'governance',
      'Autonomous problem-solving benchmark runner with circular LRU rolling buffer and zero repository pollution.',
      'Measure the agent autonomy score, token cost, and self-repair pass rate across standardized scenarios.',
      ['benchmark', 'autonomy score', 'swe bench', 'evaluation harness'],
      ['benchmark.run'],
      ['/benchmark', 'zavorth benchmark run'],
      ['src/domain/governance/benchmark/ZavorthAutonomyHarnessService.ts', 'src/domain/ecosystem/tools/ZavorthBenchmarkTool.ts'],
      ['docs/operations.md'],
      surfaces({ llm: true, actionHarness: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'safe-read'),
    entry('surface-matrix-plane', 'Agnostic Multi-Surface Matrix Adapter', 'SurfaceMatrix', 'interfaces',
      'Decoupled projections for Swarm Kanban, Unicode Diagrams, Diffs, and Power Telemetry across CLI, Web, and Gateways.',
      'View and manage agent workflows consistently across terminal, browser, and chat platforms.',
      ['surface matrix', 'multi surface', 'kanban matrix', 'diagrams', 'telemetry'],
      ['surface.project'],
      ['/kanban', '/diagram', '/power'],
      ['src/domain/surface/application/services/surface//ZavorthSurfaceMatrixAdapterService.ts', 'src/domain/workspace/kanban/ZavorthKanbanBoardService.ts', 'src/domain/ecosystem/tools/KanbanTool.ts'],
      ['docs/zavorth-cli.md'],
      surfaces({ llm: true, actionHarness: true, cli: true, zavorthControl: true, tui: true, docs: true }),
      'safe-read'),
  ];
}

function entry(
  id: string,
  title: string,
  shortName: string,
  category: ZavorthCapabilityAtlasCategory,
  description: string,
  dailyUse: string,
  aliases: string[],
  actionIds: string[],
  commands: string[],
  keyFiles: string[],
  docs: string[],
  surfacesValue: ZavorthCapabilityAtlasSurface,
  riskPosture: AtlasDefinition['riskPosture'],
): AtlasDefinition {
  return {
    id,
    title,
    shortName,
    category,
    description,
    dailyUse,
    aliases,
    actionIds,
    commands,
    keyFiles,
    docs,
    surfaces: surfacesValue,
    riskPosture,
  };
}

function surfaces(input: Partial<ZavorthCapabilityAtlasSurface>): ZavorthCapabilityAtlasSurface {
  return {
    llm: false,
    actionHarness: false,
    cli: false,
    zavorthControl: false,
    tui: false,
    docs: false,
    ...input,
  };
}

function surfaceList(surfacesValue: ZavorthCapabilityAtlasSurface): string[] {
  return Object.entries(surfacesValue)
    .filter(([, visible]) => visible)
    .map(([surface]) => surface);
}

function searchable(entry: ZavorthCapabilityAtlasEntry): string {
  return normalize([
    entry.id,
    entry.title,
    entry.shortName,
    entry.category,
    entry.description,
    entry.dailyUse,
    ...entry.aliases,
    ...entry.actionIds,
    ...entry.commands,
  ].join(' '));
}

function normalize(value: unknown): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function queryMatches(haystack: string, query: string): boolean {
  if (haystack.includes(query)) return true;
  const tokens = query.split(/\s+/u).filter(Boolean);
  return tokens.length > 0 && tokens.every((token) => haystack.includes(token));
}

function positive(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : null;
}
