export type DecisionErrorCode =
  | 'not_found'
  | 'forbidden'
  | 'conflict'
  | 'invalid_transition'
  | 'expired'
  | 'validation'
  | 'pending'
  | 'rate_limited';

export class DecisionError extends Error {
  readonly code: DecisionErrorCode;

  constructor(code: DecisionErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'DecisionError';
    this.code = code;
  }
}

/**
 * Explicit error indicating execution failed before producing any external side
 * effect, allowing a safe retry from `failed`.
 */
export class DecisionPreExecutionError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'DecisionPreExecutionError';
  }
}

/**
 * Explicit error indicating execution may have produced an external side effect
 * and must transition to `uncertain` until explicitly reconciled.
 */
export class DecisionAmbiguousOutcomeError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'DecisionAmbiguousOutcomeError';
  }
}
