/** The kind of principal that produced a decision, a receipt or a request. */
export type ActorKind = 'user' | 'agent' | 'service';

/**
 * A reference to the principal behind a decision, a receipt or a request.
 *
 * The label is optional because a machine-readable id is always enough to
 * resolve the principal later.
 */
export interface ActorRef {
  readonly kind: ActorKind;
  readonly id: string;
  readonly label?: string | undefined;
}
