import type {
  OnboardingFirstMissionReceipt,
  OnboardingJourneyDraft,
  OnboardingJourneyState,
  OnboardingJourneyStepId,
  OnboardingJourneySurface,
} from '../../contracts/OnboardingJourneyContracts.js';
import { OnboardingActionValidationError } from '../errors/OnboardingErrors.js';
import { resolveLocaleTag, type SupportedLocale } from '../../../../i18n/localization/localeContracts.js';

export class UnifiedOnboardingJourneyValue {
  private constructor(private state: OnboardingJourneyState) {}

  public static createNew(
    surface: OnboardingJourneySurface = 'desktop',
    locale = 'en',
  ): UnifiedOnboardingJourneyValue {
    return new UnifiedOnboardingJourneyValue({
      startedAt: null,
      surface,
      locale: resolveLocaleTag(locale) || 'en',
      stepIntents: {
        installation: 'pending',
        profile: 'pending',
        provider: 'pending',
        security: 'pending',
        channels: 'deferred',
        personalization: 'pending',
        'first-mission': 'pending',
      },
      drafts: {
        provider: null,
        security: null,
        channels: null,
        personalization: null,
        firstMission: null,
      },
      firstMissionReceipt: null,
    });
  }

  public static restore(state: OnboardingJourneyState): UnifiedOnboardingJourneyValue {
    return new UnifiedOnboardingJourneyValue(clone(state));
  }

  public get State(): OnboardingJourneyState {
    return clone(this.state);
  }

  public start(input: { surface?: OnboardingJourneySurface; locale?: string; now: string }): SupportedLocale {
    this.state.startedAt = this.state.startedAt || input.now;
    if (input.surface) this.state.surface = input.surface;
    if (input.locale) this.state.locale = normalizeLocale(input.locale);
    return this.state.locale;
  }

  public synchronizeLegacy(input: {
    surface?: OnboardingJourneySurface;
    locale?: string;
    startedAt: string;
  }): void {
    this.state.startedAt = input.startedAt;
    if (input.surface) this.state.surface = input.surface;
    if (input.locale) this.state.locale = normalizeLocale(input.locale);
  }

  public saveDraft(draft: OnboardingJourneyDraft): void {
    if (draft.step === 'provider') {
      this.state.drafts.provider = { providerId: draft.providerId, modelId: draft.modelId || null };
    } else if (draft.step === 'security') {
      this.state.drafts.security = { preset: draft.preset };
    } else if (draft.step === 'channels') {
      this.state.drafts.channels = { channelIds: [...draft.channelIds] };
    } else if (draft.step === 'personalization') {
      this.state.drafts.personalization = { answers: clone(draft.answers) };
    } else {
      this.state.drafts.firstMission = { templateId: draft.templateId };
    }
    this.state.stepIntents[draft.step] = 'in_progress';
  }

  public defer(stepId: OnboardingJourneyStepId): void {
    if (stepId !== 'provider' && stepId !== 'channels') {
      throw new OnboardingActionValidationError(`Onboarding step "${stepId}" cannot be deferred.`);
    }
    this.state.stepIntents[stepId] = 'deferred';
  }

  public skip(stepId: OnboardingJourneyStepId): void {
    if (stepId !== 'channels') {
      throw new OnboardingActionValidationError(`Onboarding step "${stepId}" cannot be skipped.`);
    }
    this.state.stepIntents[stepId] = 'skipped';
  }

  public recordFirstMission(receipt: OnboardingFirstMissionReceipt): void {
    this.state.firstMissionReceipt = clone(receipt);
  }

  public reset(): void {
    this.state = UnifiedOnboardingJourneyValue.createNew(this.state.surface, this.state.locale).State;
  }
}

function normalizeLocale(locale: string): SupportedLocale {
  const normalized = resolveLocaleTag(locale);
  if (!normalized) {
    throw new OnboardingActionValidationError('Unsupported onboarding locale.');
  }
  return normalized;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}
