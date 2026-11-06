import type {
  OnboardingDerivedPosture,
  OnboardingLinkedProvider,
  OnboardingPersistedState,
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

export class OnboardingLifecycleAggregate {
  private readonly id: string;
  private readonly now: () => Date;
  private status: OnboardingStatus;
  private step: OnboardingStep;
  private profile: ExperienceProfileValue | null;
  private posture: ProductModeDerivedValue | null;
  private linkedProvider: OnboardingLinkedProvider | null;
  private language: string;
  private surface: OnboardingSurface;
  private allowLearning: boolean;
  private startedAt: string;
  private updatedAt: string;
  private completedAt: string | null;
  private readonly uncommittedEvents: OnboardingEvent[] = [];

  private constructor(params: {
    id: string;
    status: OnboardingStatus;
    step: OnboardingStep;
    profile: ExperienceProfileValue | null;
    posture: ProductModeDerivedValue | null;
    linkedProvider: OnboardingLinkedProvider | null;
    language: string;
    surface: OnboardingSurface;
    allowLearning: boolean;
    startedAt: string;
    updatedAt: string;
    completedAt: string | null;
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
    this.now = params.now || (() => new Date());
  }

  public static createNew(id: string, now?: () => Date): OnboardingLifecycleAggregate {
    const clock = now || (() => new Date());
    const isoNow = clock().toISOString();
    return new OnboardingLifecycleAggregate({
      id,
      status: 'pending',
      step: 1,
      profile: null,
      posture: null,
      linkedProvider: null,
      language: 'en',
      surface: 'desktop',
      allowLearning: true,
      startedAt: isoNow,
      updatedAt: isoNow,
      completedAt: null,
      now: clock,
    });
  }

  public static restore(
    persisted: OnboardingPersistedState,
    id = 'local-user',
    now?: () => Date,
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
      language: persisted.language || 'en',
      surface: persisted.surface || 'desktop',
      allowLearning: persisted.allowLearning ?? true,
      startedAt: persisted.startedAt,
      updatedAt: persisted.updatedAt,
      completedAt: persisted.completedAt,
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
    return this.language;
  }

  public get Surface(): OnboardingSurface {
    return this.surface;
  }

  public get AllowLearning(): boolean {
    return this.allowLearning;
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
      this.recordEvent(new OnboardingStartedDomainEvent(this.surface, this.language, this.updatedAt));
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
        this.surface,
        this.language,
        this.allowLearning,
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

  public reset(): void {
    const isoNow = this.now().toISOString();
    this.status = 'pending';
    this.step = 1;
    this.profile = null;
    this.posture = null;
    this.linkedProvider = null;
    this.completedAt = null;
    this.updatedAt = isoNow;
    this.recordEvent(new OnboardingResetDomainEvent(isoNow));
  }

  public pullDomainEvents(): OnboardingEvent[] {
    const events = [...this.uncommittedEvents];
    this.uncommittedEvents.length = 0;
    return events;
  }

  public toPersistedState(): OnboardingPersistedState {
    return {
      version: 1,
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
      summary = `Profile ${this.profile?.Id || 'personal'} | ${this.surface} | Language ${this.language}.`;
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
      language: this.language,
      surface: this.surface,
      allowLearning: this.allowLearning,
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
