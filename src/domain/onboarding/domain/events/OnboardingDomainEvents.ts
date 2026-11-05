import type {
  OnboardingDerivedPosture,
  OnboardingLinkedProvider,
  OnboardingProfileId,
  OnboardingSurface,
} from '../../contracts/OnboardingContracts.js';

export interface DomainEvent {
  readonly eventName: string;
  readonly occurredAt: string;
}

export class OnboardingStartedDomainEvent implements DomainEvent {
  public readonly eventName = 'OnboardingStartedDomainEvent';
  public readonly occurredAt: string;

  constructor(
    public readonly surface: OnboardingSurface,
    public readonly language: string,
    occurredAt?: string,
  ) {
    this.occurredAt = occurredAt || new Date().toISOString();
  }
}

export class ProfileSelectedDomainEvent implements DomainEvent {
  public readonly eventName = 'ProfileSelectedDomainEvent';
  public readonly occurredAt: string;

  constructor(
    public readonly profileId: OnboardingProfileId,
    public readonly posture: OnboardingDerivedPosture,
    occurredAt?: string,
  ) {
    this.occurredAt = occurredAt || new Date().toISOString();
  }
}

export class ProviderLinkedDomainEvent implements DomainEvent {
  public readonly eventName = 'ProviderLinkedDomainEvent';
  public readonly occurredAt: string;

  constructor(
    public readonly provider: OnboardingLinkedProvider,
    occurredAt?: string,
  ) {
    this.occurredAt = occurredAt || new Date().toISOString();
  }
}

export class OnboardingCompletedDomainEvent implements DomainEvent {
  public readonly eventName = 'OnboardingCompletedDomainEvent';
  public readonly occurredAt: string;

  constructor(
    public readonly profileId: OnboardingProfileId,
    public readonly surface: OnboardingSurface,
    public readonly language: string,
    public readonly allowLearning: boolean,
    public readonly posture: OnboardingDerivedPosture,
    public readonly provider: OnboardingLinkedProvider | null,
    occurredAt?: string,
  ) {
    this.occurredAt = occurredAt || new Date().toISOString();
  }
}

export class OnboardingResetDomainEvent implements DomainEvent {
  public readonly eventName = 'OnboardingResetDomainEvent';
  public readonly occurredAt: string;

  constructor(occurredAt?: string) {
    this.occurredAt = occurredAt || new Date().toISOString();
  }
}

export type OnboardingEvent =
  | OnboardingStartedDomainEvent
  | ProfileSelectedDomainEvent
  | ProviderLinkedDomainEvent
  | OnboardingCompletedDomainEvent
  | OnboardingResetDomainEvent;
