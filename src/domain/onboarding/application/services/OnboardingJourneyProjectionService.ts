import { createHash } from 'node:crypto';
import type { OnboardingLifecycleAggregate } from '../../domain/aggregates/OnboardingLifecycleAggregate.js';
import {
  ONBOARDING_JOURNEY_CONTRACT_VERSION,
  ONBOARDING_UNIFIED_ACTION_NAMES,
  type OnboardingJourneyChannelEvidence,
  type OnboardingJourneyEvidence,
  type OnboardingJourneySnapshot,
  type OnboardingJourneyState,
  type OnboardingJourneyStep,
  type OnboardingJourneyStepId,
  type OnboardingJourneyStepStatus,
} from '../../contracts/OnboardingJourneyContracts.js';

export class OnboardingJourneyProjectionService {
  public project(
    aggregate: OnboardingLifecycleAggregate,
    evidence: OnboardingJourneyEvidence,
    generatedAt: string,
  ): OnboardingJourneySnapshot {
    const journey = aggregate.UnifiedJourney;
    const channels = evidence.channels || emptyChannelEvidence();
    const steps = this.buildSteps(aggregate, journey, evidence);
    const requiredSteps = steps.filter((step) => step.required);
    const status = steps.some((step) => step.status === 'blocked')
      ? 'attention'
      : requiredSteps.every((step) => step.status === 'done')
        ? 'ready'
        : 'in_progress';

    return {
      contractVersion: ONBOARDING_JOURNEY_CONTRACT_VERSION,
      scope: aggregate.Scope,
      revision: aggregate.Revision,
      generatedAt,
      startedAt: journey.startedAt,
      surface: journey.surface,
      locale: journey.locale,
      status,
      currentStep: this.resolveCurrentStep(requiredSteps),
      steps,
      drafts: journey.drafts,
      provider: structuredClone(evidence.provider),
      channels: structuredClone(channels),
      personalization: structuredClone(evidence.personalization),
      firstMissionReceipt: journey.firstMissionReceipt,
      availableActions: [...ONBOARDING_UNIFIED_ACTION_NAMES],
    };
  }

  private buildSteps(
    aggregate: OnboardingLifecycleAggregate,
    journey: OnboardingJourneyState,
    evidence: OnboardingJourneyEvidence,
  ): OnboardingJourneyStep[] {
    const channels = evidence.channels || emptyChannelEvidence();
    const selectedChannelIds = journey.drafts.channels?.channelIds || [];
    const channelsReady = selectedChannelIds.length > 0 && selectedChannelIds.every((id) => (
      channels.configuredChannelIds.includes(id) && !channels.attentionChannelIds.includes(id)
    ));
    return [
      step('installation', 'done', true, ['runtime:local']),
      step(
        'profile',
        aggregate.Profile ? 'done' : 'pending',
        true,
        aggregate.Profile ? [`profile:${aggregate.Profile.Id}`] : [],
      ),
      step(
        'provider',
        this.resolveStatus(journey, 'provider', evidence.provider.ready, evidence.provider.blocked),
        true,
        evidence.provider.evidenceRefs,
      ),
      step(
        'security',
        this.resolveStatus(journey, 'security', evidence.security.ready, evidence.security.blocked),
        true,
        evidence.security.evidenceRefs,
      ),
      step(
        'channels',
        this.resolveStatus(journey, 'channels', channelsReady, channels.blocked),
        false,
        [
          ...(journey.drafts.channels
            ? [`channels-intent:${referenceHash(journey.drafts.channels.channelIds)}`]
            : []),
          ...channels.evidenceRefs,
        ].slice(0, 16),
      ),
      step(
        'personalization',
        this.resolveStatus(
          journey,
          'personalization',
          evidence.personalization.ready,
          evidence.personalization.blocked,
        ),
        true,
        evidence.personalization.evidenceRefs,
      ),
      step(
        'first-mission',
        journey.firstMissionReceipt
          ? 'done'
          : this.resolveStatus(journey, 'first-mission', false, false),
        true,
        journey.firstMissionReceipt
          ? [`mission-receipt:${referenceHash(journey.firstMissionReceipt.receiptId)}`]
          : [],
      ),
    ];
  }

  private resolveStatus(
    journey: OnboardingJourneyState,
    stepId: Exclude<OnboardingJourneyStepId, 'installation' | 'profile'>,
    ready: boolean,
    blocked = false,
  ): OnboardingJourneyStepStatus {
    if (ready) return 'done';
    if (blocked) return 'blocked';
    const intent = journey.stepIntents[stepId];
    if (intent === 'pending' && this.hasDraft(journey, stepId)) return 'in_progress';
    return intent;
  }

  private hasDraft(
    journey: OnboardingJourneyState,
    stepId: Exclude<OnboardingJourneyStepId, 'installation' | 'profile'>,
  ): boolean {
    if (stepId === 'first-mission') return journey.drafts.firstMission !== null;
    return journey.drafts[stepId] !== null;
  }

  private resolveCurrentStep(requiredSteps: OnboardingJourneyStep[]): OnboardingJourneyStepId | null {
    const actionable = requiredSteps.find((entry) => (
      entry.status === 'pending' || entry.status === 'in_progress' || entry.status === 'blocked'
    ));
    if (actionable) return actionable.id;
    return requiredSteps.find((entry) => entry.status === 'deferred')?.id || null;
  }
}

function emptyChannelEvidence(): OnboardingJourneyChannelEvidence {
  return {
    configuredChannelIds: [],
    readyChannelIds: [],
    healthyChannelIds: [],
    attentionChannelIds: [],
    evidenceRefs: [],
  };
}

function referenceHash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 32);
}

function step(
  id: OnboardingJourneyStepId,
  status: OnboardingJourneyStepStatus,
  required: boolean,
  evidenceRefs: string[],
): OnboardingJourneyStep {
  return { id, status, required, evidenceRefs: [...evidenceRefs] };
}
