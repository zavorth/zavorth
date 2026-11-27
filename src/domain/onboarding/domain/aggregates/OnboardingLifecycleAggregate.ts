import type {
  OnboardingDerivedPosture,
  OnboardingLegacyPersistedState,
  OnboardingLinkedProvider,
  OnboardingPersistedState,
  OnboardingPersistedStateV2,
  OnboardingProfileId,
  OnboardingSnapshotView,
  OnboardingStatus,
  OnboardingStep,
  OnboardingSurface,
} from '../../contracts/OnboardingContracts.js';
import {
  OnboardingCompletedDomainEvent,
  type OnboardingEvent,
  OnboardingResetDomainEvent,
  OnboardingStartedDomainEvent,
  ProfileSelectedDomainEvent,
  ProviderLinkedDomainEvent,
} from '../events/OnboardingDomainEvents.js';
import { ExperienceProfileValue } from '../value-objects/ExperienceProfileValue.js';
import { ProductModeDerivedValue } from '../value-objects/ProductModeDerivedValue.js';
import { UnifiedOnboardingJourneyValue } from '../value-objects/UnifiedOnboardingJourneyValue.js';
import { resolveLocaleTag } from '../../../../i18n/localization/localeContracts.js';
import type {
  OnboardingActionReceipt,
  OnboardingJourneyDraft,
  OnboardingJourneyState,
  OnboardingJourneyStepId,
  OnboardingScope,
} from '../../contracts/OnboardingJourneyContracts.js';

export class OnboardingLifecycleAggregate {
  private readonly id: string;
  private readonly now: () => Date;
  private status: OnboardingStatus;
  private step: OnboardingStep;
  private profile: ExperienceProfileValue | null;
  private posture: ProductModeDerivedValue | null;
  private linkedProvider: OnboardingLinkedProvider | null;
  private language: string | null;
  private surface: OnboardingSurface | null;
  private allowLearning: boolean | null;
  private startedAt: string;
  private updatedAt: string;
  private completedAt: string | null;
  private readonly scope: OnboardingScope;
  private revision: number;
  private journey: UnifiedOnboardingJourneyValue;
  private receipts: OnboardingActionReceipt[];
  private readonly uncommittedEvents: OnboardingEvent[] = [];

  private constructor(params: {
    id: string;
    status: OnboardingStatus;
    step: OnboardingStep;
    profile: ExperienceProfileValue | null;
    posture: ProductModeDerivedValue | null;
    linkedProvider: OnboardingLinkedProvider | null;
    language: string | null;
    surface: OnboardingSurface | null;
    allowLearning: boolean | null;
    startedAt: string;
    updatedAt: string;
    completedAt: string | null;
    scope?: OnboardingScope;
    revision?: number;
    journey?: UnifiedOnboardingJourneyValue;
    receipts?: OnboardingActionReceipt[];
    now?: () => Date;
  }) {
    this.id = params.id;
    this.status = params.status;
    this.step = params.step;
    this.profile = params.profile;
    this.posture = params.posture;
    this.linkedProvider = params.linkedProvider;
    this.language = params.language;
    this.surface = params.surface;
    this.allowLearning = params.allowLearning;
    this.startedAt = params.startedAt;
    this.updatedAt = params.updatedAt;
    this.completedAt = params.completedAt;
    this.scope = params.scope || { subjectId: params.id, workspaceId: 'default' };
    this.revision = params.revision || 0;
    this.journey = params.journey || UnifiedOnboardingJourneyValue.createNew(
      params.surface || 'desktop',
      params.language || 'en',
    );
    this.receipts = [...(params.receipts || [])];
    this.now = params.now || (() => new Date());
  }

  public static createNew(
    id: string,
    now?: () => Date,
    workspaceId = 'default',
  ): OnboardingLifecycleAggregate {
    const clock = now || (() => new Date());
    const isoNow = clock().toISOString();
    return new OnboardingLifecycleAggregate({
      id,
      status: 'pending',
      step: 1,
      profile: null,
      posture: null,
      linkedProvider: null,
      language: null,
      surface: null,
      allowLearning: null,
      startedAt: isoNow,
      updatedAt: isoNow,
      completedAt: null,
      scope: { subjectId: id, workspaceId },
      now: clock,
    });
  }

  public static restore(
    persisted: OnboardingPersistedState,
    id = 'local-user',
    now?: () => Date,
    workspaceId = 'default',
  ): OnboardingLifecycleAggregate {
    const profile = persisted.profileId ? ExperienceProfileValue.create(persisted.profileId) : null;
    const posture = persisted.posture
      ? new ProductModeDerivedValue(persisted.posture)
      : profile
        ? profile.DerivedPosture
        : null;

    return new OnboardingLifecycleAggregate({
      id,
      status: persisted.status,
      step: persisted.step,
      profile,
      posture,
      linkedProvider: persisted.linkedProvider,
      language: persisted.language,
      surface: persisted.surface,
      allowLearning: persisted.allowLearning,
      startedAt: persisted.startedAt,
      updatedAt: persisted.updatedAt,
      completedAt: persisted.completedAt,
      scope: persisted.version === 2
        ? persisted.scope
        : { subjectId: id, workspaceId },
      revision: persisted.version === 2 ? persisted.revision : 0,
      journey: persisted.version === 2
        ? UnifiedOnboardingJourneyValue.restore(persisted.journey)
        : restoreLegacyJourney(persisted),
      receipts: persisted.version === 2 ? persisted.receipts : [],
      now,
    });
  }

  public get Id(): string {
    return this.id;
  }

  public get Status(): OnboardingStatus {
    return this.status;
  }

  public get Step(): OnboardingStep {
    return this.step;
  }

  public get Profile(): ExperienceProfileValue | null {
    return this.profile;
  }

  public get Posture(): ProductModeDerivedValue | null {
    return this.posture;
  }

  public get LinkedProvider(): OnboardingLinkedProvider | null {
    return this.linkedProvider;
  }

  public get Language(): string {
    return this.language || 'en';
  }

  public get Surface(): OnboardingSurface {
    return this.surface || 'desktop';
  }

  public get AllowLearning(): boolean {
    return this.allowLearning ?? true;
  }

  public get LegacyPreferences(): {
    language: string | null;
    surface: OnboardingSurface | null;
    allowLearning: boolean | null;
  } {
    return {
      language: this.language,
      surface: this.surface,
      allowLearning: this.allowLearning,
    };
  }

  public get Scope(): OnboardingScope {
    return { ...this.scope };
  }

  public get Revision(): number {
    return this.revision;
  }

  public get UnifiedJourney(): OnboardingJourneyState {
    return this.journey.State;
  }

  public get ActionReceipts(): OnboardingActionReceipt[] {
    return structuredClone(this.receipts);
  }

  public isCompleted(): boolean {
    return this.status === 'completed';
  }

  public start(surface?: OnboardingSurface, language?: string): void {
    if (this.status === 'completed') {
      return;
    }
    if (surface) {
      this.surface = surface;
    }
    if (language) {
      this.language = String(language).trim().toLowerCase();
    }
    if (this.status === 'pending') {
      this.status = 'in_progress';
      this.step = 1;
      this.touch();
      this.recordEvent(new OnboardingStartedDomainEvent(this.Surface, this.Language, this.updatedAt));
    }
  }

  public selectProfile(rawProfileId: unknown): void {
    if (this.status === 'completed') {
      throw new Error('Cannot change profile: onboarding lifecycle is already completed.');
    }
    const profile = ExperienceProfileValue.create(rawProfileId);
    this.profile = profile;
    this.posture = profile.DerivedPosture;
    this.status = 'in_progress';
    if (this.step <= 1) {
      this.step = 2;
    }
    this.touch();
    this.recordEvent(new ProfileSelectedDomainEvent(profile.Id, this.posture.toSnapshot(), this.updatedAt));
  }

  public linkProvider(provider: OnboardingLinkedProvider): void {
    if (this.status === 'completed') {
      throw new Error('Cannot link provider: onboarding lifecycle is already completed.');
    }
    if (!provider.providerId || !provider.configuredAt) {
      throw new Error('Invalid provider linkage: providerId and configuredAt are required.');
    }
    this.linkedProvider = provider;
    this.status = 'in_progress';
    if (this.step <= 2) {
      this.step = 3;
    }
    this.touch();
    this.recordEvent(new ProviderLinkedDomainEvent(this.linkedProvider, this.updatedAt));
  }

  public setLanguage(language: string): void {
    const clean = String(language || '').trim().toLowerCase();
    if (!clean) return;
    this.language = clean;
    this.touch();
  }

  public setSurface(surface: OnboardingSurface): void {
    this.surface = surface;
    this.touch();
  }

  public setAllowLearning(allowed: boolean): void {
    this.allowLearning = Boolean(allowed);
    this.touch();
  }

  public complete(input?: {
    profileId?: OnboardingProfileId;
    surface?: OnboardingSurface;
    language?: string;
    allowLearning?: boolean;
  }): void {
    if (this.status === 'completed') {
      return;
    }

    if (input?.profileId) {
      this.profile = ExperienceProfileValue.create(input.profileId);
      this.posture = this.profile.DerivedPosture;
    } else if (!this.profile) {
      this.profile = ExperienceProfileValue.default();
      this.posture = this.profile.DerivedPosture;
    }

    if (input?.surface) this.surface = input.surface;
    if (input?.language) this.language = String(input.language).trim().toLowerCase();
    if (input?.allowLearning !== undefined) this.allowLearning = input.allowLearning;

    const isoNow = this.now().toISOString();
    this.status = 'completed';
    this.step = 4;
    this.completedAt = isoNow;
    this.updatedAt = isoNow;

    const safePosture: OnboardingDerivedPosture = this.posture
      ? this.posture.toSnapshot()
      : this.profile.DerivedPosture.toSnapshot();

    this.recordEvent(
      new OnboardingCompletedDomainEvent(
        this.profile.Id,
        this.Surface,
        this.Language,
        this.AllowLearning,
        safePosture,
        this.linkedProvider,
        isoNow,
      ),
    );
  }

  public skip(): void {
    if (this.status === 'completed') {
      return;
    }
    if (!this.profile) {
      this.profile = ExperienceProfileValue.default();
      this.posture = this.profile.DerivedPosture;
    }
    this.complete();
  }

  public startUnified(input: { surface?: OnboardingSurface; locale?: string }): void {
    if (input.surface) this.surface = input.surface;
    const locale = this.journey.start({
      surface: input.surface,
      locale: input.locale,
      now: this.now().toISOString(),
    });
    if (input.locale) this.language = locale;
    this.touch();
  }

  public applyLegacyCompatibilityState(input: {
    completed: boolean;
    step: OnboardingStep;
    language: string | null;
    surface: OnboardingSurface | null;
    allowLearning: boolean | null;
    startedAt: string;
    updatedAt: string;
    completedAt: string | null;
  }): void {
    this.status = input.completed ? 'completed' : input.step > 1 ? 'in_progress' : 'pending';
    this.step = input.step;
    this.language = input.language;
    this.surface = input.surface;
    this.allowLearning = input.allowLearning;
    this.startedAt = input.startedAt;
    this.updatedAt = input.updatedAt;
    this.completedAt = input.completedAt;
    this.journey.synchronizeLegacy({
      surface: input.surface || undefined,
      locale: input.language ? resolveLocaleTag(input.language) || undefined : undefined,
      startedAt: input.startedAt,
    });
  }

  public selectUnifiedProfile(rawProfileId: unknown): void {
    const profile = ExperienceProfileValue.create(rawProfileId);
    this.profile = profile;
    this.posture = profile.DerivedPosture;
    this.touch();
    this.recordEvent(new ProfileSelectedDomainEvent(profile.Id, this.posture.toSnapshot(), this.updatedAt));
  }

  public saveUnifiedDraft(draft: OnboardingJourneyDraft): void {
    this.journey.saveDraft(draft);
    this.touch();
  }

  public deferUnifiedStep(stepId: OnboardingJourneyStepId): void {
    this.journey.defer(stepId);
    this.touch();
  }

  public skipUnifiedStep(stepId: OnboardingJourneyStepId): void {
    this.journey.skip(stepId);
    this.touch();
  }

  public recordFirstMission(missionId: string, receiptId: string): void {
    this.journey.recordFirstMission({
      missionId,
      receiptId,
      recordedAt: this.now().toISOString(),
    });
    this.touch();
  }

  public appendActionReceipt(receipt: OnboardingActionReceipt): void {
    this.receipts = [...this.receipts, receipt].slice(-500);
  }

  public markPersisted(revision: number): void {
    this.revision = revision;
  }

  public reset(): void {
    const isoNow = this.now().toISOString();
    this.status = 'pending';
    this.step = 1;
    this.profile = null;
    this.posture = null;
    this.linkedProvider = null;
    this.completedAt = null;
    this.journey.reset();
    this.updatedAt = isoNow;
    this.recordEvent(new OnboardingResetDomainEvent(isoNow));
  }

  public pullDomainEvents(): OnboardingEvent[] {
    const events = [...this.uncommittedEvents];
    this.uncommittedEvents.length = 0;
    return events;
  }

  public toPersistedState(revision = this.revision): OnboardingPersistedStateV2 {
    return {
      version: 2,
      scope: { ...this.scope },
      revision,
      journey: this.journey.State,
      receipts: this.ActionReceipts,
      status: this.status,
      completed: this.status === 'completed',
      step: this.step,
      profileId: this.profile ? this.profile.Id : null,
      posture: this.posture ? this.posture.toSnapshot() : null,
      linkedProvider: this.linkedProvider,
      language: this.language,
      surface: this.surface,
      allowLearning: this.allowLearning,
      startedAt: this.startedAt,
      updatedAt: this.updatedAt,
      completedAt: this.completedAt,
    };
  }

  public toSnapshot(): OnboardingSnapshotView {
    const isDone = this.isCompleted();
    const activeProfile = this.profile?.Definition;

    let headline: string;
    let summary: string;

    if (isDone) {
      headline = 'Ready. Zavorth is configured and operational.';
      summary = `Profile ${this.profile?.Id || 'personal'} | ${this.Surface} | Language ${this.Language}.`;
    } else if (this.step === 1) {
      headline = 'Welcome to Zavorth. Choose your experience profile.';
      summary = 'Pick a profile to configure your default autonomy, channels, and posture.';
    } else if (this.step === 2) {
      headline = 'Connect your preferred AI provider or local model.';
      summary = 'Auto-discovery will connect existing local models or API keys in one click.';
    } else {
      headline = 'Review and finalize your workspace.';
      summary = `Profile: ${activeProfile?.label || 'Personal'} ? Posture: ${this.posture?.DailyMode || 'personal'}.`;
    }

    return {
      contractVersion: 'zavorth-onboarding/1',
      status: this.status,
      completed: isDone,
      currentStep: this.step,
      headline,
      summary,
      profileId: this.profile ? this.profile.Id : null,
      posture: this.posture ? this.posture.toSnapshot() : null,
      linkedProvider: this.linkedProvider,
      language: this.Language,
      surface: this.Surface,
      allowLearning: this.AllowLearning,
      startedAt: this.startedAt,
      updatedAt: this.updatedAt,
      completedAt: this.completedAt,
      canAdvance: !isDone,
    };
  }

  private touch(): void {
    this.updatedAt = this.now().toISOString();
  }

  private recordEvent(event: OnboardingEvent): void {
    this.uncommittedEvents.push(event);
  }
}

function restoreLegacyJourney(persisted: OnboardingLegacyPersistedState): UnifiedOnboardingJourneyValue {
  const journey = UnifiedOnboardingJourneyValue.createNew(
    persisted.surface || 'desktop',
    persisted.language || 'en',
  );
  journey.start({ now: persisted.startedAt });
  return journey;
}
