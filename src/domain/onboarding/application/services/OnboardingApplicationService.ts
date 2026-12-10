import path from 'node:path';
import { createHash } from 'node:crypto';
import { applySecurityOperationalPreset } from '../../../security/SecurityOperationalPreset.js';
import { setLearningRuntimeMode } from '../../../governance/application/ZavorthLearningRuntimePolicy.js';
import type {
  OnboardingLinkedProvider,
  OnboardingProfileId,
  OnboardingSnapshotView,
  OnboardingSurface,
} from '../../contracts/OnboardingContracts.js';
import type { OnboardingLifecycleAggregate } from '../../domain/aggregates/OnboardingLifecycleAggregate.js';
import type {
  IOnboardingRepository,
  OnboardingRepositoryMutationInput,
  OnboardingRepositoryMutationResult,
} from '../../domain/repositories/IOnboardingRepository.js';
import { JsonOnboardingRepository } from '../../infrastructure/persistence/JsonOnboardingRepository.js';
import {
  type DiscoveredProviderReport,
  ProviderMeshDiscoveryService,
} from '../../domain/services/ProviderMeshDiscoveryService.js';
import {
  type DiscoveredPluginDescriptor,
  PluginMeshDiscoveryService,
} from '../../domain/services/PluginMeshDiscoveryService.js';
import {
  OnboardingUnifiedActionSchema,
  OnboardingScopeSchema,
  type OnboardingJourneyEvidencePort,
  type OnboardingJourneySnapshot,
  type OnboardingScope,
  type OnboardingUnifiedAction,
  type OnboardingUnifiedActionInput,
  type OnboardingUnifiedActionResult,
} from '../../contracts/OnboardingJourneyContracts.js';
import { OnboardingJourneyProjectionService } from './OnboardingJourneyProjectionService.js';
import { LocalOnboardingJourneyEvidenceAdapter } from '../../../../application/services/LocalOnboardingJourneyEvidenceAdapter.js';
import { findCatalogProvider } from '../../../providers/catalog/UniversalProviderCatalog.js';
import { OnboardingActionValidationError } from '../../domain/errors/OnboardingErrors.js';
import {
  isOnboardingOperationalAction,
  type OnboardingOperationsPort,
} from './OnboardingOperationsPort.js';
import { LocalOnboardingOperationsAdapter } from '../../../../application/services/LocalOnboardingOperationsAdapter.js';
import { logger } from '../../../../logger.js';

export type OnboardingApplicationServiceOptions = {
  projectRoot?: string;
  repository?: IOnboardingRepository;
  providerDiscovery?: ProviderMeshDiscoveryService;
  pluginDiscovery?: PluginMeshDiscoveryService;
  evidence?: OnboardingJourneyEvidencePort;
  operations?: OnboardingOperationsPort;
  now?: () => Date;
};

export class OnboardingApplicationService {
  private readonly projectRoot: string;
  private readonly repository: IOnboardingRepository;
  private readonly providerDiscovery: ProviderMeshDiscoveryService;
  private readonly pluginDiscovery: PluginMeshDiscoveryService;
  private readonly evidence: OnboardingJourneyEvidencePort;
  private readonly operations: OnboardingOperationsPort;
  private readonly journeyProjection: OnboardingJourneyProjectionService;
  private readonly now: () => Date;

  constructor(options: OnboardingApplicationServiceOptions = {}) {
    this.projectRoot = path.resolve(options.projectRoot || process.cwd());
    this.now = options.now || (() => new Date());
    this.repository =
      options.repository ||
      new JsonOnboardingRepository({
        projectRoot: this.projectRoot,
        now: this.now,
      });
    this.providerDiscovery =
      options.providerDiscovery ||
      new ProviderMeshDiscoveryService({
        projectRoot: this.projectRoot,
        now: this.now,
      });
    this.pluginDiscovery =
      options.pluginDiscovery ||
      new PluginMeshDiscoveryService({
        projectRoot: this.projectRoot,
      });
    this.evidence = options.evidence || new LocalOnboardingJourneyEvidenceAdapter({
      projectRoot: this.projectRoot,
    });
    this.operations = options.operations || new LocalOnboardingOperationsAdapter({
      projectRoot: this.projectRoot,
      evidence: this.evidence,
    });
    this.journeyProjection = new OnboardingJourneyProjectionService();
  }

  public needsOnboarding(userId = 'local-user', workspaceId = 'default'): boolean {
    const aggregate = this.repository.loadSync(userId, workspaceId);
    return !aggregate.isCompleted();
  }

  public getSnapshot(userId = 'local-user', workspaceId = 'default'): OnboardingSnapshotView {
    const aggregate = this.repository.loadSync(userId, workspaceId);
    return aggregate.toSnapshot();
  }

  public getUnifiedSnapshot(scope: Partial<OnboardingScope> = {}): OnboardingJourneySnapshot {
    const resolvedScope = this.resolveScope(scope);
    const aggregate = this.repository.loadSync(resolvedScope.subjectId, resolvedScope.workspaceId);
    return this.projectJourney(aggregate, resolvedScope);
  }

  public executeUnifiedAction(input: OnboardingUnifiedActionInput): OnboardingUnifiedActionResult {
    const command = OnboardingUnifiedActionSchema.parse(input);
    if (isOnboardingOperationalAction(command)) {
      throw new OnboardingActionValidationError(
        'Operational onboarding actions require the asynchronous API.',
      );
    }
    const scope = this.resolveScope(command);
    const result = this.repository.executeSync(this.buildUnifiedMutation(command, scope));
    return this.toUnifiedActionResult(scope, result);
  }

  public async executeUnifiedActionAsync(input: OnboardingUnifiedActionInput): Promise<OnboardingUnifiedActionResult> {
    const command = OnboardingUnifiedActionSchema.parse(input);
    const scope = this.resolveScope(command);
    const result = await this.repository.execute(this.buildUnifiedMutation(command, scope));
    return this.toUnifiedActionResult(scope, result);
  }

  public async discoverProviders(): Promise<DiscoveredProviderReport> {
    return this.providerDiscovery.discover();
  }

  public async discoverPlugins(): Promise<DiscoveredPluginDescriptor[]> {
    return this.pluginDiscovery.discover();
  }

  public async autoLinkBestProvider(userId = 'local-user'): Promise<OnboardingSnapshotView | null> {
    const report = await this.discoverProviders();
    if (!report.recommended) {
      return null;
    }

    const provider: OnboardingLinkedProvider = {
      providerId: report.recommended.id,
      modelId: report.recommended.detectedModel || null,
      configuredAt: this.now().toISOString(),
      source: report.recommended.source,
    };

    return this.linkProvider({ userId, provider });
  }

  public start(params: { userId?: string; surface?: OnboardingSurface; language?: string } = {}): OnboardingSnapshotView {
    const userId = params.userId || 'local-user';
    const aggregate = this.repository.loadSync(userId);
    aggregate.start(params.surface, params.language);
    this.repository.saveSync(aggregate, userId);
    return aggregate.toSnapshot();
  }

  public selectProfile(params: { userId?: string; profileId: string }): OnboardingSnapshotView {
    const userId = params.userId || 'local-user';
    const aggregate = this.repository.loadSync(userId);
    aggregate.selectProfile(params.profileId);
    this.repository.saveSync(aggregate, userId);
    return aggregate.toSnapshot();
  }

  public linkProvider(params: { userId?: string; provider: OnboardingLinkedProvider }): OnboardingSnapshotView {
    const userId = params.userId || 'local-user';
    const aggregate = this.repository.loadSync(userId);
    aggregate.linkProvider(params.provider);
    this.repository.saveSync(aggregate, userId);
    return aggregate.toSnapshot();
  }

  public complete(params: {
    userId?: string;
    profileId?: OnboardingProfileId;
    surface?: OnboardingSurface;
    language?: string;
    allowLearning?: boolean;
    applySecurityPreset?: boolean;
  } = {}): OnboardingSnapshotView {
    const userId = params.userId || 'local-user';
    const aggregate = this.repository.loadSync(userId);
    aggregate.complete({
      profileId: params.profileId,
      surface: params.surface,
      language: params.language,
      allowLearning: params.allowLearning,
    });

    this.applyPolicySideEffects(aggregate, userId, params.applySecurityPreset !== false);
    this.repository.saveSync(aggregate, userId);
    return aggregate.toSnapshot();
  }

  public skip(userId = 'local-user'): OnboardingSnapshotView {
    const aggregate = this.repository.loadSync(userId);
    aggregate.skip();
    this.applyPolicySideEffects(aggregate, userId, true);
    this.repository.saveSync(aggregate, userId);
    return aggregate.toSnapshot();
  }

  public reset(userId = 'local-user'): OnboardingSnapshotView {
    const aggregate = this.repository.loadSync(userId);
    aggregate.reset();
    this.repository.saveSync(aggregate, userId);
    return aggregate.toSnapshot();
  }

  private buildUnifiedMutation(
    command: OnboardingUnifiedAction,
    scope: OnboardingScope,
  ): OnboardingRepositoryMutationInput {
    return {
      scope,
      expectedRevision: command.expectedRevision,
      actionId: command.actionId,
      action: command.action,
      requestHash: hashUnifiedAction(command),
      apply: (aggregate) => {
        if (isOnboardingOperationalAction(command)) {
          return this.applyOperationalAction(aggregate, command, scope);
        }
        this.applyUnifiedAction(aggregate, command);
        return { evidenceRefs: buildActionEvidenceRefs(command) };
      },
    };
  }

  private toUnifiedActionResult(
    scope: OnboardingScope,
    result: OnboardingRepositoryMutationResult,
  ): OnboardingUnifiedActionResult {
    return {
      snapshot: this.projectJourney(result.aggregate, scope),
      receipt: result.receipt,
      replayed: result.replayed,
    };
  }

  private projectJourney(
    aggregate: OnboardingLifecycleAggregate,
    scope: OnboardingScope,
  ): OnboardingJourneySnapshot {
    return this.journeyProjection.project(
      aggregate,
      this.evidence.inspect(scope),
      this.now().toISOString(),
    );
  }

  private resolveScope(scope: Partial<OnboardingScope>): OnboardingScope {
    return OnboardingScopeSchema.parse({
      subjectId: scope.subjectId || 'local-user',
      workspaceId: scope.workspaceId || 'default',
    });
  }

  private async applyOperationalAction(
    aggregate: OnboardingLifecycleAggregate,
    command: Extract<
      OnboardingUnifiedAction,
      { action: 'apply_step' | 'execute_first_mission' | 'record_first_mission' }
    >,
    scope: OnboardingScope,
  ) {
    const application = await this.operations.execute(command, {
      scope,
      actionId: command.actionId,
      now: this.now,
    });

    if (command.action === 'apply_step') {
      const operation = command.operation;
      if (operation.step === 'provider') {
        aggregate.saveUnifiedDraft({
          step: 'provider',
          providerId: operation.providerId,
          modelId: operation.modelId ?? null,
        });
      } else if (operation.step === 'security') {
        aggregate.saveUnifiedDraft({ step: 'security', preset: operation.preset });
      } else if (operation.step === 'personalization') {
        aggregate.saveUnifiedDraft({ step: 'personalization', answers: operation.answers });
      } else {
        const selected = aggregate.UnifiedJourney.drafts.channels?.channelIds || [];
        aggregate.saveUnifiedDraft({
          step: 'channels',
          channelIds: [...new Set([...selected, operation.channelId])],
        });
      }
    } else if (command.action === 'execute_first_mission') {
      aggregate.saveUnifiedDraft({ step: 'first-mission', templateId: command.templateId });
    }

    if (application.firstMissionReceipt) {
      aggregate.recordFirstMission(
        application.firstMissionReceipt.missionId,
        application.firstMissionReceipt.receiptId,
      );
    }
    return { evidenceRefs: application.evidenceRefs };
  }

  private applyUnifiedAction(
    aggregate: OnboardingLifecycleAggregate,
    command: OnboardingUnifiedAction,
  ): void {
    if (command.action === 'start') {
      aggregate.startUnified({ surface: command.surface, locale: command.locale });
    } else if (command.action === 'select_profile') {
      aggregate.selectUnifiedProfile(command.profileId);
    } else if (command.action === 'save_draft') {
      if (command.draft.step === 'provider') assertCatalogProvider(command.draft.providerId);
      aggregate.saveUnifiedDraft(command.draft);
    } else if (command.action === 'defer_step') {
      aggregate.deferUnifiedStep(command.stepId);
    } else if (command.action === 'skip_step') {
      aggregate.skipUnifiedStep(command.stepId);
    } else if (command.action === 'record_first_mission') {
      aggregate.recordFirstMission(command.missionId, command.receiptId);
    } else {
      aggregate.reset();
    }
  }

  private applyPolicySideEffects(
    aggregate: OnboardingLifecycleAggregate,
    userId: string,
    applySecurityPreset: boolean,
  ): void {
    if (applySecurityPreset) {
      try {
        const posture = aggregate.Posture?.DailyMode || 'personal';
        applySecurityOperationalPreset({
          preset: posture,
          projectRoot: this.projectRoot,
          appliedBy: 'onboarding-application-service',
          now: this.now,
        });
      } catch (error) { logger.debug('Safe operational fallback: security preset failure does not break aggregate persistence', error); }
    }

    try {
      setLearningRuntimeMode(aggregate.AllowLearning ? 'autonomous' : 'governed', {
        projectRoot: this.projectRoot,
        now: this.now,
        userId,
      });
    } catch (error) { logger.debug('Safe operational fallback', error); }
  }
}

function hashUnifiedAction(command: OnboardingUnifiedAction): string {
  const { actionId: _actionId, expectedRevision: _expectedRevision, ...payload } = command;
  return createHash('sha256').update(JSON.stringify(canonicalize(payload))).digest('hex');
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => [
        key,
        key === 'credential' || key === 'credentials'
          ? '[transient credential excluded]'
          : canonicalize(entry),
      ]),
  );
}

function buildActionEvidenceRefs(command: OnboardingUnifiedAction): string[] {
  if (command.action === 'select_profile') return [`profile:${command.profileId}`];
  if (command.action === 'record_first_mission') {
    return [
      `mission:${referenceHash(command.missionId)}`,
      `mission-receipt:${referenceHash(command.receiptId)}`,
    ];
  }
  if (command.action === 'save_draft') {
    if (command.draft.step === 'provider') return [`provider-intent:${command.draft.providerId}`];
    if (command.draft.step === 'channels') {
      return [`channels-intent:${referenceHash(command.draft.channelIds)}`];
    }
    return [`${command.draft.step}-draft`];
  }
  if (command.action === 'defer_step' || command.action === 'skip_step') {
    return [`step-intent:${command.stepId}`];
  }
  return [`journey:${command.action}`];
}

function referenceHash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 32);
}

function assertCatalogProvider(providerId: string): void {
  const entry = findCatalogProvider(providerId);
  if (!entry || entry.id !== providerId) {
    throw new OnboardingActionValidationError(
      'Unknown provider; select a stable identifier from the provider catalog.',
    );
  }
}
