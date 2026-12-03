import type {
  Channel,
  ClientId,
  ConversationElementContext,
  ConversationTarget,
  Message,
  MessageId,
  UserId,
} from '@zavorth/gateway-client-core';

export function conversationMessageId(clientId: ClientId): MessageId {
  return `message-${clientId}` as MessageId;
}

export function channelForTarget(
  target: ConversationTarget,
  actorId: UserId,
  createdAt = Date.now(),
): Channel {
  return {
    id: target.id,
    orgId: target.orgId,
    backend: target.backend,
    kind: target.kind === 'direct' ? 'dm' : 'channel',
    name: target.id,
    visibility: 'private',
    audienceRoleIds: [],
    memberSessionIds: target.kind === 'direct' ? [target.sessionId] : target.memberSessionIds,
    createdByUserId: actorId,
    createdAt,
    updatedAt: createdAt,
    ...(target.kind === 'direct'
      ? {
          sessionId: target.sessionId,
          dmKey: `u:${actorId}|a:${target.sessionId}`,
        }
      : {}),
  };
}

export function messageForSubmission(input: {
  readonly target: ConversationTarget;
  readonly actorId: UserId;
  readonly clientId: ClientId;
  readonly body: string;
  readonly createdAt: number;
  readonly elementContext?: ConversationElementContext;
}): Message {
  return {
    id: conversationMessageId(input.clientId),
    orgId: input.target.orgId,
    channelId: input.target.id,
    clientId: input.clientId,
    author: { type: 'person', id: input.actorId },
    role: 'user',
    body: input.body,
    createdAt: input.createdAt,
    updatedAt: input.createdAt,
    ...(input.elementContext ? { metadata: { elementContext: input.elementContext } } : {}),
  };
}
