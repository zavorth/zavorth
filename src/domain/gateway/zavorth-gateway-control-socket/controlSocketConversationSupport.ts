/**
 * Conversation-plane persistence and projection helpers shared by the control
 * socket. Keeps application services and durable store wiring in one place so
 * conversation handlers never assemble their own dependencies.
 */
import path from 'node:path';
import { envEntry } from '@zavorth/config/processEnvironment.js';
import type { GatewayControlSocketDeps } from './controlSocketTypes.js';
import type {
  ConversationId,
  ConversationMemberRole,
  ConversationMemberType,
  MessageId,
  OrgId,
  UserId,
} from '../../../../packages/gateway-client-core/src/protocol.js';
import {
  GatewayConversationError,
  GatewayConversationService,
  requireConversationMemberRole,
  requireConversationMemberType,
  type ConversationAuthContext,
  type ConversationSendReceipt,
} from '../application/GatewayConversationService.js';
import {
  GatewayConversationRealtimeService,
  type ChannelReadState,
  type ThreadReadState,
} from '../application/GatewayConversationRealtimeService.js';
import { GatewayThreadPinFollowService } from '../application/GatewayThreadPinFollowService.js';
import { SqliteGatewayConversationStore } from '../infrastructure/SqliteGatewayConversationStore.js';
import { readString } from './conversationRealtimeValidation.js';

let defaultGatewayConversationStore: SqliteGatewayConversationStore | null = null;
let defaultGatewayConversationService: GatewayConversationService | null = null;
let defaultGatewayThreadService: GatewayThreadPinFollowService | null = null;
const defaultGatewayRealtimeServices = new WeakMap<
  GatewayConversationService,
  GatewayConversationRealtimeService
>();

function resolveConversationStore(): SqliteGatewayConversationStore {
  if (!defaultGatewayConversationStore) {
    const dbPath = envEntry('ZAVORTH_GATEWAY_CONVERSATIONS_DB')?.trim()
      || path.join(process.cwd(), 'data', 'runtime', 'gateway-conversations.sqlite');
    defaultGatewayConversationStore = new SqliteGatewayConversationStore(dbPath);
  }
  return defaultGatewayConversationStore;
}

export function resolveConversationService(deps: GatewayControlSocketDeps): GatewayConversationService {
  if (deps.conversationService) return deps.conversationService;
  if (!defaultGatewayConversationService) {
    defaultGatewayConversationService = new GatewayConversationService({
      store: resolveConversationStore(),
    });
  }
  return defaultGatewayConversationService;
}

export function resolveRealtimeService(deps: GatewayControlSocketDeps): GatewayConversationRealtimeService {
  if (deps.realtimeService) return deps.realtimeService;
  const conversationService = resolveConversationService(deps);
  const existing = defaultGatewayRealtimeServices.get(conversationService);
  if (existing) return existing;
  const realtime = new GatewayConversationRealtimeService(conversationService, {
    persistence: conversationService.store,
  });
  defaultGatewayRealtimeServices.set(conversationService, realtime);
  return realtime;
}

export function publishConversationSendReceipt(
  deps: GatewayControlSocketDeps,
  ctx: ConversationAuthContext,
  input: {
    readonly conversationId: ConversationId;
    readonly threadId: string | null;
    readonly receipt: ConversationSendReceipt;
  },
): void {
  if (input.receipt.replayed) return;
  const result = input.receipt.result;
  const record = result && typeof result === 'object'
    ? (result as Record<string, unknown>)
    : {};
  // A delivery that reports failure must never surface a ghost message.
  if (record.ok === false) return;
  const messageId = typeof record.messageId === 'string' ? record.messageId.trim() : '';
  // Publication is only truthful when delivery reports the persisted message id;
  // never invent an id for the realtime event.
  if (!messageId) return;
  resolveRealtimeService(deps).recordMessageCreated({
    id: messageId as MessageId,
    orgId: ctx.orgId,
    conversationId: input.conversationId,
    threadId: input.threadId ? (input.threadId as MessageId) : null,
    authorType: 'person',
    authorId: ctx.userId,
    createdAt: Date.now(),
  });
}

export function resolveThreadService(deps: GatewayControlSocketDeps): GatewayThreadPinFollowService {
  if (deps.threadService) return deps.threadService;
  if (!defaultGatewayThreadService) {
    defaultGatewayThreadService = new GatewayThreadPinFollowService(
      resolveConversationService(deps),
      resolveRealtimeService(deps),
      () => Date.now(),
      resolveConversationStore(),
    );
  }
  return defaultGatewayThreadService;
}

export function resolveConversationAuthContext(deps: GatewayControlSocketDeps): ConversationAuthContext {
  if (deps.getAuthContext) {
    return deps.getAuthContext();
  }
  const authenticatedUserId = deps.getUserId()?.trim();
  if (deps.localOwnerMode === true && !authenticatedUserId) {
    return {
      userId: 'user-local' as UserId,
      orgId: 'org-personal' as OrgId,
      orgRole: 'owner',
      roles: [],
    };
  }
  if (!authenticatedUserId) {
    throw new GatewayConversationError(
      'forbidden',
      'Authenticated host context is required for multi-tenant conversation operations.',
    );
  }
  return {
    userId: authenticatedUserId as UserId,
    orgId: 'org-personal' as OrgId,
    orgRole: 'member',
    roles: [],
  };
}

interface ConversationMemberInput {
  readonly memberType: ConversationMemberType;
  readonly memberId: string;
  readonly role?: ConversationMemberRole;
  readonly autoReply?: boolean;
}

export function requireBoolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') {
    throw new GatewayConversationError('invalid_params', `${field} must be a boolean.`);
  }
  return value;
}

export function parseConversationMember(value: unknown): ConversationMemberInput {
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const memberId = readString(record.memberId, 'memberId');
  if (!memberId) {
    throw new GatewayConversationError('invalid_params', 'memberId must not be empty.');
  }
  const memberType = requireConversationMemberType(record.memberType);
  const role = record.role === undefined ? undefined : requireConversationMemberRole(record.role);
  const autoReply = record.autoReply === undefined
    ? undefined
    : requireBoolean(record.autoReply, 'autoReply');
  if (memberType !== 'agent' && autoReply !== undefined) {
    throw new GatewayConversationError('invalid_params', 'autoReply is only valid for agent members.');
  }
  return {
    memberType,
    memberId,
    ...(role !== undefined ? { role } : {}),
    ...(autoReply !== undefined ? { autoReply } : {}),
  };
}

export function parseConversationMembers(value: unknown): readonly ConversationMemberInput[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    throw new GatewayConversationError('invalid_params', 'members must be an array.');
  }
  return value.map(parseConversationMember);
}

export function toChannelReads(read: ChannelReadState): {
  readonly orgId: OrgId;
  readonly channelId: ConversationId;
  readonly userId: UserId;
  readonly lastReadMessageId: MessageId | null;
  readonly lastReadAt: number;
  readonly muted: boolean;
  readonly updatedAt: number;
} {
  return {
    orgId: read.orgId,
    channelId: read.conversationId,
    userId: read.userId,
    lastReadMessageId: read.lastReadMessageId,
    lastReadAt: read.lastReadAt,
    muted: read.muted,
    updatedAt: read.updatedAt,
  };
}

export function toThreadReads(read: ThreadReadState): {
  readonly orgId: OrgId;
  readonly channelId: ConversationId;
  readonly threadId: MessageId;
  readonly userId: UserId;
  readonly lastReadMessageId: MessageId | null;
  readonly lastReadAt: number;
  readonly updatedAt: number;
} {
  return {
    orgId: read.orgId,
    channelId: read.conversationId,
    threadId: read.threadId,
    userId: read.userId,
    lastReadMessageId: read.lastReadMessageId,
    lastReadAt: read.lastReadAt,
    updatedAt: read.updatedAt,
  };
}
