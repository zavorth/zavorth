export type ActorKind = 'user' | 'guest' | 'peer-agent';
export type ActorStatus = 'active' | 'paused' | 'blocked' | 'revoked';
export type ActorInteractionScope = 'local' | 'house' | 'federated' | 'global';
export type ActorRole = 'owner' | 'admin' | 'member';

export type KnownActorPermission = 
  | 'execute_tool' 
  | 'manage_system' 
  | 'manage_actors' 
  | 'manage_surfaces' 
  | '*';

export type ActorPermission = KnownActorPermission | (string & {});

export interface ActorTopologyMetadata {
  readonly uri: string;
  readonly interactionScope: ActorInteractionScope;
  readonly houseId?: string;
  readonly sharedWithHouse?: boolean;
}

/**
 * Immutable canonical actor identity representing a resident, guest, or peer agent in Zavorth Casa.
 */
export interface ActorIdentity {
  readonly actorId: string;
  readonly surface: string;
  readonly platformActorRef: string;
  readonly displayName: string;
  readonly kind: ActorKind;
  readonly role: ActorRole;
  readonly permissions: readonly ActorPermission[];
  readonly status: ActorStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly topology?: ActorTopologyMetadata;
  readonly context?: {
    readonly chatType?: 'private' | 'group' | 'channel';
    readonly groupId?: string;
  };
  readonly metadata?: Readonly<Record<string, unknown>>;
}
