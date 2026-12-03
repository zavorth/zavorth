import type {
  ConversationTarget,
  OrgId,
  UserId,
} from '@zavorth/gateway-client-core';

export type ConversationAction = 'read' | 'write';
export type ConversationActorRole = 'owner' | 'admin' | 'member';
export type ChannelVisibility = 'public' | 'private' | 'role' | 'restricted';

export interface ConversationActor {
  readonly userId: UserId;
  readonly orgId: OrgId;
  readonly role: ConversationActorRole;
  readonly roles?: readonly string[];
}

export interface DirectConversationAccess {
  readonly orgId: OrgId;
  readonly kind: 'direct';
  readonly participantIds: readonly UserId[];
}

export interface ChannelConversationAccess {
  readonly orgId: OrgId;
  readonly kind: 'channel';
  readonly visibility: ChannelVisibility;
  readonly memberIds: readonly UserId[];
  readonly allowedRoles?: readonly string[];
}

export type ConversationAccess = DirectConversationAccess | ChannelConversationAccess;

export interface AuthorizationServiceOptions {
  readonly actor: ConversationActor;
  readonly resolveConversation: (target: ConversationTarget) => ConversationAccess;
}

export interface ConversationAuthorizationPort {
  readonly actorId: UserId;
  authorize(target: ConversationTarget, action: ConversationAction): void;
}

export type AuthorizationErrorCode =
  | 'cross_org'
  | 'direct_forbidden'
  | 'membership_required'
  | 'role_required';

export class AuthorizationError extends Error {
  readonly code: AuthorizationErrorCode;

  constructor(code: AuthorizationErrorCode, message: string) {
    super(message);
    this.name = 'AuthorizationError';
    this.code = code;
  }
}

/** Pure organization and participation policy with no transport or persistence dependency. */
export class AuthorizationService implements ConversationAuthorizationPort {
  readonly #actor: ConversationActor;
  readonly #resolveConversation: (target: ConversationTarget) => ConversationAccess;

  constructor(options: AuthorizationServiceOptions) {
    this.#actor = options.actor;
    this.#resolveConversation = options.resolveConversation;
  }

  get actorId(): UserId {
    return this.#actor.userId;
  }

  authorize(target: ConversationTarget, action: ConversationAction): void {
    const conversation = this.#resolveConversation(target);
    assertSameOrganization(this.#actor, conversation);
    if (conversation.kind === 'direct') {
      assertDirectParticipant(this.#actor, conversation);
      return;
    }
    assertChannelAccess(this.#actor, conversation, action);
  }
}

function assertSameOrganization(actor: ConversationActor, conversation: ConversationAccess): void {
  if (actor.orgId === conversation.orgId) return;
  throw new AuthorizationError('cross_org', 'The actor and conversation belong to different organizations.');
}

function assertDirectParticipant(actor: ConversationActor, conversation: DirectConversationAccess): void {
  if (conversation.participantIds.includes(actor.userId)) return;
  throw new AuthorizationError(
    'direct_forbidden',
    'Direct messages are restricted to their participants; administration never overrides this boundary.',
  );
}

function assertChannelAccess(
  actor: ConversationActor,
  conversation: ChannelConversationAccess,
  action: ConversationAction,
): void {
  const isMember = conversation.memberIds.includes(actor.userId);
  if (action === 'read' && canReadChannel(actor, conversation, isMember)) return;
  if (action === 'write' && canWriteChannel(conversation, isMember)) return;
  throw channelAccessError(actor, conversation);
}

function canReadChannel(
  actor: ConversationActor,
  conversation: ChannelConversationAccess,
  isMember: boolean,
): boolean {
  if (isMember || conversation.visibility === 'public') return true;
  if (actor.role === 'admin' || actor.role === 'owner') return true;
  return conversation.visibility === 'role' && hasAllowedRole(actor, conversation.allowedRoles);
}

function canWriteChannel(conversation: ChannelConversationAccess, isMember: boolean): boolean {
  return conversation.visibility === 'public' || isMember;
}

function hasAllowedRole(actor: ConversationActor, allowedRoles: readonly string[] = []): boolean {
  return (actor.roles ?? []).some((role) => allowedRoles.includes(role));
}

function channelAccessError(
  actor: ConversationActor,
  conversation: ChannelConversationAccess,
): AuthorizationError {
  if (conversation.visibility === 'role' && !hasAllowedRole(actor, conversation.allowedRoles)) {
    return new AuthorizationError('role_required', 'The actor does not have a role allowed in this channel.');
  }
  return new AuthorizationError('membership_required', 'The actor is not allowed to perform this channel action.');
}
