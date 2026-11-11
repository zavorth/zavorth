/** A failure described by a machine-readable code and a human-readable message. */
export interface DomainError {
  readonly code: string;
  readonly message: string;
}

/**
 * The outcome of an operation: either a value, or a typed failure.
 *
 * The error type is a parameter so that a layer can narrow `code` to its own
 * closed vocabulary without losing the shared shape.
 */
export type DomainResult<T, E extends DomainError = DomainError> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };
