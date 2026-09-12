export type ActorKind = 'owner' | 'guest' | 'peer-agent';
export type ActorStatus = 'active' | 'paused' | 'blocked' | 'revoked';

/**
 * Immutable canonical actor identity representing a resident, guest, or peer agent in Zavorth Casa.
 */
export interface ActorIdentity {
  readonly actorId: string;
  readonly surface: string;
  readonly platformActorRef: string;
  readonly displayName: string;
  readonly kind: ActorKind;
  readonly status: ActorStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}
