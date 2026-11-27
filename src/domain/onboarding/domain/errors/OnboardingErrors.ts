export class OnboardingPersistenceError extends Error {
  public readonly code = 'ONBOARDING_PERSISTENCE_ERROR';

  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'OnboardingPersistenceError';
  }
}

export class OnboardingRevisionConflictError extends Error {
  public readonly code = 'ONBOARDING_REVISION_CONFLICT';

  constructor(
    public readonly expectedRevision: number,
    public readonly actualRevision: number,
  ) {
    super(`Onboarding revision conflict: expected ${expectedRevision}, actual ${actualRevision}.`);
    this.name = 'OnboardingRevisionConflictError';
  }
}

export class OnboardingIdempotencyConflictError extends Error {
  public readonly code = 'ONBOARDING_IDEMPOTENCY_CONFLICT';

  constructor(public readonly actionId: string) {
    super(`Onboarding action id "${actionId}" was already used for a different payload.`);
    this.name = 'OnboardingIdempotencyConflictError';
  }
}

export class OnboardingActionValidationError extends Error {
  public readonly code = 'ONBOARDING_ACTION_VALIDATION_ERROR';

  constructor(message: string) {
    super(message);
    this.name = 'OnboardingActionValidationError';
  }
}

export class OnboardingLockTimeoutError extends Error {
  public readonly code = 'ONBOARDING_LOCK_TIMEOUT';

  constructor(scopeKey: string, options?: ErrorOptions) {
    super(`Could not acquire the onboarding lock for scope "${scopeKey}"; another writer holds it.`, options);
    this.name = 'OnboardingLockTimeoutError';
  }
}
