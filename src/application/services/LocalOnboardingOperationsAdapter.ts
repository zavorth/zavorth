import path from 'node:path';
import type { IntegrationDraftAnswerMap } from '../../contracts/core/IntegrationHubContract.js';
import type {
  OnboardingJourneyEvidencePort,
  OnboardingOperationalStep,
  OnboardingScope,
} from '../../domain/onboarding/contracts/OnboardingJourneyContracts.js';
import { OnboardingActionValidationError } from '../../domain/onboarding/domain/errors/OnboardingErrors.js';
import type {
  OnboardingOperationApplication,
  OnboardingOperationContext,
  OnboardingOperationalAction,
  OnboardingOperationsPort,
} from '../../domain/onboarding/application/services/OnboardingOperationsPort.js';
import { ProviderCredentialResolver } from '../../domain/providers/application/services/ProviderCredentialResolver.js';
import { findCatalogProvider } from '../../domain/providers/catalog/UniversalProviderCatalog.js';
import { updateProviderInZavorthYaml } from '../../shared/config/zavorthYaml.js';
import { writeProviderPreference } from '../../domain/ecosystem/application/UserSelectionResolver.js';
import { applySecurityOperationalPreset } from '../../domain/security/SecurityOperationalPreset.js';
import { FirstRunPersonalizationService } from './FirstRunPersonalizationService.js';
import { IntegrationHubService } from '../../domain/ecosystem/application/IntegrationHubService.js';
import type { OnboardingMissionOperationsPort } from './OnboardingMissionOperations.js';

type ProviderOperations = {
  storeSecret(providerId: string, credential: string): Promise<string>;
  updateProvider: typeof updateProviderInZavorthYaml;
  writePreference: typeof writeProviderPreference;
};

type ChannelOperations = Pick<
  IntegrationHubService,
  'buildDraft' | 'getDoctorSnapshot' | 'getStoredSecretKeys'
>;

type MissionOperations = OnboardingMissionOperationsPort;

export type LocalOnboardingOperationsAdapterOptions = {
  projectRoot?: string;
  evidence: OnboardingJourneyEvidencePort;
  provider?: ProviderOperations;
  personalization?: Pick<FirstRunPersonalizationService, 'applyAnswers'>;
  channels?: ChannelOperations;
  missions?: MissionOperations;
  applySecurity?: typeof applySecurityOperationalPreset;
  now?: () => Date;
};

/** Composes existing canonical services; secrets never enter onboarding state. */
export class LocalOnboardingOperationsAdapter implements OnboardingOperationsPort {
  private readonly projectRoot: string;
  private readonly evidence: OnboardingJourneyEvidencePort;
  private readonly provider: ProviderOperations;
  private readonly personalization: Pick<FirstRunPersonalizationService, 'applyAnswers'>;
  private readonly channels: ChannelOperations;
  private readonly applySecurity: typeof applySecurityOperationalPreset;
  private readonly now: () => Date;
  private missions?: MissionOperations;

  constructor(options: LocalOnboardingOperationsAdapterOptions) {
    this.projectRoot = path.resolve(options.projectRoot || process.cwd());
    this.evidence = options.evidence;
    this.now = options.now || (() => new Date());
    this.provider = options.provider || {
      storeSecret: (providerId, credential) => (
        ProviderCredentialResolver.storeSecret(providerId, credential)
      ),
      updateProvider: updateProviderInZavorthYaml,
      writePreference: writeProviderPreference,
    };
    this.personalization = options.personalization || new FirstRunPersonalizationService({
      projectRoot: this.projectRoot,
    });
    this.channels = options.channels || new IntegrationHubService({ now: this.now });
    this.applySecurity = options.applySecurity || applySecurityOperationalPreset;
    this.missions = options.missions;
  }

  public async execute(
    command: OnboardingOperationalAction,
    context: OnboardingOperationContext,
  ): Promise<OnboardingOperationApplication> {
    assertHostScope(context.scope);
    if (command.action === 'execute_first_mission') {
      const executed = await (await this.resolveMissions()).executeFirstMission(command.templateId);
      return {
        evidenceRefs: executed.evidenceRefs,
        firstMissionReceipt: {
          missionId: executed.missionId,
          receiptId: executed.receiptId,
        },
      };
    }
    if (command.action === 'record_first_mission') {
      const validated = await (await this.resolveMissions()).validate(
        command.missionId,
        command.receiptId,
      );
      return {
        evidenceRefs: validated.evidenceRefs,
        firstMissionReceipt: {
          missionId: validated.missionId,
          receiptId: validated.receiptId,
        },
      };
    }

    const operation = command.operation;
    if (operation.step === 'provider') {
      return this.configureProvider(operation, context);
    }
    if (operation.step === 'security') {
      return this.configureSecurity(operation.preset, context);
    }
    if (operation.step === 'personalization') {
      return this.configurePersonalization(operation.answers, context);
    }
    return this.configureChannel(operation, context);
  }

  private async configureProvider(
    operation: Extract<OnboardingOperationalStep, { step: 'provider' }>,
    context: OnboardingOperationContext,
  ): Promise<OnboardingOperationApplication> {
    const catalogProvider = findCatalogProvider(operation.providerId);
    if (!catalogProvider || catalogProvider.id !== operation.providerId) {
      throw new OnboardingActionValidationError('Unknown provider operational identifier.');
    }

    try {
      let secretRef: string | undefined;
      if (operation.credential !== undefined) {
        if (!operation.credential.trim()) {
          throw new OnboardingActionValidationError('Provider credential cannot be empty.');
        }
        secretRef = await this.provider.storeSecret(operation.providerId, operation.credential);
      }
      this.provider.updateProvider(operation.providerId, {
        ...(secretRef ? { secretRef } : {}),
        ...(operation.modelId ? { defaultModel: operation.modelId } : {}),
      }, this.projectRoot);
      this.provider.writePreference({
        providerId: operation.providerId,
        modelId: operation.modelId ?? null,
        projectRoot: this.projectRoot,
      });
    } catch (error: unknown) {
      if (error instanceof OnboardingActionValidationError) throw error;
      throw new OnboardingActionValidationError(
        'Provider configuration could not be persisted. No onboarding completion was recorded.',
      );
    }

    const provider = this.evidence.inspect(context.scope).provider;
    const activeProvider = provider.activeProvider?.toLowerCase() || '';
    const expectedProvider = operation.providerId.toLowerCase();
    const activeCatalogId = activeProvider ? findCatalogProvider(activeProvider)?.id : null;
    const providerMatches = activeProvider === expectedProvider || activeCatalogId === operation.providerId;
    const modelMatches = !operation.modelId
      || provider.activeModel?.toLowerCase() === operation.modelId.toLowerCase();
    if (!provider.ready || !providerMatches || !modelMatches) {
      throw new OnboardingActionValidationError(
        'Provider was selected but canonical readiness evidence is not ready.',
      );
    }
    return {
      evidenceRefs: [
        `provider-operation:${operation.providerId}`,
        ...provider.evidenceRefs,
      ].slice(0, 8),
    };
  }

  private configureSecurity(
    preset: 'personal' | 'professional' | 'enterprise',
    context: OnboardingOperationContext,
  ): OnboardingOperationApplication {
    try {
      this.applySecurity({
        preset,
        projectRoot: this.projectRoot,
        appliedBy: 'unified-onboarding',
        now: this.now,
      });
    } catch {
      throw new OnboardingActionValidationError(
        'Security preset could not be applied completely.',
      );
    }
    const security = this.evidence.inspect(context.scope).security;
    if (!security.ready || security.activePreset !== preset) {
      throw new OnboardingActionValidationError(
        'Security preset was written but canonical evidence did not validate it.',
      );
    }
    return { evidenceRefs: [`security-operation:${preset}`, ...security.evidenceRefs].slice(0, 8) };
  }

  private configurePersonalization(
    answers: Parameters<FirstRunPersonalizationService['applyAnswers']>[0],
    context: OnboardingOperationContext,
  ): OnboardingOperationApplication {
    try {
      this.personalization.applyAnswers(answers, { completeBootstrap: true });
    } catch {
      throw new OnboardingActionValidationError(
        'Personalization could not be applied completely.',
      );
    }
    const personalization = this.evidence.inspect(context.scope).personalization;
    if (!personalization.ready) {
      throw new OnboardingActionValidationError(
        'Personalization was written but canonical evidence still reports pending fields.',
      );
    }
    return {
      evidenceRefs: ['personalization-operation:applied', ...personalization.evidenceRefs].slice(0, 8),
    };
  }

  private configureChannel(
    operation: Extract<OnboardingOperationalStep, { step: 'channels' }>,
    context: OnboardingOperationContext,
  ): OnboardingOperationApplication {
    const answers: IntegrationDraftAnswerMap = {
      ...operation.answers,
      ...operation.credentials,
    };
    const input = {
      requestedId: operation.channelId,
      requestedBy: context.scope.subjectId,
      selectedMode: operation.mode || null,
      answers,
    };

    let preview: ReturnType<IntegrationHubService['buildDraft']>;
    try {
      preview = this.channels.buildDraft({ ...input, persist: false });
    } catch {
      throw new OnboardingActionValidationError('Channel manifest could not be resolved.');
    }
    if (preview.manifest.supportLevel === 'template' || preview.manifest.supportLevel === 'manual') {
      throw new OnboardingActionValidationError(
        'This channel requires manual setup and cannot be connected by onboarding.',
      );
    }

    const questions = preview.manifest.onboardingQuestions;
    const publicIds = new Set(questions.filter((entry) => entry.type !== 'secret').map((entry) => entry.id));
    const secretIds = new Set(questions.filter((entry) => entry.type === 'secret').map((entry) => entry.id));
    if (Object.keys(operation.answers).some((id) => !publicIds.has(id))) {
      throw new OnboardingActionValidationError('Channel public answers do not match its manifest.');
    }
    if (Object.keys(operation.credentials).some((id) => !secretIds.has(id))) {
      throw new OnboardingActionValidationError('Channel credentials do not match its manifest.');
    }
    const missingRequired = preview.unansweredQuestions.some((entry) => (
      entry.required && !hasSubmittedAnswer(answers[entry.id])
    ));
    if (missingRequired) {
      throw new OnboardingActionValidationError('Required channel setup answers are still missing.');
    }

    try {
      this.channels.buildDraft({ ...input, persist: true });
    } catch {
      throw new OnboardingActionValidationError(
        'Channel configuration could not be stored securely. No plaintext fallback was used.',
      );
    }
    const storedSecretKeys = this.channels.getStoredSecretKeys(operation.channelId);
    if (Object.keys(operation.credentials).some((id) => !storedSecretKeys.includes(id))) {
      throw new OnboardingActionValidationError('Channel credential evidence is incomplete.');
    }

    let doctor: ReturnType<IntegrationHubService['getDoctorSnapshot']>;
    try {
      doctor = this.channels.getDoctorSnapshot(operation.channelId);
    } catch {
      throw new OnboardingActionValidationError('Channel health evidence is unavailable.');
    }
    if (!doctor.configured) {
      throw new OnboardingActionValidationError('Channel configuration evidence is unavailable.');
    }
    const ready = doctor.binding.status === 'ready';
    return {
      evidenceRefs: [
        `channel-configured:${operation.channelId}`,
        ready
          ? `channel-ready:${operation.channelId}`
          : `channel-attention:${operation.channelId}`,
      ],
    };
  }

  private async resolveMissions(): Promise<MissionOperations> {
    if (!this.missions) {
      const { OnboardingMissionOperations } = await import('./OnboardingMissionOperations.js');
      this.missions = new OnboardingMissionOperations({
        projectRoot: this.projectRoot,
        now: this.now,
      });
    }
    return this.missions;
  }
}

function hasSubmittedAnswer(value: string | string[] | boolean | undefined): boolean {
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return typeof value === 'boolean';
}

function assertHostScope(scope: OnboardingScope): void {
  if (scope.subjectId !== 'local-user' || scope.workspaceId !== 'default') {
    throw new OnboardingActionValidationError(
      'Host-global onboarding operations are unavailable for this subject/workspace scope.',
    );
  }
}
