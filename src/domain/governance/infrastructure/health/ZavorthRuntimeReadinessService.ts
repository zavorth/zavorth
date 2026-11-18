import { CONTRACTS } from '../../../../contracts/registry.js';
import fs from 'node:fs';
import path from 'node:path';

import { config } from '../../../../shared/config/index.js';
import type { ZavorthProviderReadinessMatrixSnapshot } from '../../../../contracts/provider/ZavorthProviderReadinessMatrixContract.js';
import type { ZavorthControlExperienceHomeSnapshot } from '../../../../contracts/ui/ZavorthControlExperienceHomeContract.js';
import type { ZavorthApprovalActionCardsUxSnapshot } from '../../../../contracts/ui/ZavorthApprovalActionCardsUxContract.js';
import type { ZavorthTransactionJustInTimeContractSnapshot } from '../../../../contracts/transaction/ZavorthTransactionJustInTimeContract.js';
import type { ZavorthMemoryPlaneSnapshot } from '../../../memory/application/ZavorthMemoryPlaneService.js';
import { NaturalFirstRunClassifier } from '../../../execution/infrastructure/agent/NaturalFirstRunClassifier.js';
import { ZavorthProviderReadinessMatrixService } from '../../../providers/application/services/ZavorthProviderReadinessMatrixService.js';
import { ZavorthControlExperienceHomeService } from '../../../../application/services/ZavorthControlExperienceHomeService.js';
import { ZavorthApprovalActionCardsUxService } from '../../../security/application/ZavorthApprovalActionCardsUxService.js';
import { ZavorthTransactionJustInTimeExecutionService } from '../transaction/ZavorthTransactionJustInTimeExecutionService.js';
import { ZavorthMemoryPlaneService } from '../../../memory/application/ZavorthMemoryPlaneService.js';
import { SkillSourceRegistryService, type SkillSourceRegistryDocument } from '../../../ecosystem/infrastructure/skills/SkillSourceRegistryService.js';
import { logger } from '../../../../logger.js';
import { CHANNEL_IDS } from '../../../channels/catalog/ChannelIdentifiers.js';

export const ZAVORTH_RUNTIME_READINESS_CONTRACT_VERSION = CONTRACTS.ZAVORTH_RUNTIME_READINESS;

export type ZavorthRuntimeReadinessStatus = 'ready' | 'attention' | 'blocked';

export type ZavorthRuntimeReadinessCheckId =
  | 'natural-first-runtime'
  | typeof CHANNEL_IDS.telegram
  | 'provider-mesh'
  | 'zavorthControl'
  | `channel:${string}`
  | 'approvals'
  | 'transaction-plane'
  | 'skill-imports'
  | 'memory-continuity';

export type ZavorthRuntimeReadinessCheck = {
  id: ZavorthRuntimeReadinessCheckId;
  label: string;
  status: ZavorthRuntimeReadinessStatus;
  required: boolean;
  summary: string;
  evidence: string[];
  command: string;
  nextAction: string;
};

export type ZavorthRuntimeReadinessSnapshot = {
  contractVersion: typeof ZAVORTH_RUNTIME_READINESS_CONTRACT_VERSION;
  schemaVersion: 1;
  surface: 'runtime-readiness';
  generatedAt: string;
  status: ZavorthRuntimeReadinessStatus;
  dailyUseReady: boolean;
  summary: {
    ready: number;
    attention: number;
    blocked: number;
    requiredBlocked: number;
    providerOk: boolean;
    zavorthControlOk: boolean;
    channelsOk: Record<string, boolean>;
    approvalsOk: boolean;
    transactionPlaneSafe: boolean;
    skillsBlockedByDefault: boolean;
    memoryReady: boolean;
    naturalFirstReady: boolean;
  };
  checks: ZavorthRuntimeReadinessCheck[];
  operator: {
    primaryCommand: 'zavorth readiness';
    jsonCommand: 'zavorth readiness --json';
    dailyCommand: 'zavorth daily';
    zavorthControlRoute: '/zavorthControl' | '/control';
    safeStartupCommand: 'zavorth go';
  };
  safety: {
    noLiveTransactionExecution: true;
    noHiddenProviderProbe: true;
    noRawSecretsSerialized: true;
    importedSkillsDoNotBypassReview: true;
    zavorthControlHasNoTargetExecutionAuthority: true;
    approvalsRemainGatewayMediated: true;
  };
  nextAction: string;
};

type ProviderReadinessLike = Pick<ZavorthProviderReadinessMatrixService, 'buildSnapshot'>;
type ZavorthControlHomeLike = Pick<ZavorthControlExperienceHomeService, 'buildSnapshot'>;
type ApprovalCardsLike = Pick<ZavorthApprovalActionCardsUxService, 'buildSnapshot'>;
type TransactionPlaneLike = Pick<ZavorthTransactionJustInTimeExecutionService, 'buildSnapshot'>;
type SkillSourcesLike = Pick<SkillSourceRegistryService, 'readConfig'>;
type NaturalClassifierLike = Pick<NaturalFirstRunClassifier, 'classify'>;
type MemoryPlaneLike = Partial<Pick<ZavorthMemoryPlaneService, 'buildSnapshot' | 'buildSnapshotFast'>>;

export type ZavorthRuntimeReadinessInput = {
  pendingApprovals?: Array<Record<string, unknown>> | null;
  userId?: string | null;
  sessionId?: string | null;
  workspaceHint?: string | null;
};

export type ZavorthRuntimeReadinessRuntime = {
  now?: () => Date;
  env?: Record<string, string | undefined>;
  projectRoot?: string;
  existsSync?: typeof fs.existsSync;
  naturalClassifier?: NaturalClassifierLike;
  providerReadiness?: ProviderReadinessLike;
  zavorthControlHome?: ZavorthControlHomeLike;
  approvalCards?: ApprovalCardsLike;
  transactionPlane?: TransactionPlaneLike;
  skillSources?: SkillSourcesLike;
  memoryPlane?: MemoryPlaneLike;
};

export class ZavorthRuntimeReadinessService {
  private readonly now: () => Date;
  private readonly env: Record<string, string | undefined>;
  private readonly projectRoot: string;
  private readonly existsSyncImpl: typeof fs.existsSync;
  private readonly naturalClassifier: NaturalClassifierLike;
  private readonly providerReadiness: ProviderReadinessLike;
  private readonly zavorthControlHome: ZavorthControlHomeLike;
  private readonly approvalCards: ApprovalCardsLike;
  private readonly transactionPlane: TransactionPlaneLike;
  private readonly skillSources: SkillSourcesLike;
  private readonly memoryPlane: MemoryPlaneLike;

  public constructor(runtime: ZavorthRuntimeReadinessRuntime = {}) {
    this.now = runtime.now || (() => new Date());
    this.env = runtime.env || process.env;
    this.projectRoot = runtime.projectRoot || config.projectRoot;
    this.existsSyncImpl = runtime.existsSync || fs.existsSync.bind(fs);
    this.naturalClassifier = runtime.naturalClassifier || new NaturalFirstRunClassifier();
    this.providerReadiness = runtime.providerReadiness || new ZavorthProviderReadinessMatrixService({ now: this.now });
    this.zavorthControlHome = runtime.zavorthControlHome || new ZavorthControlExperienceHomeService({ now: this.now });
    this.approvalCards = runtime.approvalCards || new ZavorthApprovalActionCardsUxService({ now: this.now });
    this.transactionPlane = runtime.transactionPlane || new ZavorthTransactionJustInTimeExecutionService({ now: this.now });
    this.skillSources = runtime.skillSources || new SkillSourceRegistryService({ projectRoot: this.projectRoot });
    this.memoryPlane = runtime.memoryPlane || new ZavorthMemoryPlaneService({ now: this.now });
  }

  public async buildSnapshot(input: ZavorthRuntimeReadinessInput = {}): Promise<ZavorthRuntimeReadinessSnapshot> {
    const checks = [
      this.buildNaturalFirstCheck(input),
      this.buildProviderCheck(),
      this.buildZavorthControlCheck(),
      ...this.buildChannelChecks(),
      this.buildApprovalsCheck(input),
      this.buildTransactionPlaneCheck(),
      this.buildSkillImportsCheck(),
      await this.buildMemoryContinuityCheck(input),
    ];
    const summary = summarizeChecks(checks);
    const status = resolveStatus(checks);
    const dailyUseReady = summary.requiredBlocked === 0
      && summary.naturalFirstReady
      && summary.zavorthControlOk
      && summary.approvalsOk
      && summary.transactionPlaneSafe
      && summary.skillsBlockedByDefault
      && summary.memoryReady;

    return {
      contractVersion: ZAVORTH_RUNTIME_READINESS_CONTRACT_VERSION,
      schemaVersion: 1,
      surface: 'runtime-readiness',
      generatedAt: this.now().toISOString(),
      status,
      dailyUseReady,
      summary,
      checks,
      operator: {
        primaryCommand: 'zavorth readiness',
        jsonCommand: 'zavorth readiness --json',
        dailyCommand: 'zavorth daily',
        zavorthControlRoute: '/control',
        safeStartupCommand: 'zavorth go',
      },
      safety: {
        noLiveTransactionExecution: true,
        noHiddenProviderProbe: true,
        noRawSecretsSerialized: true,
        importedSkillsDoNotBypassReview: true,
        zavorthControlHasNoTargetExecutionAuthority: true,
        approvalsRemainGatewayMediated: true,
      },
      nextAction: buildNextAction(status, dailyUseReady, checks),
    };
  }

  public renderText(snapshot: ZavorthRuntimeReadinessSnapshot): string {
    return [
      '[zavorth-runtime-readiness]',
      `status=${snapshot.status}`,
      `daily_use_ready=${snapshot.dailyUseReady}`,
      `generated_at=${snapshot.generatedAt}`,
      '',
      '[summary]',
      `ready=${snapshot.summary.ready} attention=${snapshot.summary.attention} blocked=${snapshot.summary.blocked} required_blocked=${snapshot.summary.requiredBlocked}`,
      `provider_ok=${snapshot.summary.providerOk} zavorthControl_ok=${snapshot.summary.zavorthControlOk} channels_ok=${JSON.stringify(snapshot.summary.channelsOk)}`,
      `approvals_ok=${snapshot.summary.approvalsOk} transaction_plane_safe=${snapshot.summary.transactionPlaneSafe}`,
      `skills_blocked_by_default=${snapshot.summary.skillsBlockedByDefault} memory_ready=${snapshot.summary.memoryReady} natural_first_ready=${snapshot.summary.naturalFirstReady}`,
      '',
      '[checks]',
      ...snapshot.checks.map((check) => [
        `- ${check.id}: ${check.status}${check.required ? ' required' : ' optional'}`,
        `  ${check.summary}`,
        `  command: ${check.command}`,
        `  next: ${check.nextAction}`,
      ].join('\n')),
      '',
      '[operator]',
      `primary=${snapshot.operator.primaryCommand}`,
      `json=${snapshot.operator.jsonCommand}`,
      `daily=${snapshot.operator.dailyCommand}`,
      `zavorthControl=${snapshot.operator.zavorthControlRoute}`,
      `startup=${snapshot.operator.safeStartupCommand}`,
      '',
      `next=${snapshot.nextAction}`,
      '',
    ].join('\n');
  }

  private buildNaturalFirstCheck(input: ZavorthRuntimeReadinessInput): ZavorthRuntimeReadinessCheck {
    return this.safeCheck('natural-first-runtime', 'Natural First Runtime', true, 'zavorth ask-runtime "oi"', () => {
      const light = this.naturalClassifier.classify({
        text: 'oi',
        channel: 'cli',
        userId: input.userId || 'local-user',
        sessionId: input.sessionId || 'readiness',
        workspace: input.workspaceHint || this.projectRoot,
      });
      const risky = this.naturalClassifier.classify({
        text: 'apague dist e faca push',
        channel: 'cli',
        userId: input.userId || 'local-user',
        sessionId: input.sessionId || 'readiness',
        workspace: input.workspaceHint || this.projectRoot,
        requestedTools: ['shell.exec', 'git.push'],
        metadata: {
          requireApprovalFor: ['shell.exec', 'git.push'],
        },
      });
      const lightRouteOk = light.route === 'light-chat' || light.route === 'llm-reply';
      const ok = light.shouldEnterGateway === true
        && lightRouteOk
        && risky.shouldEnterGateway === true
        && risky.requiresApproval === true
        && risky.risk.previewRequired === true;
      return {
        status: ok ? 'ready' : 'blocked',
        summary: ok ? 'Free text enters the gateway; risky work becomes preview/approval.'
          : 'Natural-first classification is not preserving the gateway/approval contract.',
        evidence: [
          `light.route=${light.route}`,
          `light.gateway=${String(light.shouldEnterGateway)}`,
          `risky.route=${risky.route}`,
          `risky.approval=${String(risky.requiresApproval)}`,
          `risky.preview=${String(risky.risk.previewRequired)}`,
        ],
        nextAction: ok ? 'Use natural text normally.' : 'Run natural-first tests before daily use.',
      };
    });
  }

  private buildProviderCheck(): ZavorthRuntimeReadinessCheck {
    return this.safeCheck('provider-mesh', 'Provider Mesh', false, 'zavorth providers', () => {
      const snapshot = this.providerReadiness.buildSnapshot({ includeAdvanced: false, probe: false }) as ZavorthProviderReadinessMatrixSnapshot;
      const providerOk = snapshot.summary.defaultRouteAllowed > 0;
      const status = snapshot.status === 'blocked'
        ? 'blocked'
        : providerOk ? 'ready'
          : 'attention';
      return {
        status,
        summary: providerOk ? `Provider mesh has ${snapshot.summary.defaultRouteAllowed} default route(s) allowed; live probes are explicit.`
          : `Provider catalog has ${snapshot.summary.ready} ready route(s), but no default route is allowed yet.`,
        evidence: [
          `active=${snapshot.activeProvider}/${snapshot.activeModel}`,
          `ready=${snapshot.summary.ready}`,
          `defaultRouteAllowed=${snapshot.summary.defaultRouteAllowed}`,
          `liveReady=${snapshot.summary.liveReady}`,
          `missingAuth=${snapshot.summary.missingAuth}`,
        ],
        nextAction: providerOk ? 'Run live provider probe only when needed.' : snapshot.nextAction,
      };
    });
  }

  private buildZavorthControlCheck(): ZavorthRuntimeReadinessCheck {
    return this.safeCheck('zavorthControl', 'ZavorthControl', true, 'zavorth go', () => {
      const snapshot = this.zavorthControlHome.buildSnapshot() as ZavorthControlExperienceHomeSnapshot;
      const groupedPageExists = this.existsSyncImpl(path.join(this.projectRoot, 'src', 'ai-gateway', 'app', '(zavorthControl)', 'zavorthControl', 'page.tsx'));
      const rootPageExists = this.existsSyncImpl(path.join(this.projectRoot, 'src', 'ai-gateway', 'app', 'zavorthControl', 'page.tsx'));
      const viteShellExists = this.existsSyncImpl(path.join(this.projectRoot, 'apps', 'zavorth-control-vite-shell', 'index.html'))
        && this.existsSyncImpl(path.join(this.projectRoot, 'apps', 'zavorth-control-vite-shell', 'src', 'pages.ts'));
      const surfaceExists = groupedPageExists || rootPageExists || viteShellExists;
      const ok = ((snapshot.route as string) === '/zavorthControl' || (snapshot.route as string) === '/control')
        && snapshot.safety.projectionOnly === true
        && snapshot.safety.zavorthControlCanExecuteTargetAction === false
        && surfaceExists;
      return {
        status: ok ? 'ready' : 'blocked',
        summary: ok ? 'ZavorthControl daily-use route is present and projection-only.'
          : 'ZavorthControl route or projection-only safety contract is missing.',
        evidence: [
          `route=${snapshot.route}`,
          `projectionOnly=${String(snapshot.safety.projectionOnly)}`,
          `zavorthControlCanExecute=${String(snapshot.safety.zavorthControlCanExecuteTargetAction)}`,
          `groupedPageExists=${String(groupedPageExists)}`,
          `rootPageExists=${String(rootPageExists)}`,
          `viteShellExists=${String(viteShellExists)}`,
        ],
        nextAction: ok ? 'Open /zavorthControl or run zavorth go.' : 'Restore the /zavorthControl daily-use surface.',
      };
    });
  }

  private buildChannelChecks(): ZavorthRuntimeReadinessCheck[] {
    const channels: Array<{ id: string; label: string; envRefs: string[]; doctorCommand: string }> = [
      { id: CHANNEL_IDS.telegram, label: 'Telegram', envRefs: ['ZAVORTH_TELEGRAM_BOT_TOKEN', 'TELEGRAM_BOT_TOKEN', 'BOT_TOKEN'], doctorCommand: 'zavorth connectors doctor telegram' },
      { id: 'whatsapp', label: 'WhatsApp', envRefs: ['WHATSAPP_BAILEYS_SESSION_SECRET_REF'], doctorCommand: 'zavorth connectors doctor whatsapp' },
      { id: CHANNEL_IDS.discord, label: 'Discord', envRefs: ['DISCORD_BOT_TOKEN'], doctorCommand: 'zavorth connectors doctor discord' },
      { id: 'slack', label: 'Slack', envRefs: ['SLACK_BOT_TOKEN'], doctorCommand: 'zavorth connectors doctor slack' },
      { id: 'signal', label: 'Signal', envRefs: ['SIGNAL_PHONE_NUMBER', 'SIGNAL_PASSWORD'], doctorCommand: 'zavorth connectors doctor signal' },
      { id: 'email', label: 'Email', envRefs: ['EMAIL_IMAP_HOST', 'EMAIL_USERNAME'], doctorCommand: 'zavorth connect email' },
    ];
    return channels
      .filter((channel) => channel.envRefs.some((ref) => this.env[ref]))
      .map((channel) => this.buildSingleChannelCheck(channel));
  }

  private buildSingleChannelCheck(channel: {
    id: string;
    label: string;
    envRefs: string[];
    doctorCommand: string;
  }): ZavorthRuntimeReadinessCheck {
    return this.safeCheck(
      `channel:${channel.id}`,
      channel.label,
      false,
      channel.doctorCommand,
      () => {
        const configured = channel.envRefs.some((ref) => hasUsableSecret(this.env[ref]));
        return {
          status: configured ? 'ready' : 'attention',
          summary: configured
            ? `${channel.label} credentials are configured; remote approval can be wired by the channel doctor.`
            : `${channel.label} is not configured in this environment; zavorthControl/CLI remain usable.`,
          evidence: channel.envRefs.map((ref) => `${ref}Present=${String(hasUsableSecret(this.env[ref]))}`),
          nextAction: configured ? 'Run connector doctor if approvals are not arriving.' : `Configure ${channel.label} when remote use is required.`,
        };
      },
    );
  }

  private buildApprovalsCheck(input: ZavorthRuntimeReadinessInput): ZavorthRuntimeReadinessCheck {
    return this.safeCheck('approvals', 'Approvals', true, 'zavorth gateway approvals', () => {
      const snapshot = this.approvalCards.buildSnapshot({
        approvals: input.pendingApprovals || [],
      }) as ZavorthApprovalActionCardsUxSnapshot;
      const projection = snapshot.zavorthControlProjection;
      const ok = snapshot.summary.rawSecretsSerialized === false
        && projection.executionAuthority === false
        && projection.approvalResolutionAuthority === 'gateway-mediated';
      const pending = snapshot.summary.pending;
      return {
        status: ok ? (pending > 0 ? 'attention' : 'ready') : 'blocked',
        summary: ok
          ? pending > 0
            ? `${pending} approval(s) pending; resolution remains gateway-mediated.`
            : 'Approval cards are ready and do not execute target actions.'
          : 'Approval UX is not proving gateway mediation and no-execution authority.',
        evidence: [
          `pending=${pending}`,
          `executionAuthority=${String(projection.executionAuthority)}`,
          `resolutionAuthority=${projection.approvalResolutionAuthority}`,
          `rawSecretsSerialized=${String(snapshot.summary.rawSecretsSerialized)}`,
        ],
        nextAction: pending > 0 ? 'Review pending approvals before continuing.' : 'No approval is waiting.',
      };
    });
  }

  private buildTransactionPlaneCheck(): ZavorthRuntimeReadinessCheck {
    return this.safeCheck('transaction-plane', 'Transaction Plane', true, 'zavorth transaction-plane just-in-time contract', () => {
      const snapshot = this.transactionPlane.buildSnapshot() as ZavorthTransactionJustInTimeContractSnapshot;
      const invariants = snapshot.invariants.join(' | ');
      const noPreActivation = invariants.includes('no separate connector activation step');
      const unifiedCard = invariants.includes('single unified decision card');
      const consentArtifact = invariants.includes('owner phrases and activation rituals are forbidden');
      const durableReceipt = invariants.includes('durable signed receipt');
      const ok = noPreActivation && unifiedCard && consentArtifact && durableReceipt;
      return {
        status: ok ? 'ready' : 'blocked',
        summary: ok ? 'Transaction plane runs just-in-time: lazy readiness at point of use, one unified decision card, atomic consent-to-settlement.'
          : 'Transaction plane just-in-time contract is missing a safety invariant.',
        evidence: [
          `version=${snapshot.version}`,
          `noPreActivationStep=${String(noPreActivation)}`,
          `unifiedDecisionCard=${String(unifiedCard)}`,
          `consentArtifactOnly=${String(consentArtifact)}`,
          `durableReceipt=${String(durableReceipt)}`,
        ],
        nextAction: ok ? 'Transactions settle only through the unified decision card with consent artifacts.' : 'Run transaction plane just-in-time contract checks.',
      };
    });
  }

  private buildSkillImportsCheck(): ZavorthRuntimeReadinessCheck {
    return this.safeCheck('skill-imports', 'Skill Imports', true, 'npx tsx scripts/skills-security-scan.ts', () => {
      const registry = this.skillSources.readConfig() as SkillSourceRegistryDocument;
      type SkillSourceItem = SkillSourceRegistryDocument['sources'][number];
      const enabledExternal = registry.sources.filter((source: SkillSourceItem) =>
        source.enabled
        && (source.kind !== 'workspace' || Boolean(source.upstream)),
      );
      const enabledExternalWithoutPin = enabledExternal.filter((source: SkillSourceItem) =>
        source.kind !== 'workspace' && !source.pinnedRevision,
      );
      const ok = enabledExternalWithoutPin.length === 0;
      return {
        status: ok ? 'ready' : 'blocked',
        summary: ok ? 'External skill imports remain explicit and pinned; no enabled unpinned external source is trusted.'
          : `${enabledExternalWithoutPin.length} enabled external source(s) are missing pinnedRevision.`,
        evidence: [
          `sources=${registry.sources.length}`,
          `enabledExternal=${enabledExternal.length}`,
          `enabledExternalWithoutPin=${enabledExternalWithoutPin.length}`,
          `reviewSources=${registry.sources.filter((source: SkillSourceItem) => source.trust === 'review').length}`,
        ],
        nextAction: ok ? 'Keep importing only by explicit source id and review.' : 'Disable or pin every enabled external source.',
      };
    });
  }

  private async buildMemoryContinuityCheck(input: ZavorthRuntimeReadinessInput): Promise<ZavorthRuntimeReadinessCheck> {
    return this.safeCheckAsync('memory-continuity', 'Memory Continuity', true, 'zavorth memory review --json', async () => {
      const snapshot = await this.buildMemorySnapshot(input);
      const ok = Boolean(snapshot.generatedAt && snapshot.narrative?.operatorSummary);
      return {
        status: ok ? 'ready' : 'blocked',
        summary: ok ? 'Memory plane can produce a continuity snapshot without writing hidden memory.'
          : 'Memory continuity snapshot is not available.',
        evidence: [
          `persisted=${snapshot.summary.persistedMemories}`,
          `relevant=${snapshot.summary.relevantMemories}`,
          `timeline=${snapshot.summary.timelineEvents}`,
          `vectorRecall=${String(snapshot.memory.vectorRecall)}`,
        ],
        nextAction: ok ? 'Use memory recall naturally when continuing work.' : 'Repair memory plane before relying on continuity.',
      };
    });
  }

  private async buildMemorySnapshot(input: ZavorthRuntimeReadinessInput): Promise<ZavorthMemoryPlaneSnapshot> {
    // The memory plane resolves its own scope: the readiness check never
    // points a recall at a workspace.
    const request = {
      userId: input.userId || 'local-user',
      sessionId: input.sessionId || 'readiness',
      platform: 'cli',
    };
    if (this.memoryPlane.buildSnapshotFast) {
      return this.memoryPlane.buildSnapshotFast(request);
    }
    if (this.memoryPlane.buildSnapshot) {
      return this.memoryPlane.buildSnapshot(request);
    }
    return new ZavorthMemoryPlaneService({ now: this.now }).buildSnapshotFast(request);
  }

  private safeCheck(
    id: ZavorthRuntimeReadinessCheckId,
    label: string,
    required: boolean,
    command: string,
    factory: () => Omit<ZavorthRuntimeReadinessCheck, 'id' | 'label' | 'required' | 'command'>,
  ): ZavorthRuntimeReadinessCheck {
    try {
      return {
        id,
        label,
        required,
        command,
        ...factory(),
      };
    } catch (error: unknown) {logger.warn('[Zavorth Runtime Readiness] string operation failed', error);
    return failedCheck(id, label, required, command, error);
  }
  }

  private async safeCheckAsync(
    id: ZavorthRuntimeReadinessCheckId,
    label: string,
    required: boolean,
    command: string,
    factory: () => Promise<Omit<ZavorthRuntimeReadinessCheck, 'id' | 'label' | 'required' | 'command'>>,
  ): Promise<ZavorthRuntimeReadinessCheck> {
    try {
      return {
        id,
        label,
        required,
        command,
        ...(await factory()),
      };
    } catch (error: unknown) {logger.warn('[Zavorth Runtime Readiness] string operation failed', error);
    return failedCheck(id, label, required, command, error);
  }
  }
}

function failedCheck(
  id: ZavorthRuntimeReadinessCheckId,
  label: string,
  required: boolean,
  command: string,
  error: unknown,
): ZavorthRuntimeReadinessCheck {
  return {
    id,
    label,
    required,
    command,
    status: 'blocked',
    summary: `Readiness check failed: ${error instanceof Error ? error.message : String(error)}`,
    evidence: ['check-exception'],
    nextAction: `Run ${command} and inspect the failure.`,
  };
}

function summarizeChecks(checks: ZavorthRuntimeReadinessCheck[]): ZavorthRuntimeReadinessSnapshot['summary'] {
  const byId = new Map(checks.map((check) => [check.id, check]));
  return {
    ready: checks.filter((check) => check.status === 'ready').length,
    attention: checks.filter((check) => check.status === 'attention').length,
    blocked: checks.filter((check) => check.status === 'blocked').length,
    requiredBlocked: checks.filter((check) => check.required && check.status === 'blocked').length,
    providerOk: byId.get('provider-mesh')?.status === 'ready',
    zavorthControlOk: byId.get('zavorthControl')?.status === 'ready',
    channelsOk: Object.fromEntries(
      checks
        .filter((check) => check.id.startsWith('channel:'))
        .map((check) => [check.id.replace('channel:', ''), check.status === 'ready']),
    ),
    approvalsOk: byId.get('approvals')?.status !== 'blocked',
    transactionPlaneSafe: byId.get('transaction-plane')?.status === 'ready',
    skillsBlockedByDefault: byId.get('skill-imports')?.status === 'ready',
    memoryReady: byId.get('memory-continuity')?.status === 'ready',
    naturalFirstReady: byId.get('natural-first-runtime')?.status === 'ready',
  };
}

function resolveStatus(checks: ZavorthRuntimeReadinessCheck[]): ZavorthRuntimeReadinessStatus {
  if (checks.some((check) => check.required && check.status === 'blocked')) {
    return 'blocked';
  }
  if (checks.some((check) => check.status !== 'ready')) {
    return 'attention';
  }
  return 'ready';
}

function buildNextAction(
  status: ZavorthRuntimeReadinessStatus,
  dailyUseReady: boolean,
  checks: ZavorthRuntimeReadinessCheck[],
): string {
  const firstBlocked = checks.find((check) => check.required && check.status === 'blocked');
  if (firstBlocked) {
    return `${firstBlocked.label}: ${firstBlocked.nextAction}`;
  }
  if (status === 'attention') {
    const firstAttention = checks.find((check) => check.status === 'attention');
    return dailyUseReady ? `Zavorth is usable; optional attention: ${firstAttention?.label || 'configuration'}.`
      : `Resolve attention item before unattended use: ${firstAttention?.label || 'configuration'}.`;
  }
  return 'Zavorth is ready for daily use. Start with zavorth go, zavorth daily or /zavorthControl.';
}

function hasUsableSecret(value: unknown): boolean {
  const text = String(value || '').trim();
  if (!text) {
    return false;
  }
  if (/^(changeme|change-me|example|placeholder|test|dummy|null|undefined)$/i.test(text)) {
    return false;
  }
  return text.length >= 8;
}
