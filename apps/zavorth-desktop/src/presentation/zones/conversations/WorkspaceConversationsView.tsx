import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import { useToast, useTranslator } from '@zavorth/ui';
import { hasCustomDecisionQuestions } from '@zavorth/ui/features/decision';
import type {
  Channel,
  ChannelViewMode,
  ConnectionState,
  ConversationCategory,
  ConversationId,
  ConversationMember,
  ConversationMemberRole,
  ConversationSpace,
  FederatedPeerPingResult,
  GatewayClient,
  HostEndpointCandidate,
  HostTransportAdapterKind,
  Message,
  MessageId,
  OrgId,
  PermissionFlag,
  PermissionOverride,
  PermissionScopeType,
  PermissionTargetType,
  PresenceStatus,
  SessionId,
  SpaceInvite,
  SpaceInviteKind,
  SpaceMember,
  UserId,
} from '@zavorth/gateway-client-core';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { ConversationServiceError } from '@/core/conversation/ConversationService';
import { desktopConversationService } from '@/core/conversation/DesktopConversationService';
import {
  claimRemoteSpaceInvite,
  connectRemoteSpaceClient,
  getActiveRemoteSpaceClient,
  listStoredRemoteSpaces,
  parseInviteUri,
} from '@/core/conversation/RemoteSpaceConnectionService';
import {
  createDesktopOutboxRecovery,
  createDesktopOutboxRecoveryScheduler,
  createDesktopRealtimeClient,
} from '@/core/conversation/DesktopConversationRuntime';
import type { OutboxRecoveryService } from '@/core/conversation/OutboxRecoveryService';
import {
  LOCAL_USER_ID,
  PERSONAL_ORG_ID,
  pendingBotDmStore,
  selectedConversationStore,
} from '@/core/conversation/ConversationStore';
import {
  botsStore,
  chatMessagesStore,
  gatewayConnectionStateStore,
  gatewayGroupsStore,
  loadOlderGatewayMessages,
  sessionSubagentsStore,
} from '@/core/gateway/GatewayStores';
import { getRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';
import {
  botSessionsStore,
  sessionsStore,
} from '@/core/session/SessionBus';
import { $sessionSlices } from '@/core/session/sessionSliceStore';
import { gatewayStatusStore, refreshGatewayStatus } from '@/core/shell/LayoutBus';
import { loadOlderSessionMessages } from '@/core/conversation/SessionConversationHistory';
import type {
  ConversationApprovalItem,
  ApprovalItemExecutionStatus,
  ApprovalSurfaceProjection,
  DecisionAnswerSubmission,
  DecisionQuestionItem,
} from '@/core/approval/ConversationApprovalContract';
import { threadUnreadKey } from '@/core/realtime/RealtimeClient';
import type {
  RealtimeClient,
  RealtimeSnapshotState,
  RealtimeTransportEvent,
  RealtimeTransportPort,
} from '@/core/realtime/RealtimeClient';
import {
  selectDirectConversation,
  selectRoomConversation,
} from '@/core/conversation/ConversationStore';
import { ConversationsShell } from './ConversationsShell';
import type { LiveConversationAgentRun, LiveDelegatedAgentStatus } from './ActiveConversation';
import type { AwaitingReplyItem } from './AwaitingRepliesBar';
import { extractBotExchange } from './BotExchangeMarker';
import type { ThinkingStep } from '../workspace/thinking/ThinkingStepNode';
import type { MentionInboxItem } from './ConversationHeader';
import type { CreateChannelInput, CreateDmInput } from './ConversationList';
import type { SaveCategoryInput } from './CategorySettingsDialog';
import type { ReactionEntry } from './MessageReactions';
import { useConversationText } from './conversationsI18n';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

const GATEWAY_POLL_INTERVAL_MS = 250;
const MAX_GATEWAY_POLL_ATTEMPTS = 20;

interface ConversationApprovalListResult {
  readonly approvals: readonly Record<string, unknown>[];
  readonly presentations?: readonly Record<string, unknown>[];
}

export interface ConversationHostRpcClient extends Pick<
  GatewayClient,
  | 'listThreadMessages'
  | 'replyInThread'
  | 'pinConversationMessage'
  | 'unpinConversationMessage'
  | 'setConversationFollow'
  | 'decideConversationApproval'
  | 'reconcileConversationSubmission'
  | 'sendRoomMessage'
  | 'sendMessage'
> {
  readonly state?: ConnectionState;
  on?(name: 'gateway.ready', handler: (payload: unknown) => void): () => void;
  listConversations?(params?: { readonly spaceId?: string }): Promise<{ readonly conversations: readonly Channel[] }>;
  listCategories?(params?: { readonly spaceId?: string }): Promise<{ readonly categories: readonly ConversationCategory[] }>;
  listSpaces?(): Promise<{ readonly spaces: readonly ConversationSpace[] }>;
  createSpace?(params: {
    readonly name: string;
    readonly description?: string | null;
    readonly icon?: string | null;
    readonly color?: string | null;
    readonly allowExternalZavorthPeers?: boolean;
  }): Promise<{ readonly space: ConversationSpace }>;
  updateSpace?(params: {
    readonly spaceId: string;
    readonly name?: string;
    readonly description?: string | null;
    readonly icon?: string | null;
    readonly color?: string | null;
    readonly allowExternalZavorthPeers?: boolean;
  }): Promise<{ readonly space: ConversationSpace }>;
  listSpaceMembers?(params?: { readonly spaceId?: string }): Promise<{ readonly members: readonly SpaceMember[] }>;
  listTransportEndpoints?(params?: { readonly spaceId?: string; readonly customEndpoint?: string | null }): Promise<{ readonly endpoints: readonly HostEndpointCandidate[] }>;
  deleteSpace?(params: { readonly spaceId: string }): Promise<{ readonly deleted: boolean; readonly spaceId: string }>;
  updateSpaceMemberRole?(params: { readonly spaceId: string; readonly memberType: 'person' | 'zavorth_peer'; readonly memberId: string; readonly role: ConversationMemberRole }): Promise<{ readonly member: SpaceMember }>;
  removeSpaceMember?(params: { readonly spaceId: string; readonly memberType: 'person' | 'zavorth_peer'; readonly memberId: string }): Promise<{ readonly removed: boolean }>;
  pingSpacePeer?(params: { readonly spaceId: string; readonly memberId: string }): Promise<{ readonly ping: FederatedPeerPingResult }>;
  listSpaceInvites?(params?: { readonly spaceId?: string }): Promise<{ readonly invites: readonly SpaceInvite[] }>;
  createSpaceInvite?(params: {
    readonly spaceId?: string;
    readonly kind: SpaceInviteKind;
    readonly role?: ConversationMemberRole;
    readonly label?: string | null;
    readonly expiresInHours?: number | null;
  }): Promise<{ readonly invite: SpaceInvite }>;
  revokeSpaceInvite?(params: { readonly code: string }): Promise<{ readonly ok: boolean }>;
  acceptSpaceInvite?(params: { readonly code: string }): Promise<{ readonly space: ConversationSpace; readonly invite: SpaceInvite }>;
  createCategory?(params: {
    readonly spaceId?: string;
    readonly name: string;
    readonly icon?: string | null;
    readonly color?: string | null;
    readonly defaultVisibility?: 'public' | 'private' | 'role_restricted' | 'user_only';
  }): Promise<{ readonly category: ConversationCategory }>;
  updateCategory?(params: {
    readonly categoryId: string;
    readonly name?: string;
    readonly icon?: string | null;
    readonly color?: string | null;
    readonly defaultVisibility?: 'public' | 'private' | 'role_restricted' | 'user_only';
  }): Promise<{ readonly category: ConversationCategory }>;
  deleteCategory?(params: { readonly categoryId: string }): Promise<{ readonly ok: boolean; readonly categoryId: string }>;
  listPermissionOverrides?(params: {
    readonly scopeType: PermissionScopeType;
    readonly scopeId: string;
  }): Promise<{ readonly overrides: readonly PermissionOverride[] }>;
  setPermissionOverride?(params: {
    readonly scopeType: PermissionScopeType;
    readonly scopeId: string;
    readonly targetType: PermissionTargetType;
    readonly targetId: string;
    readonly allow: readonly PermissionFlag[];
    readonly deny: readonly PermissionFlag[];
  }): Promise<{ readonly override: PermissionOverride }>;
  deletePermissionOverride?(params: {
    readonly scopeType: PermissionScopeType;
    readonly scopeId: string;
    readonly targetType: PermissionTargetType;
    readonly targetId: string;
  }): Promise<{ readonly ok: boolean }>;
  createConversation?(params: {
    readonly id?: string;
    readonly spaceId?: string;
    readonly name: string;
    readonly visibility: 'public' | 'private' | 'role_restricted' | 'user_only';
    readonly topic?: string;
    readonly audienceRoleIds?: readonly string[];
    readonly categoryId?: string | null;
    readonly icon?: string | null;
    readonly color?: string | null;
    readonly defaultView?: ChannelViewMode;
  }): Promise<{ readonly conversation: Channel }>;
  createOrGetDm?(params: {
    readonly participants: readonly { readonly type: 'person' | 'agent'; readonly id: string }[];
    readonly name?: string;
  }): Promise<{ readonly conversation: Channel }>;
  addConversationMember?(params: {
    readonly conversationId: string;
    readonly memberType: 'person' | 'agent';
    readonly memberId: string;
    readonly role?: 'owner' | 'admin' | 'member';
    readonly autoReply?: boolean;
  }): Promise<unknown>;
  removeConversationMember?(params: {
    readonly conversationId: string;
    readonly memberType: 'person' | 'agent';
    readonly memberId: string;
  }): Promise<unknown>;
  updateConversationMember?(params: {
    readonly conversationId: string;
    readonly memberType: 'person' | 'agent';
    readonly memberId: string;
    readonly autoReply?: boolean;
  }): Promise<unknown>;
  listConversationApprovals?(params: {
    readonly conversationId: string;
    readonly surface?: 'desktop';
  }): Promise<ConversationApprovalListResult>;
  reconcileConversationApproval?(params: {
    readonly approvalId: string;
    readonly outcome: 'succeeded' | 'failed';
    readonly error?: string;
  }): Promise<{ readonly approval: Record<string, unknown> }>;
  listDecisions?(params?: {
    readonly conversationId?: string;
    readonly groupKey?: string;
  }): Promise<{ readonly decisions: readonly Record<string, unknown>[] }>;
  answerDecision?(params: {
    readonly decisionId: string;
    readonly revision: number;
    readonly answers: readonly DecisionAnswerSubmission[];
    readonly deny?: boolean;
  }): Promise<{ readonly decision: Record<string, unknown> }>;
  reconcileDecision?(params: {
    readonly decisionId: string;
    readonly outcome: 'completed' | 'failed';
    readonly evidence: string;
  }): Promise<{ readonly decision: Record<string, unknown> }>;
  listPins?(params: {
    readonly conversationId: string;
  }): Promise<{ readonly pins: readonly Record<string, unknown>[] }>;
  listConversationMessages?(params: {
    readonly conversationId: string;
  }): Promise<{ readonly messages: readonly Record<string, unknown>[] }>;
  listFollowedThreads?(): Promise<{ readonly threads: readonly Record<string, unknown>[] }>;
  leaveConversation?(params: { readonly conversationId: string }): Promise<unknown>;
  markConversationRead?(params: {
    readonly conversationId: string;
    readonly lastReadMessageId?: string | null;
  }): Promise<unknown>;
  markThreadRead?(params: {
    readonly conversationId: string;
    readonly threadId: string;
    readonly lastReadMessageId?: string | null;
  }): Promise<unknown>;
  listMessageReactions?(params: {
    readonly conversationId: string;
  }): Promise<{
    readonly reactions: readonly {
      readonly messageId: string;
      readonly emoji: string;
      readonly count: number;
      readonly reacted: boolean;
    }[];
  }>;
  toggleMessageReaction?(params: {
    readonly conversationId: string;
    readonly messageId: string;
    readonly emoji: string;
  }): Promise<{
    readonly reacted: boolean;
    readonly reactions: readonly {
      readonly messageId: string;
      readonly emoji: string;
      readonly count: number;
      readonly reacted: boolean;
    }[];
  }>;
  listMentionNotifications?(params?: {
    readonly unreadOnly?: boolean;
  }): Promise<{ readonly notifications: readonly Record<string, unknown>[] }>;
  markMentionRead?(params: { readonly notificationId: string }): Promise<unknown>;
  listFollows?(): Promise<{ readonly threads: readonly Record<string, unknown>[] }>;
  updateConversation?(params: {
    readonly conversationId: string;
    readonly name?: string;
    readonly topic?: string;
    readonly visibility?: 'public' | 'private' | 'role_restricted' | 'user_only';
    readonly categoryId?: string | null;
    readonly icon?: string | null;
    readonly color?: string | null;
    readonly defaultView?: ChannelViewMode;
    readonly slowmodeSeconds?: number;
    readonly archivedAt?: number | null;
  }): Promise<{ readonly conversation: Record<string, unknown> }>;
  updateConversationMessage?(params: {
    readonly conversationId: string;
    readonly messageId: string;
    readonly body: string;
  }): Promise<{ readonly message: Record<string, unknown> }>;
  deleteConversationMessage?(params: {
    readonly conversationId: string;
    readonly messageId: string;
  }): Promise<{ readonly deleted: boolean; readonly messageId: string }>;
  setConversationTyping?(params: {
    readonly conversationId: string;
    readonly active: boolean;
    readonly threadId?: string | null;
  }): Promise<unknown>;
  call?<T = unknown>(method: string, params: Record<string, unknown>): Promise<T>;
}

export interface WorkspaceConversationsViewProps {
  readonly rpcClient?: ConversationHostRpcClient | null;
  readonly realtimeTransport?: RealtimeTransportPort;
  readonly wsUrl?: string;
  readonly outboxRecovery?: OutboxRecoveryService | null;
}

export type WorkspaceConversationErrorKind =
  | 'disconnected'
  | 'forbidden'
  | 'conflict'
  | 'pending'
  | 'execution_failed'
  | 'unknown';

interface RealtimeConnectionConfig {
  readonly wsUrl: string | null;
  readonly token: string;
}

export function classifyWorkspaceConversationError(
  error: unknown,
): { readonly kind: WorkspaceConversationErrorKind; readonly detail: string } {
  if (error instanceof ConversationServiceError) {
    if (error.code === 'idempotency_conflict') {
      return { kind: 'conflict', detail: error.message };
    }
    if (error.code === 'idempotency_pending' || error.code === 'idempotency_unresolved') {
      return { kind: 'pending', detail: error.message };
    }
  }
  const message = error instanceof Error ? error.message : String(error ?? '');
  const lowered = message.toLowerCase();
  if (lowered.includes('not connected') || lowered.includes('disconnected')) {
    return { kind: 'disconnected', detail: message };
  }
  if (lowered.includes('forbidden') || lowered.includes('unauthorized') || lowered.includes('denied')) {
    return { kind: 'forbidden', detail: message };
  }
  if (lowered.includes('conflict') || lowered.includes('already exists')) {
    return { kind: 'conflict', detail: message };
  }
  if (lowered.includes('in flight') || lowered.includes('ambiguous') || lowered.includes('pending')) {
    return { kind: 'pending', detail: message };
  }
  return { kind: 'unknown', detail: message };
}

/**
 * Productive container connecting ConversationsShell to live Desktop stores,
 * authoritative GatewayClient RPCs, token-authenticated realtime subscriptions,
 * and the lifecycle-owned OutboxRecoveryScheduler.
 */
export const WorkspaceConversationsView: React.FC<WorkspaceConversationsViewProps> = ({
  rpcClient,
  realtimeTransport,
  wsUrl,
  outboxRecovery,
}) => {
  const t = useConversationText();
  const uiT = useTranslator();
  const toast = useToast();
  const groups = useStore(gatewayGroupsStore);
  const sessions = useStore(sessionsStore);
  const botSessions = useStore(botSessionsStore);
  const gatewayMessages = useStore(chatMessagesStore);
  const bots = useStore(botsStore);
  const selected = useStore(selectedConversationStore);
  const gatewayConnectionState = useStore(gatewayConnectionStateStore);
  const gatewayStatus = useStore(gatewayStatusStore);
  const sessionSlices = useStore($sessionSlices);
  const sessionSubagents = useStore(sessionSubagentsStore);

  const [pinnedIds, setPinnedIds] = useState<Set<MessageId>>(() => new Set());
  const [reactionsByMessage, setReactionsByMessage] = useState<Record<string, readonly ReactionEntry[]>>({});
  const [mentionInbox, setMentionInbox] = useState<readonly MentionInboxItem[]>([]);
  const [threadReplyCounts, setThreadReplyCounts] = useState<ReadonlyMap<MessageId, number>>(() => new Map());
  const [remoteChannels, setRemoteChannels] = useState<readonly Channel[]>([]);
  const [categories, setCategories] = useState<readonly ConversationCategory[]>([]);
  const [spaces, setSpaces] = useState<readonly ConversationSpace[]>([]);
  const [activeSpaceId, setActiveSpaceId] = useState<OrgId | null>(() => {
    try {
      const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('zavorth:active-space-id') : null;
      return saved ? (saved as OrgId) : null;
    } catch {
      return null;
    }
  });
  const [hostMessagesByConversation, setHostMessagesByConversation] = useState<
    ReadonlyMap<ConversationId, readonly Message[]>
  >(() => new Map());
  const [activeThreadRoot, setActiveThreadRoot] = useState<Message | null>(null);
  const [threadReplies, setThreadReplies] = useState<Message[]>([]);
  const [followedThreads, setFollowedThreads] = useState<Set<MessageId>>(() => new Set());
  const [hostApprovalsByConversation, setHostApprovalsByConversation] = useState<
    ReadonlyMap<ConversationId, readonly ConversationApprovalItem[]>
  >(() => new Map());
  const [busyApprovals, setBusyApprovals] = useState<Set<string>>(() => new Set());
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [realtimeState, setRealtimeState] = useState<RealtimeSnapshotState | null>(null);
  const [trackedGatewayClient, setTrackedGatewayClient] = useState<ConversationHostRpcClient | null>(
    () => (rpcClient !== undefined ? rpcClient : (getRendererGatewayClient() as ConversationHostRpcClient | null)),
  );
  const [lastReadyClient, setLastReadyClient] = useState<ConversationHostRpcClient | null>(null);
  const [gatewayEpoch, setGatewayEpoch] = useState(0);
  const [actorOrgId, setActorOrgId] = useState<OrgId>(PERSONAL_ORG_ID);
  const [actorUserId, setActorUserId] = useState<UserId>(LOCAL_USER_ID);
  const [hostChannelMapVersion, setHostChannelMapVersion] = useState(0);
  const [approvalRefreshNonce, setApprovalRefreshNonce] = useState(0);

  const realtimeRef = useRef<RealtimeClient | null>(null);
  const realtimeTransportRef = useRef<RealtimeTransportPort | undefined>(realtimeTransport);
  realtimeTransportRef.current = realtimeTransport;
  const hostChannelIdsRef = useRef<Map<ConversationId, ConversationId>>(new Map());
  const ensuringHostChannelRef = useRef<Map<ConversationId, Promise<ConversationId>>>(new Map());
  const approvalDecisionsInFlightRef = useRef<Set<string>>(new Set());
  const syncedKeysRef = useRef<Set<string>>(new Set());
  const activeThreadRootRef = useRef<Message | null>(null);
  activeThreadRootRef.current = activeThreadRoot;
  const prevActiveChannelIdRef = useRef<ConversationId | null>(null);

  useEffect(() => {
    if (rpcClient !== undefined) {
      setTrackedGatewayClient(rpcClient);
      return;
    }
    const current = getRendererGatewayClient() as ConversationHostRpcClient | null;
    setTrackedGatewayClient((prev) => (prev === current ? prev : current));
  }, [rpcClient]);

  useEffect(() => {
    if (rpcClient !== undefined) return;
    if (desktopBridge.isElectron && (!gatewayStatus.connected || !gatewayStatus.url)) {
      void refreshGatewayStatus();
    }

    const unsubIpc = desktopBridge.onIpc<{ readonly state?: ConnectionState }>(
      'gateway:state-change',
      (payload) => {
        const current = getRendererGatewayClient() as ConversationHostRpcClient | null;
        setTrackedGatewayClient(current);
        setGatewayEpoch((prev) => prev + 1);
        if (desktopBridge.isElectron && payload?.state === 'connected') {
          void refreshGatewayStatus();
        }
      },
    );

    return () => {
      unsubIpc();
    };
  }, [gatewayStatus.connected, gatewayStatus.url, rpcClient]);

  useEffect(() => {
    const current =
      rpcClient !== undefined
        ? rpcClient
        : (getRendererGatewayClient() as ConversationHostRpcClient | null);
    if (current && current !== trackedGatewayClient) {
      setTrackedGatewayClient(current);
    }

    const unsubReady =
      current && typeof current.on === 'function'
        ? current.on('gateway.ready', () => {
            setLastReadyClient(current);
            setGatewayEpoch((prev) => prev + 1);
            if (desktopBridge.isElectron) {
              void refreshGatewayStatus();
            }
          })
        : () => {};

    if (rpcClient !== undefined) {
      return () => {
        unsubReady();
      };
    }

    const needsWatcher =
      !current ||
      (current.state !== 'connected' &&
        lastReadyClient !== current &&
        gatewayConnectionState !== 'connected' &&
        !gatewayStatus.connected);

    if (!needsWatcher) {
      return () => {
        unsubReady();
      };
    }

    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const pollForConnection = (): void => {
      if (cancelled) return;
      const found = getRendererGatewayClient() as ConversationHostRpcClient | null;
      if (found && found !== trackedGatewayClient) {
        setTrackedGatewayClient(found);
        setGatewayEpoch((prev) => prev + 1);
        return;
      }
      if (found && found.state === 'connected') {
        setGatewayEpoch((prev) => prev + 1);
        return;
      }
      attempts += 1;
      if (attempts >= MAX_GATEWAY_POLL_ATTEMPTS) return;
      timer = setTimeout(pollForConnection, GATEWAY_POLL_INTERVAL_MS);
    };

    timer = setTimeout(pollForConnection, GATEWAY_POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      if (timer !== null) clearTimeout(timer);
      unsubReady();
    };
  }, [
    gatewayConnectionState,
    gatewayStatus.connected,
    lastReadyClient,
    rpcClient,
    trackedGatewayClient,
  ]);

  const activeRpcClient =
    rpcClient !== undefined
      ? rpcClient
      : ((getRendererGatewayClient() as ConversationHostRpcClient | null) ?? trackedGatewayClient);

  const isGatewayConnected = useMemo(() => {
    if (!activeRpcClient) return false;
    if (activeRpcClient.state === 'connected' || lastReadyClient === activeRpcClient) {
      return true;
    }
    if (rpcClient !== undefined && activeRpcClient.state === undefined) {
      return true;
    }
    if (activeRpcClient.state === 'disconnected' || activeRpcClient.state === 'failed') {
      return false;
    }
    return gatewayConnectionState === 'connected' || gatewayStatus.connected;
  }, [
    activeRpcClient,
    gatewayConnectionState,
    gatewayStatus.connected,
    lastReadyClient,
    rpcClient,
  ]);

  const resolveClient = useCallback((): ConversationHostRpcClient | null => {
    const remoteClient = getActiveRemoteSpaceClient(activeSpaceId) as ConversationHostRpcClient | null;
    if (remoteClient) return remoteClient;
    if (!isGatewayConnected) return null;
    return activeRpcClient;
  }, [activeRpcClient, activeSpaceId, isGatewayConnected]);

  const realtimeConfig = useMemo<RealtimeConnectionConfig>(
    () => resolveRealtimeConnectionConfig(wsUrl, gatewayStatus.url),
    [gatewayStatus.url, wsUrl],
  );

  const ensureHostConversationId = useCallback(
    async (channel: Channel, client: ConversationHostRpcClient): Promise<ConversationId> => {
      const cached = hostChannelIdsRef.current.get(channel.id);
      if (cached) return cached;

      const existingPromise = ensuringHostChannelRef.current.get(channel.id);
      if (existingPromise) return existingPromise;

      const ensureOperation = (async (): Promise<ConversationId> => {
        if (channel.kind === 'dm') {
          const participants = [
            { type: 'person' as const, id: actorUserId },
            { type: 'agent' as const, id: String(channel.sessionId ?? channel.id) },
          ];
          if (client.createOrGetDm) {
            const res = await client.createOrGetDm({ participants, name: channel.name });
            hostChannelIdsRef.current.set(channel.id, res.conversation.id);
            setHostChannelMapVersion((v) => v + 1);
            return res.conversation.id;
          }
          if (client.call) {
            const res = await client.call<{ readonly conversation: Channel }>('conversation.dm', {
              participants,
              name: channel.name,
            });
            hostChannelIdsRef.current.set(channel.id, res.conversation.id);
            setHostChannelMapVersion((v) => v + 1);
            return res.conversation.id;
          }
          return channel.id;
        }

        const createParams = {
          id: channel.id,
          name: channel.name,
          visibility: channel.visibility,
          ...(channel.topic ? { topic: channel.topic } : {}),
          ...(channel.audienceRoleIds.length > 0 ? { audienceRoleIds: channel.audienceRoleIds } : {}),
        };
        if (client.createConversation) {
          try {
            const res = await client.createConversation(createParams);
            hostChannelIdsRef.current.set(channel.id, res.conversation.id);
            setHostChannelMapVersion((v) => v + 1);
            return res.conversation.id;
          } catch (error: unknown) {
            if (isConflictError(error)) {
              hostChannelIdsRef.current.set(channel.id, channel.id);
              setHostChannelMapVersion((v) => v + 1);
              return channel.id;
            }
            throw error;
          }
        }
        if (client.call) {
          try {
            const res = await client.call<{ readonly conversation: Channel }>(
              'conversation.create',
              createParams,
            );
            hostChannelIdsRef.current.set(channel.id, res.conversation.id);
            setHostChannelMapVersion((v) => v + 1);
            return res.conversation.id;
          } catch (error: unknown) {
            if (isConflictError(error)) {
              hostChannelIdsRef.current.set(channel.id, channel.id);
              setHostChannelMapVersion((v) => v + 1);
              return channel.id;
            }
            throw error;
          }
        }
        return channel.id;
      })();

      ensuringHostChannelRef.current.set(channel.id, ensureOperation);
      try {
        return await ensureOperation;
      } finally {
        ensuringHostChannelRef.current.delete(channel.id);
      }
    },
    [actorUserId],
  );

  const formatError = useCallback(
    (error: unknown): string => {
      const classified = classifyWorkspaceConversationError(error);
      if (classified.kind === 'disconnected') return uiT('settings.gateway.disconnected');
      if (classified.kind === 'forbidden') return uiT('onboarding.errors.auth.forbiddenMessage');
      if (classified.kind === 'conflict') return t('conversations.statusConflict');
      if (classified.kind === 'pending') return t('conversations.statusReconcile');
      return uiT('island.actionFailed');
    },
    [t, uiT],
  );
  const formatErrorRef = useRef(formatError);
  formatErrorRef.current = formatError;
  const resolveClientRef = useRef(resolveClient);
  resolveClientRef.current = resolveClient;

  useEffect(() => {
    const activeTransport = realtimeTransportRef.current;
    const shouldRunRealtime =
      isGatewayConnected || activeTransport !== undefined || outboxRecovery !== undefined;
    if (!shouldRunRealtime) {
      syncedKeysRef.current.clear();
      hostChannelIdsRef.current.clear();
      realtimeRef.current = null;
      setRealtimeState(null);
      return;
    }

    let disposed = false;
    let rt: RealtimeClient | null = null;
    let unsubscribe = () => {};

    if (activeTransport || realtimeConfig.wsUrl) {
      const transport =
        activeTransport ??
        new TokenAwareWebSocketRealtimeTransport(
          realtimeConfig.wsUrl!,
          realtimeConfig.token,
          (readyPayload) => {
            if (!disposed) {
              if (readyPayload.orgId) {
                setActorOrgId(readyPayload.orgId as OrgId);
              }
              if (readyPayload.userId) {
                setActorUserId(readyPayload.userId as UserId);
              }
            }
          },
        );
      rt = createDesktopRealtimeClient({
        transport,
        ...(realtimeConfig.wsUrl ? { wsUrl: realtimeConfig.wsUrl } : {}),
        getRpcClient: () => resolveClientRef.current(),
      });
      realtimeRef.current = rt;
      unsubscribe = rt.subscribeListener((snapshot) => {
        if (!disposed) {
          setRealtimeState(snapshot);
          setActorOrgId((prev) => (prev === snapshot.orgId ? prev : snapshot.orgId));
          setActorUserId((prev) => (prev === snapshot.userId ? prev : snapshot.userId));
        }
      });
      rt.connect();
    }

    return () => {
      disposed = true;
      unsubscribe();
      rt?.disconnect();
      if (realtimeRef.current === rt) {
        realtimeRef.current = null;
      }
    };
  }, [
    gatewayEpoch,
    isGatewayConnected,
    outboxRecovery,
    realtimeConfig.token,
    realtimeConfig.wsUrl,
  ]);

  useEffect(() => {
    const activeTransport = realtimeTransportRef.current;
    const shouldRunScheduler =
      isGatewayConnected || activeTransport !== undefined || outboxRecovery !== undefined;
    if (!shouldRunScheduler) return;

    const effectiveRecovery =
      outboxRecovery !== undefined
        ? outboxRecovery
        : createDesktopOutboxRecovery(() => resolveClientRef.current());

    const scheduler = createDesktopOutboxRecoveryScheduler({
      orgId: actorOrgId,
      getClient: () => resolveClientRef.current(),
      ...(realtimeRef.current ? { realtimeClient: realtimeRef.current } : {}),
      recovery: effectiveRecovery,
    });
    scheduler?.start();

    return () => {
      scheduler?.stop();
    };
  }, [actorOrgId, isGatewayConnected, outboxRecovery, realtimeState?.connected]);

  const channels = useMemo<Channel[]>(() => {
    const now = Date.now();
    const roomChannels: Channel[] = groups.map((group) => ({
      id: group.id as unknown as ConversationId,
      orgId: PERSONAL_ORG_ID,
      backend: 'gateway',
      kind: 'channel',
      name: group.title,
      visibility: 'public',
      audienceRoleIds: [],
      memberSessionIds: group.memberIds.map((id) => id as SessionId),
      createdByUserId: actorUserId,
      createdAt: now,
      updatedAt: now,
    }));

    const dmChannels: Channel[] = [...sessions, ...botSessions].map((session) => ({
      id: session.id as unknown as ConversationId,
      orgId: PERSONAL_ORG_ID,
      backend: 'local',
      kind: 'dm',
      name: session.title,
      visibility: 'private',
      audienceRoleIds: [],
      sessionId: session.id as SessionId,
      memberSessionIds: [session.id as SessionId],
      createdByUserId: actorUserId,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
    }));

    const isNonDefaultSpace = Boolean(activeSpaceId && spaces.length > 0 && activeSpaceId !== spaces[0]?.id);
    // Host channels come from the conversation plane and must route through
    // conversation.send; locally synthesized groups keep the legacy room path.
    const hostChannels = remoteChannels.map((channel) => ({
      ...channel,
      deliveryPlane: 'conversation' as const,
    }));
    if (isNonDefaultSpace) {
      // Strictly isolate non-primary Spaces: never bleed default workspace groups/sessions across Spaces!
      return hostChannels.filter((c) => c.orgId === activeSpaceId);
    }

    const mergedById = new Map<string, Channel>();
    for (const hostChannel of hostChannels) {
      mergedById.set(hostChannel.id, hostChannel);
    }
    for (const localChannel of [...roomChannels, ...dmChannels]) {
      if (!mergedById.has(localChannel.id)) {
        mergedById.set(localChannel.id, localChannel);
      }
    }
    return [...mergedById.values()];
  }, [activeSpaceId, actorUserId, botSessions, groups, remoteChannels, sessions, spaces]);

  useEffect(() => {
    const client = resolveClient();
    if (!client) return;

    let cancelled = false;
    void (async () => {
      try {
        try {
          const spListed = client.listSpaces
            ? await client.listSpaces()
            : client.call
              ? await client.call<{ readonly spaces?: readonly ConversationSpace[] }>('space.list', {})
              : null;
          if (!cancelled && spListed?.spaces && spListed.spaces.length > 0) {
            const remoteRecords = listStoredRemoteSpaces();
            const mergedMap = new Map<string, ConversationSpace>();
            for (const sp of spListed.spaces) mergedMap.set(sp.id, sp);
            for (const rec of remoteRecords) {
              if (!mergedMap.has(rec.space.id)) mergedMap.set(rec.space.id, rec.space);
            }
            const nextSpaces = [...mergedMap.values()];
            setSpaces((prev) => {
              if (
                prev.length === nextSpaces.length &&
                prev.every(
                  (item, idx) =>
                    item.id === nextSpaces[idx]?.id &&
                    item.name === nextSpaces[idx]?.name &&
                    item.updatedAt === nextSpaces[idx]?.updatedAt,
                )
              ) {
                return prev;
              }
              return nextSpaces;
            });
            setActiveSpaceId((prev) => prev ?? nextSpaces[0].id);
          }
        } catch (error) { rendererLogger.debug('Older hosts without space.list degrade cleanly.', error); }

        const spaceParam = activeSpaceId ? { spaceId: activeSpaceId } : undefined;
        const listed = client.listConversations
          ? await client.listConversations(spaceParam)
          : client.call
            ? await client.call<{ readonly conversations?: readonly Channel[] }>(
                'conversation.list',
                spaceParam ?? {},
              )
            : null;
        if (cancelled) return;

        try {
          const catListed = client.listCategories
            ? await client.listCategories(spaceParam)
            : client.call
              ? await client.call<{ readonly categories?: readonly ConversationCategory[] }>('category.list', spaceParam ?? {})
              : null;
          if (!cancelled && catListed?.categories) {
            const nextCats = catListed.categories;
            setCategories((prev) => {
              if (
                prev.length === nextCats.length &&
                prev.every(
                  (item, idx) =>
                    item.id === nextCats[idx]?.id &&
                    item.name === nextCats[idx]?.name &&
                    item.updatedAt === nextCats[idx]?.updatedAt,
                )
              ) {
                return prev;
              }
              return nextCats;
            });
          }
        } catch (error) { rendererLogger.debug('Older hosts without category.list degrade cleanly to uncategorized channels.', error); }

        const hostChannels = listed?.conversations ?? [];
        setRemoteChannels((prev) => {
          if (
            prev.length === hostChannels.length &&
            prev.every((item, idx) => item.id === hostChannels[idx]?.id && item.updatedAt === hostChannels[idx]?.updatedAt)
          ) {
            return prev;
          }
          return hostChannels;
        });
        const hostById = new Map<string, Channel>();
        const hostDmByAgent = new Map<string, Channel>();

        for (const hostChannel of hostChannels) {
          hostById.set(hostChannel.id, hostChannel);
          if (hostChannel.kind === 'dm') {
            for (const sid of hostChannel.memberSessionIds ?? []) {
              hostDmByAgent.set(String(sid), hostChannel);
            }
          }
        }

        let mapUpdated = false;
        for (const channel of channels) {
          const syncKey = `${channel.kind}:${channel.id}:${channel.name}`;
          const existing =
            hostById.get(channel.id) ??
            (channel.kind === 'dm'
              ? hostDmByAgent.get(String(channel.sessionId ?? channel.id))
              : undefined);

          if (existing) {
            if (hostChannelIdsRef.current.get(channel.id) !== existing.id) {
              hostChannelIdsRef.current.set(channel.id, existing.id);
              mapUpdated = true;
            }
            syncedKeysRef.current.add(syncKey);
            continue;
          }

          if (syncedKeysRef.current.has(syncKey)) continue;
          await ensureHostConversationId(channel, client);
          syncedKeysRef.current.add(syncKey);
        }

        if (mapUpdated && !cancelled) {
          setHostChannelMapVersion((v) => v + 1);
        }
      } catch (error: unknown) {
        if (!cancelled) {
          rendererLogger.warn('[WorkspaceConversationsView] Host conversation sync failed:', error);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeSpaceId, channels, ensureHostConversationId, gatewayEpoch, isGatewayConnected, resolveClient]);

  const activeChannel = channels.find((c) => c.id === selected?.id) ?? null;
  const activeHostId = activeChannel
    ? (hostChannelIdsRef.current.get(activeChannel.id) ?? activeChannel.id)
    : null;
  const approvalProjectionRefreshKey = activeHostId
    ? (realtimeState?.approvalEventsByConversation.get(activeHostId) ?? [])
        .map((raw) =>
          [raw.id ?? raw.approvalId, raw.status, raw.executionStatus, raw.revision].join(':'),
        )
        .join('|')
    : '';

  useEffect(() => {
    if (!realtimeRef.current?.state.connected || !selected?.id) return;
    const hostId = hostChannelIdsRef.current.get(selected.id) ?? selected.id;
    realtimeRef.current.subscribeChannel(hostId);
  }, [hostChannelMapVersion, realtimeState?.connected, selected?.id]);

  useEffect(() => {
    const nextChannelId = activeChannel?.id ?? null;
    if (prevActiveChannelIdRef.current !== nextChannelId) {
      prevActiveChannelIdRef.current = nextChannelId;
      setActiveThreadRoot(null);
      setThreadReplies([]);
      setPinnedIds(new Set());
    }

    if (!activeChannel) return;
    const client = resolveClientRef.current();
    if (!client) return;

    let cancelled = false;
    void (async () => {
      try {
        const hostId = await ensureHostConversationId(activeChannel, client);
        if (cancelled) return;

        if (realtimeRef.current?.state.connected) {
          realtimeRef.current.subscribeChannel(hostId);
        }

        if (client.listConversationMessages || client.call) {
          try {
            const msgResult = client.listConversationMessages
              ? await client.listConversationMessages({ conversationId: hostId })
              : await client.call!<{ readonly messages?: readonly Record<string, unknown>[] }>(
                  'message.list',
                  { conversationId: hostId },
                );
            if (!cancelled && msgResult && Array.isArray(msgResult.messages)) {
              const normalized: Message[] = msgResult.messages
                .filter((raw) => raw && typeof raw.id === 'string' && !raw.rootMessageId && !raw.threadId)
                .map((raw) => {
                  const authorObj = (raw.author && typeof raw.author === 'object'
                    ? raw.author
                    : null) as { readonly type?: string; readonly id?: string } | null;
                  const authorType =
                    authorObj?.type === 'agent' || raw.authorType === 'agent'
                      ? 'agent'
                      : authorObj?.type === 'system' || raw.authorType === 'system'
                        ? 'system'
                        : 'person';
                  const authorId =
                    typeof authorObj?.id === 'string'
                      ? authorObj.id
                      : typeof raw.authorId === 'string'
                        ? raw.authorId
                        : authorType === 'agent'
                          ? 'agent'
                          : actorUserId;
                  const createdAt = typeof raw.createdAt === 'number' ? raw.createdAt : Date.now();
                  const rawMeta =
                    raw.metadata && typeof raw.metadata === 'object'
                      ? { ...(raw.metadata as Record<string, unknown>) }
                      : {};
                  if (Array.isArray(raw.attachments) && rawMeta.attachments === undefined) {
                    rawMeta.attachments = raw.attachments;
                  }
                  if (Array.isArray(raw.widgetIds) && rawMeta.widgetIds === undefined) {
                    rawMeta.widgetIds = raw.widgetIds;
                  }
                  if (typeof raw.thoughts === 'string' && rawMeta.thinking === undefined) {
                    rawMeta.thinking = raw.thoughts;
                  }
                  if (raw.liveSteps && rawMeta.liveSteps === undefined) {
                    rawMeta.liveSteps = raw.liveSteps;
                  }
                  const hasMeta = Object.keys(rawMeta).length > 0;
                  return {
                    id: raw.id as MessageId,
                    orgId: (typeof raw.orgId === 'string' ? raw.orgId : activeChannel.orgId) as OrgId,
                    channelId: activeChannel.id,
                    author: { type: authorType, id: authorId },
                    role: authorType === 'agent' ? 'assistant' : authorType === 'system' ? 'system' : 'user',
                    body: typeof raw.body === 'string' ? raw.body : String(raw.content ?? ''),
                    ...(hasMeta ? { metadata: rawMeta } : {}),
                    createdAt,
                    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : createdAt,
                  };
                });
              setHostMessagesByConversation((prev) => {
                const next = new Map(prev);
                next.set(activeChannel.id, normalized);
                return next;
              });
            }
          } catch (msgErr: unknown) {
            rendererLogger.warn('[WorkspaceConversationsView] Failed to load host messages:', msgErr);
          }
        }

        const pinsResult = client.listPins
          ? await client.listPins({ conversationId: hostId })
          : client.call
            ? await client.call<{ readonly pins: readonly Record<string, unknown>[] }>('pin.list', {
                conversationId: hostId,
              })
            : null;
        if (!cancelled && pinsResult && Array.isArray(pinsResult.pins)) {
          const nextPins = new Set<MessageId>();
          for (const pin of pinsResult.pins) {
            if (typeof pin.messageId === 'string' && pin.messageId) {
              nextPins.add(pin.messageId as MessageId);
            }
          }
          setPinnedIds(nextPins);
        }

        const followsResult = client.listFollowedThreads
          ? await client.listFollowedThreads()
          : client.listFollows
            ? await client.listFollows()
            : client.call
              ? await client.call<{ readonly threads: readonly Record<string, unknown>[] }>(
                  'follow.list',
                  {},
                )
              : null;
        if (!cancelled && followsResult && Array.isArray(followsResult.threads)) {
          const nextFollows = new Set<MessageId>();
          for (const item of followsResult.threads) {
            if (
              String(item.conversationId ?? '') === hostId &&
              typeof item.threadId === 'string' &&
              item.threadId
            ) {
              nextFollows.add(item.threadId as MessageId);
            }
          }
          setFollowedThreads(nextFollows);
        }

        const [approvalsResult, decisionLoad] = await Promise.all([
          client.listConversationApprovals
            ? client.listConversationApprovals({ conversationId: hostId, surface: 'desktop' })
            : client.call
              ? client.call<ConversationApprovalListResult>(
                  'conversation.approval.list',
                  { conversationId: hostId, surface: 'desktop' },
                )
              : Promise.resolve(null),
          (client.listDecisions
            ? client.listDecisions({ conversationId: hostId })
            : Promise.resolve(null)
          ).then(
            (result) => ({ result }),
            (error: unknown) => ({ error }),
          ),
        ]);
        if (!cancelled) {
          const baseItems =
            approvalsResult && Array.isArray(approvalsResult.approvals)
              ? normalizeApprovalListResult(
                  approvalsResult,
                  activeChannel.orgId,
                  activeChannel.id,
                  actorUserId,
                )
              : [];
          const decisionsResult = 'result' in decisionLoad ? decisionLoad.result : null;
          const decisionItems =
            decisionsResult && Array.isArray(decisionsResult.decisions)
              ? decisionsResult.decisions.map((raw) =>
                  normalizeDecisionRecord(
                    raw,
                    activeChannel.orgId,
                    activeChannel.id,
                    actorUserId,
                  ),
                )
              : [];
          const merged = mergeApprovalsAndDecisions(baseItems, decisionItems);
          if (approvalsResult || decisionsResult) {
            setHostApprovalsByConversation((prev) => {
              const next = new Map(prev);
              next.set(activeChannel.id, merged);
              return next;
            });
          }
          if ('error' in decisionLoad) {
            rendererLogger.warn('[WorkspaceConversationsView] Failed to load decisions:', decisionLoad.error);
            setErrorMessage(formatErrorRef.current(decisionLoad.error));
          }
        }
      } catch (error: unknown) {
        rendererLogger.warn('[WorkspaceConversationsView] Failed to load conversation context:', error);
        if (!cancelled) {
          setErrorMessage(formatErrorRef.current(error));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    activeChannel,
    actorUserId,
    approvalProjectionRefreshKey,
    approvalRefreshNonce,
    ensureHostConversationId,
    gatewayEpoch,
    isGatewayConnected,
    realtimeState?.connected,
  ]);

  const members = useMemo<ConversationMember[]>(() => {
    if (!activeChannel) return [];
    const base: ConversationMember[] = [
      {
        conversationId: activeChannel.id,
        orgId: activeChannel.orgId,
        memberType: 'person',
        memberId: actorUserId,
        role: 'owner',
        joinedAt: activeChannel.createdAt,
      },
    ];
    for (const sid of activeChannel.memberSessionIds ?? []) {
      base.push({
        conversationId: activeChannel.id,
        orgId: activeChannel.orgId,
        memberType: 'agent',
        memberId: sid,
        role: 'member',
        autoReply: true,
        joinedAt: activeChannel.createdAt,
      });
    }
    return base;
  }, [activeChannel, actorUserId]);

  const messages = useMemo<Message[]>(() => {
    if (!activeChannel) return [];
    const hostMsgs = hostMessagesByConversation.get(activeChannel.id) ?? [];
    const buildLocalMetadata = (msg: {
      readonly attachments?: readonly unknown[];
      readonly widgetIds?: readonly string[];
      readonly thoughts?: string;
      readonly liveSteps?: unknown;
      readonly deliveryStatus?: string;
    }): Record<string, unknown> | undefined => {
      const meta: Record<string, unknown> = {};
      if (msg.attachments && msg.attachments.length > 0) meta.attachments = msg.attachments;
      if (msg.widgetIds && msg.widgetIds.length > 0) meta.widgetIds = msg.widgetIds;
      if (msg.thoughts) meta.thinking = msg.thoughts;
      if (msg.liveSteps) meta.liveSteps = msg.liveSteps;
      if (msg.deliveryStatus) meta.deliveryState = msg.deliveryStatus;
      return Object.keys(meta).length > 0 ? meta : undefined;
    };
    const localMsgs: Message[] =
      activeChannel.kind === 'channel'
        ? gatewayMessages.map((msg) => {
            const metadata = buildLocalMetadata(msg as {
              readonly attachments?: readonly unknown[];
              readonly widgetIds?: readonly string[];
              readonly thoughts?: string;
              readonly liveSteps?: unknown;
              readonly deliveryStatus?: string;
            });
            return {
              id: msg.id as MessageId,
              orgId: activeChannel.orgId,
              channelId: activeChannel.id,
              author: {
                type: msg.role === 'user' ? 'person' : msg.role === 'system' ? 'system' : 'agent',
                id: msg.role === 'user' ? actorUserId : msg.author ?? 'agent',
              },
              role: msg.role,
              body: msg.content,
              ...(metadata ? { metadata } : {}),
              createdAt: msg.timestamp,
              updatedAt: msg.timestamp,
            };
          })
        : (() => {
            const localSession = [...sessions, ...botSessions].find((s) => s.id === activeChannel.id);
            return (localSession?.messages ?? []).map((msg) => {
              const metadata = buildLocalMetadata(msg as {
                readonly attachments?: readonly unknown[];
                readonly widgetIds?: readonly string[];
                readonly thoughts?: string;
                readonly liveSteps?: unknown;
                readonly deliveryStatus?: string;
              });
              return {
                id: msg.id as MessageId,
                orgId: activeChannel.orgId,
                channelId: activeChannel.id,
                author: {
                  type: msg.role === 'user' ? 'person' : msg.role === 'system' ? 'system' : 'agent',
                  id: msg.role === 'user' ? actorUserId : localSession?.botId ?? activeChannel.id,
                },
                role: msg.role,
                body: msg.content,
                ...(metadata ? { metadata } : {}),
                createdAt: msg.timestamp,
                updatedAt: msg.timestamp,
              };
            });
          })();
    const byId = new Map<string, Message>();
    for (const m of hostMsgs) byId.set(m.id, m);
    for (const m of localMsgs) {
      const existing = byId.get(m.id);
      if (!existing) {
        byId.set(m.id, m);
      } else if (m.metadata) {
        byId.set(m.id, {
          ...existing,
          metadata: { ...(m.metadata ?? {}), ...(existing.metadata ?? {}) },
        });
      }
    }
    const hostId = hostChannelIdsRef.current.get(activeChannel.id) ?? activeChannel.id;
    const deletedIds = realtimeState?.deletedMessageIds;
    const updatedMap = realtimeState?.updatedMessages;
    const resolved: Message[] = [];
    for (const m of byId.values()) {
      const keyA = `${hostId}::${m.id}`;
      const keyB = `${activeChannel.id}::${m.id}`;
      if (deletedIds?.has(keyA) || deletedIds?.has(keyB)) continue;
      const patch = updatedMap?.get(keyA) ?? updatedMap?.get(keyB);
      if (patch) {
        resolved.push({ ...m, body: patch.body, updatedAt: patch.updatedAt });
      } else {
        resolved.push(m);
      }
    }
    return resolved.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  }, [activeChannel, actorUserId, botSessions, gatewayMessages, hostMessagesByConversation, realtimeState, sessions]);

  const approvals = useMemo<ConversationApprovalItem[]>(() => {
    if (!activeChannel) return [];
    const hostId = hostChannelIdsRef.current.get(activeChannel.id) ?? activeChannel.id;
    const hostItems = hostApprovalsByConversation.get(activeChannel.id) ?? [];
    const hostById = new Map(hostItems.map((item) => [item.id, item]));
    const realtimeEvents = realtimeState?.approvalEventsByConversation.get(hostId) ?? [];
    const mergedById = new Map<string, ConversationApprovalItem>(hostById);

    for (const raw of realtimeEvents) {
      const id = String(raw.id ?? raw.approvalId ?? '');
      if (!id) continue;
      const prev = mergedById.get(id);
      const record = {
        ...(prev ?? {}),
        ...raw,
        id,
      };
      const isDecision = raw.source === 'decision' || typeof raw.decisionState === 'string';
      mergedById.set(
        id,
        isDecision
          ? normalizeDecisionRecord(
              { ...record, state: raw.state ?? raw.decisionState },
              activeChannel.orgId,
              activeChannel.id,
              actorUserId,
            )
          : normalizeApprovalRecord(
              record,
              activeChannel.orgId,
              activeChannel.id,
              actorUserId,
            ),
      );
    }

    return [...mergedById.values()].map((item) => {
      const requester = bots.find((bot) => bot.id === item.requestedBy);
      return requester ? { ...item, requestedByDisplayName: requester.name } : item;
    });
  }, [activeChannel, actorUserId, bots, hostApprovalsByConversation, hostChannelMapVersion, realtimeState]);

  const presenceMap = useMemo<ReadonlyMap<string, PresenceStatus>>(() => {
    const map = new Map<string, PresenceStatus>();
    if (realtimeState) {
      for (const [key, entry] of realtimeState.presenceBySubject.entries()) {
        map.set(key, entry.status);
      }
    }
    return map;
  }, [realtimeState]);

  const handleLoadOlder = (): void => {
    if (!selected) return;
    if (selected.kind === 'channel') {
      void loadOlderGatewayMessages(selected);
    } else {
      void loadOlderSessionMessages(selected.id);
    }
  };

  const handleDecision = async (approvalId: string, decision: 'approve' | 'reject'): Promise<void> => {
    const client = resolveClient();
    if (!client) {
      setErrorMessage(uiT('settings.gateway.disconnected'));
      return;
    }
    if (!activeChannel || approvalDecisionsInFlightRef.current.has(approvalId)) return;

    const existingItem = approvals.find((item) => item.id === approvalId);
    const idempotencyKey = `approval:${existingItem?.orgId ?? activeChannel.orgId}:${approvalId}`;
    approvalDecisionsInFlightRef.current.add(approvalId);
    setBusyApprovals((prev) => new Set(prev).add(approvalId));
    setErrorMessage(null);
    try {
      const res = await client.decideConversationApproval({ approvalId, decision, idempotencyKey });
      const rawApproval = res.approval;
      const updated = normalizeApprovalRecord(
        {
          ...(existingItem ?? {}),
          ...rawApproval,
          id: rawApproval.id ?? approvalId,
        },
        activeChannel.orgId,
        activeChannel.id,
        actorUserId,
      );
      setHostApprovalsByConversation((prev) => {
        const next = new Map(prev);
        const existingList = next.get(activeChannel.id) ?? [];
        const found = existingList.some((item) => item.id === updated.id);
        next.set(
          activeChannel.id,
          found
            ? existingList.map((item) => (item.id === updated.id ? updated : item))
            : [...existingList, updated],
        );
        return next;
      });
      const executionStatus = rawApproval.executionStatus;
      if (executionStatus === 'failed') {
        setErrorMessage(t('conversations.approvedExecutionFailed'));
      } else if (executionStatus === 'indeterminate' || executionStatus === 'unknown') {
        setErrorMessage(t('conversations.stateLabel.uncertain'));
      }
    } catch (error: unknown) {
      rendererLogger.warn('[WorkspaceConversationsView] Failed to decide approval:', error);
      setErrorMessage(formatError(error));
      const hostId = hostChannelIdsRef.current.get(activeChannel.id) ?? activeChannel.id;
      try {
        const refreshed = client.listConversationApprovals
          ? await client.listConversationApprovals({ conversationId: hostId, surface: 'desktop' })
          : client.call
            ? await client.call<ConversationApprovalListResult>(
                'conversation.approval.list',
                { conversationId: hostId, surface: 'desktop' },
              )
            : null;
        if (refreshed && Array.isArray(refreshed.approvals)) {
          const normalized = normalizeApprovalListResult(
            refreshed,
            activeChannel.orgId,
            activeChannel.id,
            actorUserId,
          );
          setHostApprovalsByConversation((prev) => {
            const next = new Map(prev);
            next.set(activeChannel.id, normalized);
            return next;
          });
        }
      } catch (refreshError: unknown) {
        rendererLogger.warn('[WorkspaceConversationsView] Failed to reload approvals after decision error:', refreshError);
      }
    } finally {
      approvalDecisionsInFlightRef.current.delete(approvalId);
      setBusyApprovals((prev) => {
        const next = new Set(prev);
        next.delete(approvalId);
        return next;
      });
    }
  };

  const handleAnswerDecision = async (
    decisionId: string,
    answers: readonly DecisionAnswerSubmission[],
    deny = false,
  ): Promise<void> => {
    const client = resolveClient();
    if (!client) {
      setErrorMessage(uiT('settings.gateway.disconnected'));
      return;
    }
    if (!activeChannel || approvalDecisionsInFlightRef.current.has(decisionId)) return;

    const existingItem = approvals.find((item) => item.id === decisionId);
    const hostId = hostChannelIdsRef.current.get(activeChannel.id) ?? activeChannel.id;
    const realtimeEntries = realtimeState?.approvalEventsByConversation.get(hostId) ?? [];
    const revision = resolveAuthoritativeDecisionRevision(
      decisionId,
      existingItem,
      realtimeEntries,
    );
    if (revision === null) {
      // Fail closed: the authoritative revision is unknown, so answering with a
      // guessed revision would be rejected as stale. Reconcile with the server
      // instead of inventing one.
      setErrorMessage('Decision revision is unknown; reloading the latest decision state.');
      setApprovalRefreshNonce((prev) => prev + 1);
      return;
    }
    approvalDecisionsInFlightRef.current.add(decisionId);
    setBusyApprovals((prev) => new Set(prev).add(decisionId));
    setErrorMessage(null);
    try {
      const res = client.answerDecision
        ? await client.answerDecision({ decisionId, revision, answers, deny })
        : client.call
          ? await client.call<{ readonly decision: Record<string, unknown> }>('decision.answer', {
              decisionId,
              revision,
              answers,
              deny,
            })
          : null;
      if (!res?.decision) {
        throw new Error('Decision answer returned no authoritative decision record.');
      }
      const updated = normalizeDecisionRecord(
        { ...(existingItem ?? {}), ...res.decision, id: res.decision.id ?? decisionId },
        activeChannel.orgId,
        activeChannel.id,
        actorUserId,
      );
      setHostApprovalsByConversation((prev) => {
        const next = new Map(prev);
        const existingList = next.get(activeChannel.id) ?? [];
        const found = existingList.some((item) => item.id === updated.id);
        next.set(
          activeChannel.id,
          found
            ? existingList.map((item) => (item.id === updated.id ? { ...item, ...updated } : item))
            : [...existingList, updated],
        );
        return next;
      });
    } catch (error: unknown) {
      rendererLogger.warn('[WorkspaceConversationsView] Failed to answer decision:', error);
      setErrorMessage(formatError(error));
      // The server rejected the answer (for example a stale revision): reload
      // the authoritative decision state so the operator can retry.
      setApprovalRefreshNonce((prev) => prev + 1);
    } finally {
      approvalDecisionsInFlightRef.current.delete(decisionId);
      setBusyApprovals((prev) => {
        const next = new Set(prev);
        next.delete(decisionId);
        return next;
      });
    }
  };

  const handleRejectApproval = async (approvalId: string): Promise<void> => {
    const existingItem = approvals.find((item) => item.id === approvalId);
    // Custom question sets are denied through the decision answer API: the
    // legacy binary approval facade only decides legacy binary approvals.
    if (existingItem && hasCustomDecisionQuestions(existingItem.questions)) {
      await handleAnswerDecision(approvalId, [], true);
      return;
    }
    await handleDecision(approvalId, 'reject');
  };

  const handleReconcileApproval = async (
    approvalId: string,
    outcome: 'succeeded' | 'failed',
  ): Promise<void> => {
    const client = resolveClient();
    if (!client) {
      setErrorMessage(uiT('settings.gateway.disconnected'));
      return;
    }
    if (!activeChannel || approvalDecisionsInFlightRef.current.has(approvalId)) return;

    const existingItem = approvals.find((item) => item.id === approvalId);
    approvalDecisionsInFlightRef.current.add(approvalId);
    setBusyApprovals((prev) => new Set(prev).add(approvalId));
    setErrorMessage(null);
    try {
      let updated: ConversationApprovalItem | null = null;
      if (existingItem?.source === 'decision') {
        const decisionOutcome = outcome === 'succeeded' ? 'completed' : 'failed';
        const evidence = outcome === 'succeeded'
          ? 'Operator confirmed execution from the Zavorth Desktop decision card.'
          : 'Operator marked execution as failed from the Zavorth Desktop decision card.';
        const res = client.reconcileDecision
          ? await client.reconcileDecision({ decisionId: approvalId, outcome: decisionOutcome, evidence })
          : client.call
            ? await client.call<{ readonly decision: Record<string, unknown> }>(
                'decision.reconcile',
                { decisionId: approvalId, outcome: decisionOutcome, evidence },
              )
            : null;
        if (res?.decision) {
          updated = normalizeDecisionRecord(
            { ...(existingItem ?? {}), ...res.decision, id: res.decision.id ?? approvalId },
            activeChannel.orgId,
            activeChannel.id,
            actorUserId,
          );
        }
      } else {
        const res = client.reconcileConversationApproval
          ? await client.reconcileConversationApproval({ approvalId, outcome })
          : client.call
            ? await client.call<{ readonly approval: Record<string, unknown> }>(
                'conversation.approval.reconcile',
                { approvalId, outcome },
              )
            : null;
        if (res?.approval) {
          updated = normalizeApprovalRecord(
            { ...(existingItem ?? {}), ...res.approval, id: res.approval.id ?? approvalId },
            activeChannel.orgId,
            activeChannel.id,
            actorUserId,
          );
        }
      }
      if (!updated) {
        throw new Error('Reconciliation returned no authoritative approval or decision record.');
      }
      setHostApprovalsByConversation((prev) => {
        const next = new Map(prev);
        const existingList = next.get(activeChannel.id) ?? [];
        const found = existingList.some((item) => item.id === updated.id);
        next.set(
          activeChannel.id,
          found
            ? existingList.map((item) => (item.id === updated.id ? updated : item))
            : [...existingList, updated],
        );
        return next;
      });
    } catch (error: unknown) {
      rendererLogger.warn('[WorkspaceConversationsView] Failed to reconcile approval:', error);
      setErrorMessage(formatError(error));
    } finally {
      approvalDecisionsInFlightRef.current.delete(approvalId);
      setBusyApprovals((prev) => {
        const next = new Set(prev);
        next.delete(approvalId);
        return next;
      });
    }
  };

  const activeHostConversationId = selected
    ? (hostChannelIdsRef.current.get(selected.id) ?? selected.id)
    : null;

  const followedThreadSummaries = useMemo(() => {
    if (!selected || followedThreads.size === 0) return [];
    const hostId = activeHostConversationId ?? selected.id;
    return [...followedThreads].map((threadId) => {
      const rootMsg = messages.find((m) => m.id === threadId);
      const title = rootMsg?.body?.trim() ? rootMsg.body.trim().slice(0, 48) : `#${threadId}`;
      const unreadCount =
        realtimeState?.unreadByThread.get(threadUnreadKey(hostId, threadId)) ?? 0;
      return {
        conversationId: selected.id,
        threadId,
        title,
        unreadCount,
      };
    });
  }, [activeHostConversationId, followedThreads, messages, realtimeState?.unreadByThread, selected]);

  const mentionOptions = useMemo(
    () =>
      members.map((member) => ({
        id: member.memberId,
        handle: member.memberId,
        label: member.memberId,
        type: member.memberType,
      })),
    [members],
  );

  const handleCreateChannel = async (input: CreateChannelInput): Promise<void> => {
    const client = resolveClient();
    if (!client) {
      setErrorMessage(uiT('settings.gateway.disconnected'));
      return;
    }
    setErrorMessage(null);
    try {
      const payload = {
        ...(activeSpaceId ? { spaceId: activeSpaceId } : {}),
        name: input.name,
        visibility: input.visibility,
        ...(input.topic ? { topic: input.topic } : {}),
        ...(input.visibility === 'role_restricted' ? { audienceRoleIds: ['member'] } : {}),
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.icon !== undefined ? { icon: input.icon } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
        ...(input.defaultView !== undefined ? { defaultView: input.defaultView } : {}),
      };
      const created = client.createConversation
        ? await client.createConversation(payload)
        : client.call
          ? await client.call<{ readonly conversation: Channel }>('conversation.create', payload)
          : null;
      const channel = created?.conversation;
      if (!channel) return;
      hostChannelIdsRef.current.set(channel.id, channel.id);
      setHostChannelMapVersion((v) => v + 1);
      setRemoteChannels((prev) => [channel, ...prev.filter((c) => c.id !== channel.id)]);
      selectRoomConversation({
        id: channel.id,
        memberSessionIds: channel.memberSessionIds,
        backend: channel.backend,
        orgId: channel.orgId,
      });
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const handleCreateCategory = async (input: SaveCategoryInput): Promise<void> => {
    const client = resolveClient();
    if (!client) {
      setErrorMessage(uiT('settings.gateway.disconnected'));
      return;
    }
    setErrorMessage(null);
    try {
      const created = client.createCategory
        ? await client.createCategory({ ...(activeSpaceId ? { spaceId: activeSpaceId } : {}), ...input })
        : client.call
          ? await client.call<{ readonly category: ConversationCategory }>('category.create', {
              ...(activeSpaceId ? { spaceId: activeSpaceId } : {}),
              ...input,
            })
          : null;
      if (created?.category) {
        setCategories((prev) => [...prev.filter((c) => c.id !== created.category.id), created.category]);
        toast.success(created.category.name);
      }
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const handleUpdateCategory = async (categoryId: string, input: SaveCategoryInput): Promise<void> => {
    const client = resolveClient();
    if (!client) {
      setErrorMessage(uiT('settings.gateway.disconnected'));
      return;
    }
    setErrorMessage(null);
    try {
      const updated = client.updateCategory
        ? await client.updateCategory({ categoryId, ...input })
        : client.call
          ? await client.call<{ readonly category: ConversationCategory }>('category.update', {
              categoryId,
              ...input,
            })
          : null;
      if (updated?.category) {
        setCategories((prev) =>
          prev.map((c) => (c.id === updated.category.id ? updated.category : c)),
        );
        toast.success(updated.category.name);
      }
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const handleDeleteCategory = async (categoryId: string): Promise<void> => {
    const client = resolveClient();
    if (!client) {
      setErrorMessage(uiT('settings.gateway.disconnected'));
      return;
    }
    setErrorMessage(null);
    try {
      if (client.deleteCategory) {
        await client.deleteCategory({ categoryId });
      } else if (client.call) {
        await client.call('category.delete', { categoryId });
      }
      setCategories((prev) => prev.filter((c) => c.id !== categoryId));
      setRemoteChannels((prev) =>
        prev.map((ch) => (ch.categoryId === categoryId ? { ...ch, categoryId: null } : ch)),
      );
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const handleLoadPermissions = useCallback(
    async (scopeType: PermissionScopeType, scopeId: string): Promise<readonly PermissionOverride[]> => {
      const client = resolveClient();
      if (!client) return [];
      const res = client.listPermissionOverrides
        ? await client.listPermissionOverrides({ scopeType, scopeId })
        : client.call
          ? await client.call<{ readonly overrides?: readonly PermissionOverride[] }>('permission.list', {
              scopeType,
              scopeId,
            })
          : null;
      return res?.overrides ?? [];
    },
    [resolveClient],
  );

  const handleSavePermission = useCallback(
    async (params: {
      readonly scopeType: PermissionScopeType;
      readonly scopeId: string;
      readonly targetType: PermissionTargetType;
      readonly targetId: string;
      readonly allow: readonly PermissionFlag[];
      readonly deny: readonly PermissionFlag[];
    }): Promise<void> => {
      const client = resolveClient();
      if (!client) return;
      if (client.setPermissionOverride) {
        await client.setPermissionOverride(params);
      } else if (client.call) {
        await client.call('permission.set', { ...params });
      }
    },
    [resolveClient],
  );

  const handleSelectSpace = useCallback(
    async (spaceId: OrgId): Promise<void> => {
      setActiveSpaceId(spaceId);
      try {
        localStorage.setItem('zavorth:active-space-id', spaceId);
      } catch (error) { rendererLogger.debug('Ignore storage quota issues.', error); }
      const client = resolveClient();
      if (!client) return;
      try {
        const listed = client.listConversations
          ? await client.listConversations({ spaceId })
          : client.call
            ? await client.call<{ readonly conversations?: readonly Channel[] }>('conversation.list', { spaceId })
            : null;
        const cats = client.listCategories
          ? await client.listCategories({ spaceId })
          : client.call
            ? await client.call<{ readonly categories?: readonly ConversationCategory[] }>('category.list', { spaceId })
            : null;
        const nextChannels = listed?.conversations ?? [];
        setRemoteChannels(nextChannels);
        setCategories(cats?.categories ?? []);
        const firstCh = nextChannels.find((c) => c.kind === 'channel' && !c.archivedAt) ?? nextChannels[0];
        if (firstCh) {
          selectRoomConversation({
            id: firstCh.id,
            memberSessionIds: firstCh.memberSessionIds,
            backend: firstCh.backend,
            orgId: firstCh.orgId,
          });
        }
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : String(err));
      }
    },
    [resolveClient],
  );

  const handleCreateSpace = useCallback(
    async (input: {
      readonly name: string;
      readonly description?: string;
      readonly icon?: string | null;
      readonly color?: string | null;
      readonly allowExternalZavorthPeers?: boolean;
    }): Promise<void> => {
      const client = resolveClient();
      if (!client) return;
      const created = client.createSpace
        ? await client.createSpace(input)
        : client.call
          ? await client.call<{ readonly space: ConversationSpace }>('space.create', { ...input })
          : null;
      if (created?.space) {
        setSpaces((prev) => [...prev.filter((s) => s.id !== created.space.id), created.space]);
        toast.success(created.space.name);
        await handleSelectSpace(created.space.id);
      }
    },
    [resolveClient, handleSelectSpace, toast],
  );

  const handleUpdateSpace = useCallback(
    async (params: {
      readonly spaceId: string;
      readonly name?: string;
      readonly description?: string | null;
      readonly icon?: string | null;
      readonly color?: string | null;
      readonly allowExternalZavorthPeers?: boolean;
      readonly transportAdapter?: HostTransportAdapterKind | null;
      readonly hostEndpoint?: string | null;
    }): Promise<void> => {
      const client = resolveClient();
      if (!client) return;
      const res = client.updateSpace
        ? await client.updateSpace(params)
        : client.call
          ? await client.call<{ readonly space?: ConversationSpace }>('space.update', { ...params })
          : null;
      if (res?.space) {
        setSpaces((prev) => prev.map((s) => (s.id === res.space!.id ? res.space! : s)));
        toast.success(res.space.name);
      }
    },
    [resolveClient, toast],
  );

  const handleLoadSpaceMembers = useCallback(
    async (spaceId: string): Promise<readonly SpaceMember[]> => {
      const client = resolveClient();
      if (!client) return [];
      const res = client.listSpaceMembers
        ? await client.listSpaceMembers({ spaceId })
        : client.call
          ? await client.call<{ readonly members?: readonly SpaceMember[] }>('space.members.list', { spaceId })
          : null;
      return res?.members ?? [];
    },
    [resolveClient],
  );

  const handleLoadTransportEndpoints = useCallback(
    async (spaceId: string): Promise<readonly HostEndpointCandidate[]> => {
      const client = resolveClient();
      if (!client) return [];
      const res = client.listTransportEndpoints
        ? await client.listTransportEndpoints({ spaceId })
        : client.call
          ? await client.call<{ readonly endpoints?: readonly HostEndpointCandidate[] }>('transport.endpoints.list', { spaceId })
          : null;
      return res?.endpoints ?? [];
    },
    [resolveClient],
  );

  const handleDeleteSpace = useCallback(
    async (spaceId: string): Promise<void> => {
      const client = resolveClient();
      if (!client) return;
      const res = client.deleteSpace
        ? await client.deleteSpace({ spaceId })
        : client.call
          ? await client.call<{ readonly deleted?: boolean }>('space.delete', { spaceId })
          : null;
      if (res?.deleted) {
        const remaining = spaces.filter((s) => s.id !== spaceId);
        setSpaces(remaining);
        if (activeSpaceId === spaceId && remaining[0]) {
          await handleSelectSpace(remaining[0].id);
        }
      }
    },
    [activeSpaceId, handleSelectSpace, resolveClient, spaces],
  );

  const handleUpdateSpaceMemberRole = useCallback(
    async (params: {
      readonly spaceId: string;
      readonly memberType: 'person' | 'zavorth_peer';
      readonly memberId: string;
      readonly role: ConversationMemberRole;
    }): Promise<SpaceMember | null> => {
      const client = resolveClient();
      if (!client) return null;
      const res = client.updateSpaceMemberRole
        ? await client.updateSpaceMemberRole(params)
        : client.call
          ? await client.call<{ readonly member?: SpaceMember }>('space.members.updateRole', { ...params })
          : null;
      return res?.member ?? null;
    },
    [resolveClient],
  );

  const handleRemoveSpaceMember = useCallback(
    async (params: {
      readonly spaceId: string;
      readonly memberType: 'person' | 'zavorth_peer';
      readonly memberId: string;
    }): Promise<boolean> => {
      const client = resolveClient();
      if (!client) return false;
      const res = client.removeSpaceMember
        ? await client.removeSpaceMember(params)
        : client.call
          ? await client.call<{ readonly removed?: boolean }>('space.members.remove', { ...params })
          : null;
      return Boolean(res?.removed);
    },
    [resolveClient],
  );

  const handlePingSpacePeer = useCallback(
    async (params: {
      readonly spaceId: string;
      readonly memberId: string;
    }): Promise<FederatedPeerPingResult | null> => {
      const client = resolveClient();
      if (!client) return null;
      const res = client.pingSpacePeer
        ? await client.pingSpacePeer(params)
        : client.call
          ? await client.call<{ readonly ping?: FederatedPeerPingResult }>('space.peer.ping', { ...params })
          : null;
      return res?.ping ?? null;
    },
    [resolveClient],
  );

  const handleLoadSpaceInvites = useCallback(
    async (spaceId: string): Promise<readonly SpaceInvite[]> => {
      const client = resolveClient();
      if (!client) return [];
      const res = client.listSpaceInvites
        ? await client.listSpaceInvites({ spaceId })
        : client.call
          ? await client.call<{ readonly invites?: readonly SpaceInvite[] }>('invite.list', { spaceId })
          : null;
      return res?.invites ?? [];
    },
    [resolveClient],
  );

  const handleCreateSpaceInvite = useCallback(
    async (params: {
      readonly spaceId: string;
      readonly kind: SpaceInviteKind;
      readonly role: ConversationMemberRole;
      readonly label?: string;
      readonly expiresInHours?: number | null;
    }): Promise<SpaceInvite | null> => {
      const client = resolveClient();
      if (!client) return null;
      const res = client.createSpaceInvite
        ? await client.createSpaceInvite(params)
        : client.call
          ? await client.call<{ readonly invite?: SpaceInvite }>('invite.create', { ...params })
          : null;
      return res?.invite ?? null;
    },
    [resolveClient],
  );

  const handleRevokeSpaceInvite = useCallback(
    async (code: string): Promise<void> => {
      const client = resolveClient();
      if (!client) return;
      if (client.revokeSpaceInvite) {
        await client.revokeSpaceInvite({ code });
      } else if (client.call) {
        await client.call('invite.revoke', { code });
      }
    },
    [resolveClient],
  );

  const handleAcceptSpaceInvite = useCallback(
    async (rawCode: string): Promise<void> => {
      const parsed = parseInviteUri(rawCode);
      if (parsed.endpoint) {
        const record = await claimRemoteSpaceInvite({
          endpoint: parsed.endpoint,
          code: parsed.code,
        });
        await connectRemoteSpaceClient(record);
        setSpaces((prev) => [...prev.filter((s) => s.id !== record.space.id), record.space]);
        toast.success(record.space.name);
        await handleSelectSpace(record.space.id);
        return;
      }

      const client = resolveClient();
      if (!client) return;
      const res = client.acceptSpaceInvite
        ? await client.acceptSpaceInvite({ code: rawCode })
        : client.call
          ? await client.call<{ readonly space?: ConversationSpace }>('invite.accept', { code: rawCode })
          : null;
      if (res?.space) {
        setSpaces((prev) => [...prev.filter((s) => s.id !== res.space!.id), res.space!]);
        toast.success(res.space.name);
        await handleSelectSpace(res.space.id);
      }
    },
    [resolveClient, handleSelectSpace, toast],
  );

  const handleDeletePermission = useCallback(
    async (params: {
      readonly scopeType: PermissionScopeType;
      readonly scopeId: string;
      readonly targetType: PermissionTargetType;
      readonly targetId: string;
    }): Promise<void> => {
      const client = resolveClient();
      if (!client) return;
      if (client.deletePermissionOverride) {
        await client.deletePermissionOverride(params);
      } else if (client.call) {
        await client.call('permission.delete', { ...params });
      }
    },
    [resolveClient],
  );

  const handleCreateDm = async (input: CreateDmInput): Promise<void> => {
    const client = resolveClient();
    if (!client) {
      setErrorMessage(uiT('settings.gateway.disconnected'));
      return;
    }
    setErrorMessage(null);
    try {
      const dmParticipants: readonly { readonly type: 'person' | 'agent'; readonly id: string }[] = [
        { type: 'person', id: actorUserId },
        { type: input.participantType, id: input.participantId },
      ];
      const created = client.createOrGetDm
        ? await client.createOrGetDm({
            participants: dmParticipants,
            ...(input.name ? { name: input.name } : {}),
          })
        : client.call
          ? await client.call<{ readonly conversation: Channel }>('conversation.dm', {
              participants: dmParticipants,
              ...(input.name ? { name: input.name } : {}),
            })
          : null;
      const dm = created?.conversation;
      if (!dm) return;
      hostChannelIdsRef.current.set(dm.id, dm.id);
      setHostChannelMapVersion((v) => v + 1);
      setRemoteChannels((prev) => [dm, ...prev.filter((c) => c.id !== dm.id)]);
      selectDirectConversation({
        id: dm.sessionId ?? dm.id,
        backend: dm.backend,
        orgId: dm.orgId,
      });
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const pendingBotDm = useStore(pendingBotDmStore);
  useEffect(() => {
    if (!pendingBotDm) return;
    pendingBotDmStore.set(null);
    void handleCreateDm({
      participantType: 'agent',
      participantId: pendingBotDm.botId,
      name: pendingBotDm.botName,
    });
  }, [pendingBotDm]);

  const handleAddMember = async (input: {
    readonly memberType: 'person' | 'agent';
    readonly memberId: string;
    readonly autoReply?: boolean;
  }): Promise<void> => {
    const client = resolveClient();
    if (!client || !activeChannel || !client.addConversationMember) return;
    const hostId = await ensureHostConversationId(activeChannel, client);
    await client.addConversationMember({
      conversationId: hostId,
      memberType: input.memberType,
      memberId: input.memberId,
      ...(input.autoReply !== undefined ? { autoReply: input.autoReply } : {}),
    });
    if (client.listConversations) {
      const res = await client.listConversations();
      setRemoteChannels(res.conversations);
    }
    toast.success(`${input.memberId}`);
  };

  const handleRemoveMember = async (
    memberType: 'person' | 'agent',
    memberId: string,
  ): Promise<void> => {
    const client = resolveClient();
    if (!client || !activeChannel || !client.removeConversationMember) return;
    const hostId = await ensureHostConversationId(activeChannel, client);
    await client.removeConversationMember({
      conversationId: hostId,
      memberType,
      memberId,
    });
    if (client.listConversations) {
      const res = await client.listConversations();
      setRemoteChannels(res.conversations);
    }
    toast.info(`${memberId}`);
  };

  const handleToggleAutoReply = async (
    memberId: string,
    nextAutoReply: boolean,
  ): Promise<void> => {
    const client = resolveClient();
    if (!client || !activeChannel || !client.updateConversationMember) return;
    const hostId = await ensureHostConversationId(activeChannel, client);
    await client.updateConversationMember({
      conversationId: hostId,
      memberType: 'agent',
      memberId,
      autoReply: nextAutoReply,
    });
    if (client.listConversations) {
      const res = await client.listConversations();
      setRemoteChannels(res.conversations);
    }
  };

  const handleUpdateChannel = async (patch: {
    readonly name?: string;
    readonly topic?: string;
    readonly visibility?: 'public' | 'private' | 'role_restricted';
    readonly categoryId?: string | null;
    readonly icon?: string | null;
    readonly color?: string | null;
    readonly defaultView?: ChannelViewMode;
    readonly slowmodeSeconds?: number;
    readonly archivedAt?: number | null;
  }): Promise<void> => {
    const client = resolveClient();
    if (!client || !activeChannel) {
      setErrorMessage(uiT('settings.gateway.disconnected'));
      return;
    }
    const hostId = await ensureHostConversationId(activeChannel, client);
    if (client.updateConversation) {
      await client.updateConversation({ conversationId: hostId, ...patch });
    } else if (client.call) {
      await client.call('conversation.update', { conversationId: hostId, ...patch });
    }
    if (client.listConversations) {
      const res = await client.listConversations();
      setRemoteChannels(res.conversations);
    }
    toast.success(patch.name?.trim() || activeChannel.name);
  };

  const handleMoveChannelToCategory = async (
    channelId: ConversationId,
    categoryId: string | null,
  ): Promise<void> => {
    const client = resolveClient();
    const targetChannel = channels.find((c) => c.id === channelId);
    if (!client || !targetChannel || targetChannel.kind !== 'channel') return;
    const hostId = await ensureHostConversationId(targetChannel, client);
    if (client.updateConversation) {
      await client.updateConversation({ conversationId: hostId, categoryId });
    } else if (client.call) {
      await client.call('conversation.update', { conversationId: hostId, categoryId });
    }
    if (client.listConversations) {
      const res = await client.listConversations();
      setRemoteChannels(res.conversations);
    }
  };

  const handleLeaveChannel = async (): Promise<void> => {
    const client = resolveClient();
    if (!client || !activeChannel || !client.leaveConversation) return;
    const hostId = await ensureHostConversationId(activeChannel, client);
    await client.leaveConversation({ conversationId: hostId });
    if (client.listConversations) {
      const res = await client.listConversations();
      setRemoteChannels(res.conversations);
    }
    toast.info(activeChannel.name);
  };

  const handleToggleReaction = (messageId: MessageId, emoji: string): void => {
    const client = resolveClient();
    if (!client || !activeChannel || !client.toggleMessageReaction) return;
    void (async () => {
      try {
        const hostId = await ensureHostConversationId(activeChannel, client);
        const res = await client.toggleMessageReaction!({
          conversationId: hostId,
          messageId,
          emoji,
        });
        setReactionsByMessage((prev) => ({
          ...prev,
          [messageId]: res.reactions.map((r) => ({
            emoji: r.emoji,
            count: r.count,
            reacted: r.reacted,
          })),
        }));
      } catch (err) {
        setErrorMessage(formatError(err));
      }
    })();
  };

  const handleMarkMentionRead = (notificationId: string): void => {
    const client = resolveClient();
    setMentionInbox((prev) =>
      prev.map((item) => (item.id === notificationId ? { ...item, read: true } : item)),
    );
    if (!client?.markMentionRead) return;
    void client.markMentionRead({ notificationId }).catch(() => {
      // Ignore transient read-ack failure; server state reconciles on next hydration.
    });
  };

  const handleEditMessage = async (messageId: MessageId, body: string): Promise<void> => {
    const client = resolveClient();
    if (!client || !activeChannel) {
      setErrorMessage(uiT('settings.gateway.disconnected'));
      return;
    }
    const cleanBody = body.trim();
    if (!cleanBody) return;
    try {
      const hostId = await ensureHostConversationId(activeChannel, client);
      const res = client.updateConversationMessage
        ? await client.updateConversationMessage({ conversationId: hostId, messageId, body: cleanBody })
        : client.call
          ? await client.call<{ readonly message: Record<string, unknown> }>('message.update', {
              conversationId: hostId,
              messageId,
              body: cleanBody,
            })
          : null;
      const updatedAt = Number(res?.message?.updatedAt ?? Date.now());
      setHostMessagesByConversation((prev) => {
        const next = new Map(prev);
        const list = next.get(activeChannel.id) ?? [];
        next.set(
          activeChannel.id,
          list.map((m) => (m.id === messageId ? { ...m, body: cleanBody, updatedAt } : m)),
        );
        return next;
      });
    } catch (err) {
      setErrorMessage(formatError(err));
    }
  };

  const handleDeleteMessage = async (messageId: MessageId): Promise<void> => {
    const client = resolveClient();
    if (!client || !activeChannel) {
      setErrorMessage(uiT('settings.gateway.disconnected'));
      return;
    }
    try {
      const hostId = await ensureHostConversationId(activeChannel, client);
      if (client.deleteConversationMessage) {
        await client.deleteConversationMessage({ conversationId: hostId, messageId });
      } else if (client.call) {
        await client.call('message.delete', { conversationId: hostId, messageId });
      }
      setHostMessagesByConversation((prev) => {
        const next = new Map(prev);
        const list = next.get(activeChannel.id) ?? [];
        next.set(
          activeChannel.id,
          list.filter((m) => m.id !== messageId),
        );
        return next;
      });
    } catch (err) {
      setErrorMessage(formatError(err));
    }
  };

  const handleTypingChange = (active: boolean): void => {
    const client = resolveClient();
    if (!client || !activeHostConversationId) return;
    const call = client.setConversationTyping
      ? client.setConversationTyping({ conversationId: activeHostConversationId, active })
      : client.call
        ? client.call('conversation.typing.set', { conversationId: activeHostConversationId, active })
        : null;
    if (call) {
      void call.catch(() => {
        // Non-fatal typing broadcast failure.
      });
    }
  };

  const liveAgentRun = useMemo<LiveConversationAgentRun | null>(() => {
    if (!activeChannel) return null;
    const candidateSessionIds = [
      ...(activeChannel.sessionId ? [activeChannel.sessionId] : []),
      ...(activeChannel.memberSessionIds ?? []),
    ];
    for (const sid of candidateSessionIds) {
      const slice = sessionSlices[sid];
      const subagents = sessionSubagents[sid] ?? slice?.subagents ?? [];
      const hasInProgressStep = Boolean(slice?.liveSteps?.steps.some((s) => s.status === 'in_progress'));
      const isActive = Boolean(slice && (slice.busy || slice.awaitingResponse || hasInProgressStep));
      if (!isActive && subagents.every((sub) => sub.status !== 'running' && sub.status !== 'spawning')) {
        continue;
      }
      const matchedBot =
        bots.find((b) => b.id === sid || b.name.toLowerCase() === (activeChannel.name ?? '').toLowerCase()) ??
        bots[0];
      const steps: ThinkingStep[] = (slice?.toolCalls ?? []).map((tc, idx) => ({
        id: tc.id ?? `tc-${idx}-${tc.toolName}`,
        type: 'execute',
        label: `Used ${tc.toolName}`,
        shortName: tc.toolName,
        output: tc.result,
        status: tc.status === 'running' || tc.status === 'pending' ? 'running' : 'completed',
      }));
      const delegatedTo: LiveDelegatedAgentStatus[] = subagents
        .filter((sub) => sub.status === 'running' || sub.status === 'spawning')
        .map((sub) => ({
          id: sub.id,
          name: sub.name || sub.role || sub.id,
          status: sub.status,
          modelLabel: null,
        }));
      return {
        agentId: matchedBot?.id ?? sid,
        agentName: matchedBot?.name ?? activeChannel.name,
        modelLabel: matchedBot?.modelPreference ?? (slice?.model || null),
        bot: matchedBot,
        thinkingText: slice?.thinking ?? '',
        activeStatusText: slice?.statusMessage ?? undefined,
        steps,
        liveSteps: slice?.liveSteps ?? null,
        delegatedTo,
      };
    }
    return null;
  }, [activeChannel, bots, sessionSlices, sessionSubagents]);

  const awaitingReplies = useMemo<readonly AwaitingReplyItem[]>(() => {
    const items: AwaitingReplyItem[] = [];
    for (const msg of messages) {
      const exchange = extractBotExchange(msg.metadata);
      if (!exchange) continue;
      for (const target of exchange.targets) {
        if (target.status === 'working' || target.status === 'queued') {
          items.push({
            id: `${msg.id}:${target.id}`,
            agentId: target.id,
            agentName: target.name,
            status: target.status,
            preview: target.preview ?? exchange.summary,
          });
        }
      }
    }
    return items;
  }, [messages]);

  const handleSelectBot = (botId: string): void => {
    const matched = bots.find((b) => b.id === botId || b.name.toLowerCase() === botId.toLowerCase());
    pendingBotDmStore.set({
      botId: matched?.id ?? botId,
      botName: matched?.name ?? botId,
    });
  };

  const handleStopAgentRun = (): void => {
    const client = resolveClient();
    if (!client?.call || !activeChannel) return;
    const sessionId = activeChannel.sessionId ?? activeChannel.memberSessionIds?.[0];
    if (!sessionId) return;
    void client.call('chat.abort', { sessionId }).catch(() => {
      // Non-fatal abort request failure.
    });
  };

  const mergedReactionsByMessage = useMemo<Record<string, readonly ReactionEntry[]>>(() => {
    if (!realtimeState?.reactionsByMessage || realtimeState.reactionsByMessage.size === 0) {
      return reactionsByMessage;
    }
    const merged: Record<string, readonly ReactionEntry[]> = { ...reactionsByMessage };
    const hostId = activeHostConversationId ?? activeChannel?.id ?? '';
    const prefix = `${hostId}::`;
    for (const [key, list] of realtimeState.reactionsByMessage.entries()) {
      if (key.startsWith(prefix)) {
        const msgId = key.slice(prefix.length);
        merged[msgId] = list;
      }
    }
    return merged;
  }, [activeChannel?.id, activeHostConversationId, reactionsByMessage, realtimeState]);

  // Auto-mark active conversation read when messages are visible so unread badges clear in real time.
  const lastVisibleMessageId = messages.length > 0 ? messages[messages.length - 1]!.id : null;
  useEffect(() => {
    const client = resolveClient();
    if (!client?.markConversationRead || !activeHostConversationId || !lastVisibleMessageId) return;
    const unread = realtimeState?.unreadByConversation.get(activeHostConversationId) ?? 0;
    if (unread <= 0) return;
    void client
      .markConversationRead({
        conversationId: activeHostConversationId,
        lastReadMessageId: lastVisibleMessageId,
      })
      .catch(() => {
        // Non-fatal: unread reconciles on next event.
      });
  }, [activeHostConversationId, lastVisibleMessageId, realtimeState]);

  // Hydrate persisted SQLite reactions and mention notifications when active conversation changes.
  useEffect(() => {
    const client = resolveClient();
    if (!client || !activeHostConversationId) {
      setReactionsByMessage({});
      return;
    }
    let cancelled = false;
    if (client.listMessageReactions) {
      void client
        .listMessageReactions({ conversationId: activeHostConversationId })
        .then((res) => {
          if (cancelled) return;
          const grouped: Record<string, ReactionEntry[]> = {};
          for (const entry of res.reactions) {
            const list = grouped[entry.messageId] ?? [];
            list.push({ emoji: entry.emoji, count: entry.count, reacted: entry.reacted });
            grouped[entry.messageId] = list;
          }
          setReactionsByMessage(grouped);
        })
        .catch(() => {});
    }
    if (client.listMentionNotifications) {
      void client
        .listMentionNotifications({ unreadOnly: false })
        .then((res) => {
          if (cancelled) return;
          setMentionInbox(
            res.notifications.map((raw, idx) => ({
              id: String(raw.id ?? `mention-${idx}`),
              conversationId: String(raw.conversationId ?? activeHostConversationId),
              messageId: String(raw.messageId ?? '') as MessageId,
              authorId: String(raw.authorId ?? 'agent'),
              read: Boolean(raw.read),
              createdAt: Number(raw.createdAt ?? Date.now()),
            })),
          );
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [activeHostConversationId]);

  return (
    <ConversationsShell
      channels={channels}
      categories={categories}
      spaces={spaces}
      activeSpaceId={activeSpaceId}
      onSelectSpace={(id) => void handleSelectSpace(id)}
      onCreateSpace={handleCreateSpace}
      onUpdateSpace={handleUpdateSpace}
      onLoadSpaceMembers={handleLoadSpaceMembers}
      onLoadTransportEndpoints={handleLoadTransportEndpoints}
      onDeleteSpace={handleDeleteSpace}
      onUpdateSpaceMemberRole={handleUpdateSpaceMemberRole}
      onRemoveSpaceMember={handleRemoveSpaceMember}
      onPingSpacePeer={handlePingSpacePeer}
      onLoadSpaceInvites={handleLoadSpaceInvites}
      onCreateSpaceInvite={handleCreateSpaceInvite}
      onRevokeSpaceInvite={handleRevokeSpaceInvite}
      onAcceptSpaceInvite={handleAcceptSpaceInvite}
      members={members}
      messages={messages}
      followedThreads={followedThreadSummaries}
      pinnedMessageIds={pinnedIds}
      threadReplyCounts={threadReplyCounts}
      reactionsByMessage={mergedReactionsByMessage}
      mentions={mentionInbox}
      approvals={approvals}
      busyApprovalIds={busyApprovals}
      unreadByConversation={realtimeState?.unreadByConversation}
      presenceBySubject={presenceMap}
      typers={
        activeHostConversationId
          ? (realtimeState?.typingByConversation.get(activeHostConversationId) ?? [])
          : []
      }
      liveAgentRun={liveAgentRun}
      awaitingReplies={awaitingReplies}
      mentionOptions={mentionOptions}
      error={errorMessage}
      reconnecting={realtimeState !== null && !realtimeState.connected}
      onTypingChange={handleTypingChange}
      onStopAgentRun={handleStopAgentRun}
      onSelectBot={handleSelectBot}
      onCreateChannel={handleCreateChannel}
      onCreateDm={handleCreateDm}
      onCreateCategory={handleCreateCategory}
      onUpdateCategory={handleUpdateCategory}
      onDeleteCategory={handleDeleteCategory}
      onMoveChannelToCategory={handleMoveChannelToCategory}
      onLoadPermissions={handleLoadPermissions}
      onSavePermission={handleSavePermission}
      onDeletePermission={handleDeletePermission}
      onUpdateChannel={handleUpdateChannel}
      onAddMember={handleAddMember}
      onRemoveMember={handleRemoveMember}
      onToggleAutoReply={handleToggleAutoReply}
      onLeaveChannel={handleLeaveChannel}
      onToggleReaction={handleToggleReaction}
      onMarkMentionRead={handleMarkMentionRead}
      onEditMessage={handleEditMessage}
      onDeleteMessage={handleDeleteMessage}
      activeThread={
        activeThreadRoot
          ? {
              rootMessage: activeThreadRoot,
              replies: threadReplies,
              followed: followedThreads.has(activeThreadRoot.id),
              unreadCount: activeHostConversationId
                ? (realtimeState?.unreadByThread.get(
                    threadUnreadKey(activeHostConversationId, activeThreadRoot.id),
                  ) ?? 0)
                : 0,
            }
          : null
      }
      service={desktopConversationService}
      onLoadOlder={handleLoadOlder}
      onOpenThread={async (msg) => {
        setActiveThreadRoot(msg);
        setThreadReplies([]);
        setErrorMessage(null);
        const client = resolveClient();
        if (!selected || !activeChannel || !client) {
          setErrorMessage(uiT('settings.gateway.disconnected'));
          return;
        }
        try {
          const hostId = await ensureHostConversationId(activeChannel, client);
          const res = await client.listThreadMessages({
            conversationId: hostId,
            rootMessageId: msg.id,
          });
          if (activeThreadRootRef.current?.id !== msg.id) return;
          const mappedReplies = res.messages.map((raw, idx) =>
            mapThreadReplyMessage(raw, selected.orgId, selected.id, msg.id, actorUserId, `reply-${idx}`),
          );
          setThreadReplies(mappedReplies);
          setThreadReplyCounts((prev) => {
            const next = new Map(prev);
            next.set(msg.id, mappedReplies.length);
            return next;
          });
          if (client.markThreadRead) {
            const lastReplyId = mappedReplies.length > 0 ? mappedReplies[mappedReplies.length - 1]!.id : msg.id;
            void client
              .markThreadRead({
                conversationId: hostId,
                threadId: msg.id,
                lastReadMessageId: lastReplyId,
              })
              .catch(() => {});
          }
        } catch (error: unknown) {
          setErrorMessage(formatError(error));
        }
      }}
      onCloseThread={() => {
        setActiveThreadRoot(null);
        setThreadReplies([]);
      }}
      onReplyThread={async (threadId, body) => {
        const client = resolveClient();
        if (!selected || !activeChannel || !client) {
          const message = uiT('settings.gateway.disconnected');
          setErrorMessage(message);
          throw new Error(message);
        }
        setErrorMessage(null);
        try {
          const hostId = await ensureHostConversationId(activeChannel, client);
          const res = await client.replyInThread({
            conversationId: hostId,
            rootMessageId: threadId,
            body,
          });
          const mapped = mapThreadReplyMessage(
            res.message,
            selected.orgId,
            selected.id,
            threadId,
            actorUserId,
            `reply-${Date.now()}`,
          );
          setThreadReplies((prev) =>
            prev.some((existing) => existing.id === mapped.id) ? prev : [...prev, mapped],
          );
        } catch (error: unknown) {
          const formatted = formatError(error);
          setErrorMessage(formatted);
          throw new Error(formatted);
        }
      }}
      onTogglePin={async (id) => {
        const client = resolveClient();
        if (!selected || !activeChannel || !client) {
          setErrorMessage(uiT('settings.gateway.disconnected'));
          return;
        }
        setErrorMessage(null);
        const wasPinned = pinnedIds.has(id);
        try {
          const hostId = await ensureHostConversationId(activeChannel, client);
          if (wasPinned) {
            await client.unpinConversationMessage({ conversationId: hostId, messageId: id });
          } else {
            await client.pinConversationMessage({ conversationId: hostId, messageId: id });
          }
          setPinnedIds((prev) => {
            const next = new Set(prev);
            if (wasPinned) next.delete(id);
            else next.add(id);
            return next;
          });
        } catch (error: unknown) {
          setErrorMessage(formatError(error));
        }
      }}
      onToggleFollowThread={async (id) => {
        const client = resolveClient();
        if (!selected || !activeChannel || !client) {
          setErrorMessage(uiT('settings.gateway.disconnected'));
          return;
        }
        setErrorMessage(null);
        const wasFollowed = followedThreads.has(id);
        try {
          const hostId = await ensureHostConversationId(activeChannel, client);
          await client.setConversationFollow({
            conversationId: hostId,
            threadId: id,
            follow: !wasFollowed,
          });
          setFollowedThreads((prev) => {
            const next = new Set(prev);
            if (wasFollowed) next.delete(id);
            else next.add(id);
            return next;
          });
        } catch (error: unknown) {
          setErrorMessage(formatError(error));
        }
      }}
      onApprove={(id) => void handleDecision(id, 'approve')}
      onReject={(id) => void handleRejectApproval(id)}
      onAnswerDecision={(id, ans, deny) => void handleAnswerDecision(id, ans, deny)}
      onReconcile={(id, outcome) => void handleReconcileApproval(id, outcome)}
    />
  );
};

const TOKEN_WS_RECONNECT_BASE_MS = 500;
const TOKEN_WS_RECONNECT_MAX_MS = 15_000;

export class TokenAwareWebSocketRealtimeTransport implements RealtimeTransportPort {
  readonly #url: string;
  readonly #token: string;
  readonly #onReady?: (payload: { readonly orgId?: string; readonly userId?: string }) => void;
  #socket: WebSocket | null = null;
  #pendingFrames: Record<string, unknown>[] = [];
  #disposed = false;
  #connectSeq = 0;
  #reconnectAttempt = 0;
  #reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  #handlers: {
    readonly onOpen: () => void;
    readonly onClose: () => void;
    readonly onReady?: (payload: { readonly orgId?: OrgId; readonly userId?: UserId }) => void;
    readonly onEvent: (event: RealtimeTransportEvent) => void;
    readonly onResume: (
      events: readonly RealtimeTransportEvent[],
      cursor: number,
      truncated: boolean,
    ) => void;
  } | null = null;

  constructor(
    url: string,
    token: string,
    onReady?: (payload: { readonly orgId?: string; readonly userId?: string }) => void,
  ) {
    this.#url = url;
    this.#token = token;
    this.#onReady = onReady;
  }

  connect(handlers: {
    readonly onOpen: () => void;
    readonly onClose: () => void;
    readonly onReady?: (payload: { readonly orgId?: OrgId; readonly userId?: UserId }) => void;
    readonly onEvent: (event: RealtimeTransportEvent) => void;
    readonly onResume: (
      events: readonly RealtimeTransportEvent[],
      cursor: number,
      truncated: boolean,
    ) => void;
  }): void {
    if (typeof WebSocket === 'undefined') return;
    this.disconnect();
    this.#disposed = false;
    this.#handlers = handlers;
    this.#openWithFreshTicket();
  }

  #openWithFreshTicket(): void {
    const handlers = this.#handlers;
    if (this.#disposed || !handlers || typeof WebSocket === 'undefined') return;
    const seq = ++this.#connectSeq;

    void resolveAuthenticatedRealtimeUrl(this.#url, this.#token).then((connectUrl) => {
      if (this.#disposed || seq !== this.#connectSeq) return;
      const ws = new WebSocket(connectUrl);
      this.#socket = ws;
      ws.addEventListener('open', () => {
        if (this.#socket !== ws) return;
        this.#reconnectAttempt = 0;
        handlers.onOpen();
        const queued = this.#pendingFrames.splice(0);
        for (const frame of queued) {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify(frame));
          }
        }
      });
      ws.addEventListener('close', () => {
        if (this.#socket === ws) {
          this.#socket = null;
        }
        handlers.onClose();
        if (!this.#disposed && seq === this.#connectSeq) {
          this.#scheduleReconnect();
        }
      });
      ws.addEventListener('error', (error) => {
        rendererLogger.warn('[WorkspaceConversationsView] Realtime WebSocket error:', error);
      });
      ws.addEventListener('message', (msg) => {
        try {
          const parsed = JSON.parse(String(msg.data)) as Record<string, unknown>;
          if (parsed.type === 'ready') {
            const payload = {
              orgId: typeof parsed.orgId === 'string' ? (parsed.orgId as OrgId) : undefined,
              userId: typeof parsed.userId === 'string' ? (parsed.userId as UserId) : undefined,
            };
            handlers.onReady?.(payload);
            this.#onReady?.(payload);
          } else if (parsed.type === 'event' && parsed.event && typeof parsed.event === 'object') {
            handlers.onEvent(parsed.event as RealtimeTransportEvent);
          } else if (parsed.type === 'resume' && Array.isArray(parsed.events)) {
            handlers.onResume(
              parsed.events as readonly RealtimeTransportEvent[],
              Number(parsed.cursor ?? 0),
              parsed.truncated === true,
            );
          }
        } catch (error: unknown) {
          rendererLogger.warn('[WorkspaceConversationsView] Ignored malformed realtime frame:', error);
        }
      });
    }).catch(() => {
      if (this.#disposed || seq !== this.#connectSeq) return;
      handlers.onClose();
      this.#scheduleReconnect();
    });
  }

  #scheduleReconnect(): void {
    if (this.#disposed || this.#reconnectTimer !== null) return;
    const delay = Math.min(
      TOKEN_WS_RECONNECT_MAX_MS,
      TOKEN_WS_RECONNECT_BASE_MS * Math.pow(2, Math.min(this.#reconnectAttempt, 6)),
    );
    this.#reconnectAttempt += 1;
    this.#reconnectTimer = setTimeout(() => {
      this.#reconnectTimer = null;
      this.#openWithFreshTicket();
    }, delay);
  }

  disconnect(): void {
    this.#disposed = true;
    this.#connectSeq += 1;
    this.#reconnectAttempt = 0;
    if (this.#reconnectTimer !== null) {
      clearTimeout(this.#reconnectTimer);
      this.#reconnectTimer = null;
    }
    this.#pendingFrames = [];
    if (!this.#socket) return;
    const socket = this.#socket;
    this.#socket = null;
    socket.close();
  }

  send(frame: Record<string, unknown>): void {
    if (this.#socket && this.#socket.readyState === WebSocket.OPEN) {
      this.#socket.send(JSON.stringify(frame));
      return;
    }
    if (this.#socket && this.#socket.readyState === WebSocket.CONNECTING) {
      this.#pendingFrames.push(frame);
    }
  }
}

function appendRealtimeTicket(baseUrl: string, ticket: string): string {
  const parsed = new URL(baseUrl);
  parsed.searchParams.set('ticket', ticket);
  return parsed.toString();
}

async function resolveAuthenticatedRealtimeUrl(baseUrl: string, token: string): Promise<string> {
  if (desktopBridge.isElectron) {
    try {
      const result = await desktopBridge.sendIpc<{ readonly ticket?: unknown; readonly wsUrl?: unknown }>(
        'gateway:realtime-ticket',
      );
      const targetBase =
        typeof result.wsUrl === 'string' && result.wsUrl.trim() ? result.wsUrl : baseUrl;
      return typeof result.ticket === 'string' && result.ticket.trim()
        ? appendRealtimeTicket(targetBase, result.ticket)
        : targetBase;
    } catch (error: unknown) {
      rendererLogger.warn('[WorkspaceConversationsView] Realtime upgrade ticket IPC failed:', error);
      throw error;
    }
  }

  if (!token || typeof fetch !== 'function') {
    return baseUrl;
  }
  try {
    const parsed = new URL(baseUrl);
    const httpBase = `${parsed.protocol === 'wss:' ? 'https:' : 'http:'}//${parsed.host}`;
    const response = await fetch(`${httpBase}/api/auth/ticket`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      rendererLogger.warn(
        `[WorkspaceConversationsView] Realtime upgrade ticket rejected (${response.status})`,
      );
      return baseUrl;
    }
    const body = (await response.json()) as { readonly ticket?: string };
    return body.ticket ? appendRealtimeTicket(baseUrl, body.ticket) : baseUrl;
  } catch (error: unknown) {
    rendererLogger.warn('[WorkspaceConversationsView] Realtime upgrade ticket request failed:', error);
    return baseUrl;
  }
}

function readViteEnv(name: string): string {
  const env = typeof process !== 'undefined' ? process.env : undefined;
  return String(env?.[name] ?? '').trim();
}

function toConversationRealtimeWsUrl(gatewayUrl: string): string | null {
  const trimmed = gatewayUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:') parsed.protocol = 'ws:';
    else if (parsed.protocol === 'https:') parsed.protocol = 'wss:';
    else if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') return null;
    parsed.pathname = '/api/web/conversations/ws';
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return null;
  }
}

function resolveRealtimeConnectionConfig(
  explicitWsUrl: string | undefined,
  statusUrl: string,
): RealtimeConnectionConfig {
  const token = desktopBridge.isElectron ? '' : readViteEnv('VITE_ZAVORTH_GATEWAY_TOKEN');

  if (explicitWsUrl?.trim()) {
    return {
      wsUrl: toConversationRealtimeWsUrl(explicitWsUrl) ?? explicitWsUrl.trim(),
      token,
    };
  }

  const fromStatus = toConversationRealtimeWsUrl(statusUrl);
  if (fromStatus) {
    return { wsUrl: fromStatus, token };
  }

  const fromEnv = toConversationRealtimeWsUrl(readViteEnv('VITE_ZAVORTH_GATEWAY_URL'));
  if (fromEnv) {
    return { wsUrl: fromEnv, token };
  }

  if (typeof window !== 'undefined' && window.location) {
    const { protocol, host, origin } = window.location;
    if ((protocol === 'http:' || protocol === 'https:') && host) {
      return { wsUrl: toConversationRealtimeWsUrl(origin), token };
    }
  }

  return { wsUrl: null, token };
}

function normalizeDecisionQuestions(raw: unknown): readonly DecisionQuestionItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const parsed: DecisionQuestionItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const q = item as Record<string, unknown>;
    const id = typeof q.id === 'string' ? q.id.trim() : '';
    const question = typeof q.question === 'string' ? q.question.trim() : '';
    if (!id || !question) continue;
    const optionsRaw = Array.isArray(q.options) ? q.options : [];
    const options = optionsRaw.flatMap((opt) => {
      if (!opt || typeof opt !== 'object') return [];
      const o = opt as Record<string, unknown>;
      const optId = typeof o.id === 'string' ? o.id.trim() : '';
      const label = typeof o.label === 'string' ? o.label.trim() : '';
      if (!optId || !label) return [];
      return [{
        id: optId,
        label,
        ...(typeof o.description === 'string' && o.description.trim() ? { description: o.description.trim() } : {}),
        ...(o.isRecommended === true ? { isRecommended: true } : {}),
      }];
    });
    parsed.push({
      id,
      question,
      isMultiSelect: q.isMultiSelect === true,
      options,
      allowWriteIn: q.allowWriteIn === true,
      ...(typeof q.writeInPlaceholder === 'string' && q.writeInPlaceholder.trim()
        ? { writeInPlaceholder: q.writeInPlaceholder.trim() }
        : {}),
    });
  }
  return parsed.length > 0 ? parsed : undefined;
}

/**
 * Resolves the authoritative revision used to answer a decision.
 *
 * The realtime event payload carries the revision the server last published
 * for that decision; the host listing carries the revision observed at list
 * time. When neither is known the caller must fail closed instead of
 * answering with a guessed revision.
 */
function resolveAuthoritativeDecisionRevision(
  decisionId: string,
  existingItem: ConversationApprovalItem | undefined,
  realtimeEntries: readonly Readonly<Record<string, unknown>>[],
): number | null {
  const eventRevision = realtimeEntries.find((entry) => {
    const id = String(entry.id ?? entry.approvalId ?? entry.decisionId ?? '');
    return id === decisionId;
  })?.revision;
  if (typeof eventRevision === 'number' && Number.isFinite(eventRevision)) {
    return eventRevision;
  }
  const recordRevision = existingItem?.revision;
  if (typeof recordRevision === 'number' && Number.isFinite(recordRevision)) {
    return recordRevision;
  }
  return null;
}

function normalizeDecisionRecord(
  raw: Record<string, unknown>,
  fallbackOrgId: Channel['orgId'],
  fallbackConversationId: ConversationId,
  fallbackUserId: UserId,
): ConversationApprovalItem {
  const state = typeof raw.state === 'string' ? raw.state : 'pending';
  const status: ConversationApprovalItem['status'] =
    state === 'denied' || state === 'cancelled'
      ? 'rejected'
      : state === 'expired'
        ? 'expired'
        : state === 'answered' || state === 'executing' || state === 'completed' || state === 'failed' || state === 'uncertain'
          ? 'approved'
          : 'pending';
  const executionStatus: ApprovalItemExecutionStatus | undefined =
    state === 'completed'
      ? 'succeeded'
      : state === 'failed'
        ? 'failed'
        : state === 'uncertain'
          ? 'unknown'
          : state === 'executing'
            ? 'executing'
            : undefined;
  const questions = normalizeDecisionQuestions(raw.questions);
  const surfaceProjection = normalizeSurfaceProjection(raw.surfaceProjection);
  const hasSurfaceProjection = raw.surfaceProjection !== undefined && raw.surfaceProjection !== null;
  const surfaceProjectionDegraded =
    raw.surfaceProjectionDegraded === true || (hasSurfaceProjection && !surfaceProjection);
  const answersRaw = Array.isArray(raw.answers) ? raw.answers : [];
  const answers: DecisionAnswerSubmission[] = answersRaw.flatMap((ans) => {
    if (!ans || typeof ans !== 'object') return [];
    const a = ans as Record<string, unknown>;
    const questionId = typeof a.questionId === 'string' ? a.questionId.trim() : '';
    if (!questionId) return [];
    const selectedOptionIds = Array.isArray(a.selectedOptionIds)
      ? a.selectedOptionIds.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      : [];
    return [{
      questionId,
      selectedOptionIds,
      ...(typeof a.writeInText === 'string' && a.writeInText.trim() ? { writeInText: a.writeInText.trim() } : {}),
    }];
  });

  return {
    id: String(raw.id ?? raw.decisionId ?? ''),
    orgId: (typeof raw.orgId === 'string' && raw.orgId ? raw.orgId : fallbackOrgId) as Channel['orgId'],
    conversationId: (
      typeof raw.conversationId === 'string' && raw.conversationId
        ? raw.conversationId
        : fallbackConversationId
    ) as ConversationId,
    messageId: String(raw.correlationId ?? raw.id ?? 'root') as MessageId,
    action: String(raw.title ?? raw.action ?? ''),
    ...(typeof raw.description === 'string' && raw.description.trim() ? { description: raw.description.trim() } : {}),
    ...(typeof raw.purpose === 'string' ? { purpose: raw.purpose } : {}),
    ...(typeof raw.riskLevel === 'string' ? { riskLevel: raw.riskLevel as ConversationApprovalItem['riskLevel'] } : {}),
    ...(typeof raw.revision === 'number' ? { revision: raw.revision } : {}),
    ...(typeof raw.allowDefer === 'boolean' ? { allowDefer: raw.allowDefer } : {}),
    source: 'decision',
    ...(questions ? { questions } : {}),
    ...(answers.length > 0 ? { answers } : {}),
    requestedBy: String(raw.requestedBy ?? ''),
    requestedTo: (
      typeof raw.requestedTo === 'string' && raw.requestedTo ? raw.requestedTo : fallbackUserId
    ) as UserId,
    ...(typeof raw.requestedByDisplayName === 'string' && raw.requestedByDisplayName.trim()
      ? { requestedByDisplayName: raw.requestedByDisplayName.trim() }
      : {}),
    ...(typeof raw.requestedToDisplayName === 'string' && raw.requestedToDisplayName.trim()
      ? { requestedToDisplayName: raw.requestedToDisplayName.trim() }
      : {}),
    status,
    humanWaiting: status === 'pending',
    expiresAt: typeof raw.expiresAt === 'number' ? raw.expiresAt : null,
    createdAt: Number(raw.createdAt ?? raw.requestedAt ?? Date.now()),
    decidedAt: status === 'pending'
      ? null
      : typeof raw.decidedAt === 'number'
        ? raw.decidedAt
        : Number(raw.updatedAt ?? Date.now()),
    decidedBy: null,
    ...(executionStatus ? { executionStatus } : {}),
    ...(raw.executionError !== undefined
      ? { executionError: typeof raw.executionError === 'string' ? raw.executionError : null }
      : {}),
    ...(raw.executedAt !== undefined
      ? { executedAt: typeof raw.executedAt === 'number' ? raw.executedAt : null }
      : {}),
    ...(surfaceProjection ? { surfaceProjection } : {}),
    ...(surfaceProjectionDegraded ? { surfaceProjectionDegraded } : {}),
  };
}

function mergeApprovalsAndDecisions(
  approvals: readonly ConversationApprovalItem[],
  decisions: readonly ConversationApprovalItem[],
): ConversationApprovalItem[] {
  const byId = new Map<string, ConversationApprovalItem>();
  for (const item of approvals) {
    byId.set(item.id, item);
  }
  for (const dec of decisions) {
    if (!dec.id) continue;
    const prev = byId.get(dec.id);
    byId.set(
      dec.id,
      prev
        ? {
            ...prev,
            ...dec,
            action: prev.action || dec.action,
            messageId: prev.messageId || dec.messageId,
            requestedBy: prev.requestedBy || dec.requestedBy,
            requestedTo: prev.requestedTo || dec.requestedTo,
            ...(prev.surfaceProjection ? { surfaceProjection: prev.surfaceProjection } : {}),
            ...(prev.surfaceProjectionDegraded
              ? { surfaceProjectionDegraded: prev.surfaceProjectionDegraded }
              : {}),
          }
        : dec,
    );
  }
  return [...byId.values()];
}

function normalizeApprovalListResult(
  result: ConversationApprovalListResult,
  fallbackOrgId: Channel['orgId'],
  fallbackConversationId: ConversationId,
  fallbackUserId: UserId,
): ConversationApprovalItem[] {
  const projections = new Map<string, unknown>();
  for (const presentation of result.presentations ?? []) {
    const approvalId = String(presentation.approvalId ?? '').trim();
    if (approvalId) {
      projections.set(approvalId, presentation.projection);
    }
  }

  return result.approvals.flatMap((raw) => {
    const approvalId = String(raw.id ?? raw.approvalId ?? '').trim();
    if (!approvalId) return [];
    const surfaceProjection = projections.get(approvalId);
    return [normalizeApprovalRecord(
      surfaceProjection === undefined ? raw : { ...raw, surfaceProjection },
      fallbackOrgId,
      fallbackConversationId,
      fallbackUserId,
    )];
  });
}

function normalizeSurfaceProjection(value: unknown): ApprovalSurfaceProjection | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const candidate = value as Record<string, unknown>;
  if (
    candidate.profileId !== 'desktop' ||
    typeof candidate.usedNativeButtons !== 'boolean' ||
    typeof candidate.text !== 'string'
  ) {
    return undefined;
  }
  return {
    profileId: candidate.profileId,
    usedNativeButtons: candidate.usedNativeButtons,
    text: candidate.text,
  };
}

function normalizeApprovalRecord(
  raw: Record<string, unknown>,
  fallbackOrgId: Channel['orgId'],
  fallbackConversationId: ConversationId,
  fallbackUserId: UserId,
): ConversationApprovalItem {
  const status =
    raw.status === 'approved' || raw.status === 'rejected' || raw.status === 'expired'
      ? raw.status
      : 'pending';
  const surfaceProjection = normalizeSurfaceProjection(raw.surfaceProjection);
  const hasSurfaceProjection = raw.surfaceProjection !== undefined && raw.surfaceProjection !== null;
  const surfaceProjectionDegraded =
    raw.surfaceProjectionDegraded === true || (hasSurfaceProjection && !surfaceProjection);
  const executionStatus =
    raw.executionStatus === 'not_started' ||
    raw.executionStatus === 'executing' ||
    raw.executionStatus === 'succeeded' ||
    raw.executionStatus === 'failed' ||
    raw.executionStatus === 'unknown' ||
    raw.executionStatus === 'indeterminate'
      ? (raw.executionStatus as ApprovalItemExecutionStatus)
      : undefined;
  return {
    id: String(raw.id ?? raw.approvalId ?? ''),
    orgId: (typeof raw.orgId === 'string' && raw.orgId ? raw.orgId : fallbackOrgId) as Channel['orgId'],
    conversationId: (
      typeof raw.conversationId === 'string' && raw.conversationId
        ? raw.conversationId
        : fallbackConversationId
    ) as ConversationId,
    messageId: String(raw.messageId ?? 'root') as MessageId,
    action: String(raw.action ?? raw.toolName ?? ''),
    requestedBy: String(raw.requestedBy ?? ''),
    requestedTo: (
      typeof raw.requestedTo === 'string' && raw.requestedTo ? raw.requestedTo : fallbackUserId
    ) as UserId,
    ...(typeof raw.requestedByDisplayName === 'string' && raw.requestedByDisplayName.trim()
      ? { requestedByDisplayName: raw.requestedByDisplayName.trim() }
      : {}),
    ...(typeof raw.requestedToDisplayName === 'string' && raw.requestedToDisplayName.trim()
      ? { requestedToDisplayName: raw.requestedToDisplayName.trim() }
      : {}),
    status,
    humanWaiting: typeof raw.humanWaiting === 'boolean' ? raw.humanWaiting : status === 'pending',
    expiresAt: typeof raw.expiresAt === 'number' ? raw.expiresAt : null,
    createdAt: Number(raw.createdAt ?? Date.now()),
    decidedAt: typeof raw.decidedAt === 'number' ? raw.decidedAt : null,
    decidedBy: typeof raw.decidedBy === 'string' ? (raw.decidedBy as UserId) : null,
    ...(executionStatus ? { executionStatus } : {}),
    ...(raw.executionError !== undefined
      ? { executionError: typeof raw.executionError === 'string' ? raw.executionError : null }
      : {}),
    ...(raw.executedAt !== undefined
      ? { executedAt: typeof raw.executedAt === 'number' ? raw.executedAt : null }
      : {}),
    ...(typeof raw.stateLabel === 'string' && raw.stateLabel.trim()
      ? { stateLabel: raw.stateLabel.trim() }
      : {}),
    ...(surfaceProjection ? { surfaceProjection } : {}),
    ...(surfaceProjectionDegraded ? { surfaceProjectionDegraded } : {}),
  };
}

function mapThreadReplyMessage(
  raw: Record<string, unknown>,
  orgId: Channel['orgId'],
  channelId: ConversationId,
  rootMessageId: MessageId,
  fallbackUserId: UserId,
  fallbackId: string,
): Message {
  const createdAt = Number(raw.createdAt ?? Date.now());
  const authorType =
    raw.authorType === 'agent'
      ? 'agent'
      : raw.authorType === 'system'
        ? 'system'
        : 'person';
  return {
    id: String(raw.id ?? fallbackId) as MessageId,
    orgId,
    channelId,
    threadId: rootMessageId,
    author: {
      type: authorType,
      id: String(raw.authorId ?? fallbackUserId),
    },
    role: authorType === 'agent' ? 'assistant' : authorType === 'system' ? 'system' : 'user',
    body: String(raw.body ?? ''),
    createdAt,
    updatedAt: Number(raw.updatedAt ?? createdAt),
  };
}

function isConflictError(error: unknown): boolean {
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return message.includes('already exists') || message.includes('conflict');
}
