// Gateway Client Core — Wire Protocol Types
// The single source of truth for the desktop client <-> host control socket
// contract: sessions, agents (personas), groups, MCP and approvals, plus the
// event and server-request payloads the renderer translates. Types only —
// this module ships no runtime code, so the renderer pays nothing for it.

// ============================================================================
// Base Types
// ============================================================================

/** Unique identifier for a gateway session */
export type SessionId = string & { readonly __brand: unique symbol };

/** Unique identifier for a gateway connection */
export type ConnectionId = string & { readonly __brand: unique symbol };

/** Unique identifier for an agent/bot */
export type AgentId = string & { readonly __brand: unique symbol };

/** Unique identifier for a group/room */
export type GroupId = string & { readonly __brand: unique symbol };

/** Request ID for correlating requests and responses */
export type RequestId = string & { readonly __brand: unique symbol };

/** Durable row ID in the session transcript */
export type RowId = string & { readonly __brand: unique symbol };

/** Organization boundary shared by personal and team conversations. */
export type OrgId = string & { readonly __brand: unique symbol };

/** Human actor participating in a conversation. */
export type UserId = string & { readonly __brand: unique symbol };

/** Stable conversation identity, independent of its current delivery adapter. */
export type ConversationId = string & { readonly __brand: unique symbol };

/** Durable message identity when the delivery backend supplies one. */
export type MessageId = string & { readonly __brand: unique symbol };

/** Caller-generated idempotency key for one logical message submission. */
export type ClientId = string & { readonly __brand: unique symbol };

// ============================================================================
// Conversation Foundation
// ============================================================================

export type ConversationBackend = 'local' | 'gateway';
export type ConversationKind = 'direct' | 'channel';
/**
 * Delivery plane for channel targets. `conversation` means the host
 * conversation RPC owns delivery (`conversation.send`); `room` means the
 * legacy room routing path owns it. Absent preserves legacy room behavior.
 */
export type ConversationDeliveryPlane = 'conversation' | 'room';
export type ConversationDeliveryStatus = 'accepted' | 'dispatched' | 'partial' | 'rejected';

interface ConversationTargetBase {
  readonly id: ConversationId;
  readonly orgId: OrgId;
  readonly backend: ConversationBackend;
  readonly deliveryPlane?: ConversationDeliveryPlane;
}

export interface DirectConversationTarget extends ConversationTargetBase {
  readonly kind: 'direct';
  readonly sessionId: SessionId;
}

export interface ChannelConversationTarget extends ConversationTargetBase {
  readonly kind: 'channel';
  readonly groupId: GroupId;
  readonly memberSessionIds: readonly SessionId[];
}

export type ConversationTarget = DirectConversationTarget | ChannelConversationTarget;

export type ChannelKind = 'channel' | 'dm';
export type ChannelVisibility = 'public' | 'private' | 'role_restricted' | 'user_only';
export type ConversationMemberType = 'person' | 'agent';
export type ConversationMemberRole = 'owner' | 'admin' | 'member';
export type ConversationAuthorType = 'person' | 'agent' | 'system';
export type PresenceStatus = 'online' | 'away' | 'busy' | 'hidden' | 'offline';

export interface ConversationMember {
  readonly conversationId: ConversationId;
  readonly orgId: OrgId;
  readonly memberType: ConversationMemberType;
  readonly memberId: string;
  readonly role: ConversationMemberRole;
  readonly autoReply?: boolean;
  readonly joinedAt: number;
  readonly leftAt?: number | null;
}

export type ConversationAuditAction =
  | 'conversation.created'
  | 'conversation.joined'
  | 'conversation.left'
  | 'conversation.member_added'
  | 'conversation.member_removed'
  | 'conversation.member_updated'
  | 'message.sent'
  | 'message.replayed';

export interface ConversationAuditEvent {
  readonly id: string;
  readonly orgId: OrgId;
  readonly conversationId: ConversationId;
  readonly actorUserId: UserId;
  readonly action: ConversationAuditAction;
  readonly detail: Readonly<Record<string, unknown>>;
  readonly createdAt: number;
}

export type HostSubmissionReconciliationResult =
  | { readonly status: 'found_completed'; readonly result: unknown }
  | { readonly status: 'definitely_absent' }
  | { readonly status: 'indeterminate'; readonly reason: string };

export interface ConversationAuthor {
  readonly type: ConversationAuthorType;
  readonly id: string;
}

export interface PresenceSubject {
  readonly type: 'person' | 'agent';
  readonly id: string;
}

/** Preferred initial presentation mode for any channel (always user-switchable). */
export type ChannelViewMode = 'stream' | 'gallery' | 'topics';

/** User-defined collapsible category/group that organizes channels and optional default rules. */
export interface ConversationCategory {
  readonly id: string;
  readonly orgId: OrgId;
  readonly name: string;
  readonly icon?: string | null;
  readonly color?: string | null;
  readonly position: number;
  readonly defaultVisibility?: ChannelVisibility;
  readonly audienceRoleIds?: readonly string[];
  readonly defaultAudienceRoleIds?: readonly string[];
  readonly collapsedDefault?: boolean;
  readonly createdByUserId?: UserId;
  readonly createdAt: number;
  readonly updatedAt: number;
}

/** A direct conversation or room mirrored locally without changing host authority. */
export interface Channel {
  readonly id: ConversationId;
  readonly orgId: OrgId;
  readonly backend: ConversationBackend;
  readonly kind: ChannelKind;
  readonly name: string;
  readonly visibility: ChannelVisibility;
  readonly audienceRoleIds: readonly string[];
  readonly memberSessionIds: readonly SessionId[];
  readonly createdByUserId: UserId;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly topic?: string;
  readonly categoryId?: string | null;
  readonly icon?: string | null;
  readonly color?: string | null;
  readonly defaultView?: ChannelViewMode;
  readonly position?: number;
  readonly syncPermissions?: boolean;
  readonly slowmodeSeconds?: number;
  readonly dmKey?: string;
  readonly sessionId?: SessionId;
  readonly leaderSessionId?: SessionId | null;
  readonly routing?: GroupRoutingPolicy;
  readonly archivedAt?: number | null;
  readonly metadata?: Readonly<Record<string, unknown>>;
  /** Set locally when this channel is projected from the host conversation plane. */
  readonly deliveryPlane?: ConversationDeliveryPlane;
}

/** A durable transcript row authored by a person, agent or the system. */
export interface Message {
  readonly id: MessageId;
  readonly orgId: OrgId;
  readonly channelId: ConversationId;
  readonly author: ConversationAuthor;
  readonly role: 'user' | 'assistant' | 'system' | 'tool';
  readonly body: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly clientId?: ClientId;
  readonly threadId?: MessageId | null;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface ChannelReads {
  readonly orgId: OrgId;
  readonly channelId: ConversationId;
  readonly userId: UserId;
  readonly lastReadMessageId: MessageId | null;
  readonly lastReadAt: number | null;
  readonly muted: boolean;
  readonly updatedAt: number;
}

export interface ThreadReads {
  readonly orgId: OrgId;
  readonly channelId: ConversationId;
  readonly threadId: MessageId;
  readonly userId: UserId;
  readonly lastReadMessageId: MessageId | null;
  readonly lastReadAt: number | null;
  readonly updatedAt: number;
}

export interface Presence {
  readonly orgId: OrgId;
  readonly subject: PresenceSubject;
  readonly status: PresenceStatus;
  readonly lastSeenAt: number;
  readonly updatedAt: number;
}

export interface ConversationListResult {
  readonly conversations: readonly Channel[];
}

export interface ConversationCreateMember {
  readonly memberType: ConversationMemberType;
  readonly memberId: string;
  readonly role?: ConversationMemberRole;
  readonly autoReply?: boolean;
}

export interface ConversationCreateParams {
  readonly id?: string;
  readonly spaceId?: string;
  readonly name: string;
  readonly visibility: ChannelVisibility;
  readonly topic?: string;
  readonly audienceRoleIds?: readonly string[];
  readonly members?: readonly ConversationCreateMember[];
  readonly categoryId?: string | null;
  readonly icon?: string | null;
  readonly color?: string | null;
  readonly defaultView?: ChannelViewMode;
  readonly position?: number;
  readonly syncPermissions?: boolean;
  readonly slowmodeSeconds?: number;
}

export interface CategoryListResult {
  readonly categories: readonly ConversationCategory[];
}

export interface CategoryCreateParams {
  readonly id?: string;
  readonly spaceId?: string;
  readonly name: string;
  readonly icon?: string | null;
  readonly color?: string | null;
  readonly position?: number;
  readonly defaultVisibility?: ChannelVisibility;
  readonly defaultAudienceRoleIds?: readonly string[];
  readonly collapsedDefault?: boolean;
}

export interface CategoryUpdateParams {
  readonly categoryId: string;
  readonly name?: string;
  readonly icon?: string | null;
  readonly color?: string | null;
  readonly position?: number;
  readonly defaultVisibility?: ChannelVisibility;
  readonly defaultAudienceRoleIds?: readonly string[];
  readonly collapsedDefault?: boolean;
}

export interface CategoryDeleteParams {
  readonly categoryId: string;
}

export type PermissionScopeType = 'category' | 'channel';
export type PermissionTargetType = 'role' | 'member' | 'agent';
export type PermissionFlag =
  | 'view_channel'
  | 'send_messages'
  | 'manage_messages'
  | 'manage_channel'
  | 'invoke_agents'
  | 'attach_media'
  | 'create_threads'
  | 'approve_actions';

export interface PermissionOverride {
  readonly id: string;
  readonly orgId: OrgId;
  readonly scopeType: PermissionScopeType;
  readonly scopeId: string;
  readonly targetType: PermissionTargetType;
  readonly targetId: string;
  readonly allow: readonly PermissionFlag[];
  readonly deny: readonly PermissionFlag[];
  readonly inheritedFromCategoryId?: string | null;
  readonly updatedAt: number;
}

export interface PermissionListParams {
  readonly scopeType: PermissionScopeType;
  readonly scopeId: string;
}

export interface PermissionListResult {
  readonly overrides: readonly PermissionOverride[];
}

export interface PermissionSetParams {
  readonly scopeType: PermissionScopeType;
  readonly scopeId: string;
  readonly targetType: PermissionTargetType;
  readonly targetId: string;
  readonly allow: readonly PermissionFlag[];
  readonly deny: readonly PermissionFlag[];
}

export interface PermissionDeleteParams {
  readonly scopeType: PermissionScopeType;
  readonly scopeId: string;
  readonly targetType: PermissionTargetType;
  readonly targetId: string;
}

export type HostTransportAdapterKind =
  | 'local'
  | 'lan'
  | 'tailscale'
  | 'wireguard'
  | 'tunnel'
  | 'custom_url';

export interface HostEndpointCandidate {
  readonly id: string;
  readonly adapter: HostTransportAdapterKind;
  readonly label: string;
  readonly endpoint: string | null;
  readonly available: boolean;
  readonly scope: 'loopback' | 'private_network' | 'mesh_vpn' | 'public_internet';
  readonly description: string;
}

export interface ConversationSpace {
  readonly id: OrgId;
  readonly name: string;
  readonly description?: string | null;
  readonly icon?: string | null;
  readonly color?: string | null;
  readonly allowExternalZavorthPeers?: boolean;
  readonly transportAdapter?: HostTransportAdapterKind | null;
  readonly hostEndpoint?: string | null;
  readonly createdByUserId: UserId;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export type SpaceInviteKind = 'person' | 'zavorth_peer';

export interface SpaceInvite {
  readonly code: string;
  readonly spaceId: OrgId;
  readonly kind: SpaceInviteKind;
  readonly role: ConversationMemberRole;
  readonly label?: string | null;
  readonly nodeId?: string | null;
  readonly hostEndpoint?: string | null;
  readonly maxUses: number | null;
  readonly uses: number;
  readonly expiresAt: number | null;
  readonly revokedAt: number | null;
  readonly createdByUserId: UserId;
  readonly createdAt: number;
}

export interface SpaceMember {
  readonly spaceId: OrgId;
  readonly memberType: 'person' | 'zavorth_peer';
  readonly memberId: string;
  readonly role: ConversationMemberRole;
  readonly nodeId?: string | null;
  readonly peerLabel?: string | null;
  readonly peerEndpoint?: string | null;
  readonly joinedAt: number;
}

export interface FederatedPeerPingResult {
  readonly nodeId: string;
  readonly reachable: boolean;
  readonly latencyMs: number | null;
  readonly status: 'online' | 'paired_local_only' | 'unreachable';
  readonly detail: string;
}

export interface SpaceUpdateParams {
  readonly spaceId: string;
  readonly name?: string;
  readonly description?: string | null;
  readonly icon?: string | null;
  readonly color?: string | null;
  readonly allowExternalZavorthPeers?: boolean;
  readonly transportAdapter?: HostTransportAdapterKind | null;
  readonly hostEndpoint?: string | null;
}

export interface SpaceCreateParams {
  readonly id?: string;
  readonly name: string;
  readonly description?: string | null;
  readonly icon?: string | null;
  readonly color?: string | null;
  readonly allowExternalZavorthPeers?: boolean;
}

export interface SpaceInviteCreateParams {
  readonly spaceId?: string;
  readonly kind: SpaceInviteKind;
  readonly role?: ConversationMemberRole;
  readonly label?: string | null;
  readonly hostEndpoint?: string | null;
  readonly maxUses?: number | null;
  readonly expiresInHours?: number | null;
}

export interface SpaceInviteAcceptParams {
  readonly code: string;
  readonly peerLabel?: string;
}

export interface ConversationCreateResult {
  readonly conversation: Channel;
}

export interface ConversationDmParticipant {
  readonly type: ConversationMemberType;
  readonly id: string;
}

export interface ConversationDmParams {
  readonly participants: readonly ConversationDmParticipant[];
  readonly name?: string;
}

export interface ConversationDmResult {
  readonly conversation: Channel;
}

export interface ConversationGetParams {
  readonly conversationId: string;
}

export interface ConversationGetResult {
  readonly conversation: Channel;
  readonly members: readonly ConversationMember[];
}

export interface ConversationJoinParams {
  readonly conversationId: string;
}

export interface ConversationJoinResult {
  readonly member: ConversationMember;
}

export interface ConversationLeaveParams {
  readonly conversationId: string;
}

export interface ConversationRemovalResult {
  readonly ok: true;
  readonly conversationId: ConversationId;
}

export interface ConversationMemberAddParams {
  readonly conversationId: string;
  readonly memberType: ConversationMemberType;
  readonly memberId: string;
  readonly role?: ConversationMemberRole;
  readonly autoReply?: boolean;
}

export interface ConversationMemberRemoveParams {
  readonly conversationId: string;
  readonly memberType: ConversationMemberType;
  readonly memberId: string;
}

export interface ConversationMemberUpdateParams {
  readonly conversationId: string;
  readonly memberType: 'agent';
  readonly memberId: string;
  readonly autoReply: boolean;
}

export interface ConversationMemberResult {
  readonly member: ConversationMember;
}

export interface ConversationUnreadSummary {
  readonly conversationId: ConversationId;
  readonly unreadCount: number;
}

export interface ConversationThreadUnreadSummary {
  readonly conversationId: ConversationId;
  readonly threadId: MessageId;
  readonly unreadCount: number;
}

export interface ConversationRealtimeStateResult {
  readonly presence: readonly Presence[];
  readonly channelReads: readonly ChannelReads[];
  readonly threadReads: readonly ThreadReads[];
  readonly unread: readonly ConversationUnreadSummary[];
  readonly threadUnread: readonly ConversationThreadUnreadSummary[];
}

export interface ConversationReadParams {
  readonly conversationId: string;
  readonly lastReadMessageId?: string | null;
  readonly lastReadAt?: number;
  readonly muted?: boolean;
}

export interface ConversationReadResult {
  readonly read: ChannelReads;
}

export interface ConversationThreadReadParams {
  readonly conversationId: string;
  readonly threadId: string;
  readonly lastReadMessageId?: string | null;
  readonly lastReadAt?: number;
}

export interface ConversationThreadReadResult {
  readonly read: ThreadReads;
}

export interface ConversationPresenceSetParams {
  readonly status: PresenceStatus;
}

export interface ConversationPresenceSetResult {
  readonly presence: Presence;
}

export interface ConversationSelectParams {
  readonly conversation: ConversationTarget;
}

export interface ConversationSelectResult {
  readonly conversation: ConversationTarget;
}

export interface ConversationElementContext {
  readonly selector: string;
  readonly text: string;
  readonly outerHtml?: string;
}

/**
 * Surface-adapter payload for legacy chat.send/room.send delivery. Not the wire
 * shape of the `conversation.send` RPC (see ConversationSendWireParams).
 */
export interface LogicalConversationSendParams {
  readonly conversation: ConversationTarget;
  readonly clientId: ClientId;
  readonly message: string;
  readonly elementContext?: ConversationElementContext;
  readonly threadId?: string | null;
}

export interface LogicalConversationSendResult {
  readonly conversationId: ConversationId;
  readonly clientId: ClientId;
  readonly backend: ConversationBackend;
  readonly status: ConversationDeliveryStatus;
  readonly messageId?: MessageId;
}

/** @deprecated Use LogicalConversationSendParams for adapter payloads. */
export type ConversationSendParams = LogicalConversationSendParams;
/** @deprecated Use LogicalConversationSendResult for adapter results. */
export type ConversationSendResult = LogicalConversationSendResult;

export interface ConversationSendWireParams {
  readonly conversationId: ConversationId;
  readonly clientId: ClientId;
  readonly body: string;
  readonly threadId?: string | null;
  readonly sessionId?: string;
  readonly platform?: string;
  /** Additive surface payload; the host validates and resolves uploads. */
  readonly attachments?: readonly Readonly<Record<string, unknown>>[];
}

export interface ConversationSendWireResult {
  readonly conversationId: ConversationId;
  readonly orgId: OrgId;
  readonly clientId: ClientId;
  readonly replayed: boolean;
  readonly result: unknown;
}

export type MessageSendParams = LogicalConversationSendParams;
export type MessageSendResult = LogicalConversationSendResult;

/**
 * Logical conversation operations used by surface adapters. This is a
 * type-level method map (params/result), not a runtime registry: it exists so
 * adapters can address the conversation surface through a single vocabulary.
 * `message.send` remains a legacy adapter alias for chat.send/room.send;
 * `conversation.send` maps to the real host RPC and therefore uses the
 * wire-shaped params/result.
 */
export interface ConversationMethodMap {
  readonly 'conversation.select': { params: ConversationSelectParams; result: ConversationSelectResult };
  readonly 'conversation.send': { params: ConversationSendWireParams; result: ConversationSendWireResult };
  readonly 'message.send': { params: MessageSendParams; result: MessageSendResult };
}

export type ConversationMethod = keyof ConversationMethodMap;

// ============================================================================
// RPC Method Definitions (Client → Server)
// ============================================================================

/** Base interface for all RPC requests */
export interface RpcRequest<M extends string, P> {
  readonly jsonrpc: '2.0';
  readonly id: RequestId;
  readonly method: M;
  readonly params: P;
}

/** Base interface for all RPC responses */
export interface RpcResponse<R> {
  readonly jsonrpc: '2.0';
  readonly id: RequestId;
  readonly result?: R;
  readonly error?: RpcError;
}

/** RPC error structure */
export interface RpcError {
  readonly code: number;
  readonly message: string;
  readonly data?: unknown;
}

// ============================================================================
// Session Methods
// ============================================================================

export interface SessionCreateParams {
  readonly title?: string;
  readonly kind?: 'chat' | 'room' | 'swarm';
  readonly replayMode?: 'none' | 'state' | 'full';
  readonly profile?: string;
  readonly parentSessionId?: SessionId;
  readonly metadata?: Record<string, unknown>;
}

export interface SessionCreateResult {
  readonly sessionId: SessionId;
  readonly title: string;
  readonly kind: 'chat' | 'room' | 'swarm';
  readonly createdAt: number;
}

export interface SessionListParams {
  readonly profile?: string;
  readonly limit?: number;
  readonly offset?: number;
  readonly kind?: 'chat' | 'room' | 'swarm';
}

export interface SessionListResult {
  readonly sessions: readonly SessionSummary[];
  readonly total: number;
}

export interface SessionSummary {
  readonly id: SessionId;
  readonly title: string;
  readonly kind: 'chat' | 'room' | 'swarm';
  readonly status: 'active' | 'idle' | 'closed' | 'archived';
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly messageCount: number;
  readonly agentId?: AgentId;
  readonly groupId?: GroupId;
  /** The model profile the Gateway recorded for the session. */
  readonly modelProfile?: string | null;
  /** Workspace directory hint the Gateway recorded for the session. */
  readonly workspace?: string | null;
  /** Whether the session holds unanswered permission requests. */
  readonly hasPendingPermissions?: boolean;
}

export interface SessionGetParams {
  readonly sessionId: SessionId;
}

export interface SessionHistoryParams {
  readonly sessionId: SessionId;
  readonly limit?: number;
  readonly beforeRowId?: RowId;
  readonly afterRowId?: RowId;
  readonly includePending?: boolean;
}

export interface SessionHistoryResult {
  /** Canonical session bundle: the hydrated session, its sibling list and summary. */
  readonly gateway: Record<string, unknown> | null;
  readonly session: Record<string, unknown> | null;
  readonly sessions: readonly SessionSummary[] | null;
  readonly sessionsSummary: readonly Record<string, unknown>[] | null;
  readonly gatewaySessionTools: readonly Record<string, unknown>[] | null;
}

export type GatewayAttachmentKind = 'image' | 'audio' | 'video' | 'file';

export interface GatewayAttachment {
  readonly id: string;
  readonly kind: GatewayAttachmentKind;
  readonly name: string;
  readonly mimeType: string;
  readonly url?: string;
  readonly dataUrl?: string;
  readonly filePath?: string;
  readonly artifactId?: string;
  readonly sizeBytes?: number;
  readonly durationMs?: number;
  readonly width?: number;
  readonly height?: number;
  readonly previewText?: string;
  readonly origin?: 'upload' | 'paste' | 'agent' | 'artifact';
}

export interface SessionSendParams {
  readonly sessionId: SessionId;
  readonly message: string;
  readonly clientId?: ClientId;
  readonly platform?: string;
  readonly attachments?: readonly (GatewayAttachment | Record<string, unknown>)[];
  /** Advisory turn metadata (e.g. webSearchEnabled) forwarded to the gateway dispatcher. */
  readonly metadata?: Readonly<Record<string, unknown>>;
  /** Explicit tool requests for this turn (e.g. ['web_search']). */
  readonly requestedTools?: readonly string[];
  /**
   * Structured annotation evidence riding the turn it fed. The runtime owns
   * the durable receipt; the desktop only forwards the boundary shape.
   */
  readonly annotate_evidence?: AnnotateEvidenceSubmission | null;
}

/**
 * Boundary shape of annotation evidence on `chat.send` / `prompt.submit`.
 * Mirrors the proof-ledger contract minus the packed prompt (the message
 * itself carries it).
 */
export interface AnnotateEvidenceSubmission {
  readonly version: 'annotate-evidence/v1';
  readonly evidenceId: string;
  readonly sessionId: string | null;
  readonly pageUrl: string | null;
  readonly createdAt: string;
  readonly pinCount: number;
  readonly items: readonly {
    readonly number: number;
    readonly kind: 'area' | 'element';
    readonly identity: string;
    readonly note: string;
  }[];
  readonly annotationsHash: string;
}

export interface SessionSendResult {
  readonly ok: boolean;
  readonly sessionId: string;
  readonly messageId?: string;
  readonly status?: string;
  readonly taskId?: string | null;
  readonly snapshot?: Record<string, unknown> | null;
}

export interface SessionCloseParams {
  readonly sessionId: SessionId;
}

export interface SessionDeleteParams {
  readonly sessionId: SessionId;
}

export interface SessionRewindParams {
  readonly sessionId: SessionId;
  readonly targetRowId: RowId;
  readonly confirmTruncate: boolean;
}

export interface SessionRewindResult {
  readonly rewoundToRowId: RowId;
  readonly truncatedCount: number;
}

// ============================================================================
// Agent/Bot Methods
// ============================================================================

export interface AgentListParams {
  readonly profile?: string;
}

export interface AgentListResult {
  readonly agents: readonly AgentSummary[];
}

export interface AgentSummary {
  readonly id: AgentId;
  readonly name: string;
  /** The persona role, e.g. "Database Performance, SQL & Schema Specialist". */
  readonly role: string;
  readonly modelProfile: string | null;
  readonly isolationMode: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AgentCreateParams {
  readonly name: string;
  readonly modelProfile?: string | null;
  readonly role?: string | null;
  readonly isolationMode?: string | null;
}

export interface AgentUpdateParams {
  readonly agentId: AgentId;
  readonly name?: string | null;
  readonly modelProfile?: string | null;
  readonly role?: string | null;
}

// ============================================================================
// Session Group Methods (Multi-bot rooms backed by the host catalog)
// ============================================================================

export interface GroupBudget {
  readonly maxWallClockMs?: number;
  readonly maxOutputBytes?: number;
  readonly maxEstimatedCostUsd?: number;
}

/** How a room decides who answers a message. */
export type GroupRoutingPolicy = 'everyone' | 'lead' | 'auto';

/** Optional host-owned profile used for content-based room routing. */
export interface RoomMember {
  readonly sessionId: SessionId;
  readonly agentId?: AgentId;
  readonly name?: string;
  readonly role?: string;
}

/** A session group as the host catalog stores and returns it. */
export interface GroupSummary {
  readonly id: GroupId;
  readonly name: string;
  readonly routing: GroupRoutingPolicy;
  readonly sessionIds: readonly SessionId[];
  readonly leaderSessionId: SessionId | null;
  readonly members?: readonly RoomMember[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface GroupCreateParams {
  readonly name: string;
  readonly sessionIds?: readonly SessionId[];
  readonly leaderSessionId?: SessionId | null;
  readonly routing?: GroupRoutingPolicy;
  readonly members?: readonly RoomMember[];
}

export type GroupCreateResult = GroupSummary;

export interface GroupListParams {
  readonly sessionId?: SessionId;
}

export interface GroupListResult {
  readonly groups: readonly GroupSummary[];
}

export interface GroupSetLeaderParams {
  readonly groupId: GroupId;
  readonly leaderSessionId: SessionId | null;
}

export interface GroupUpdateParams {
  readonly groupId: GroupId;
  readonly name?: string;
  readonly sessionIds?: readonly SessionId[];
  readonly leaderSessionId?: SessionId | null;
  readonly routing?: GroupRoutingPolicy;
  readonly members?: readonly RoomMember[];
}

export interface GroupDeleteParams {
  readonly groupId: GroupId;
}

// ---------------------------------------------------------------------------
// Room Messaging (the host routes, the client does not fan out)
// ---------------------------------------------------------------------------

/** The delivery of one message to one member session. */
export interface RoomAssignment {
  readonly sessionId: SessionId;
  readonly ok: boolean;
  readonly error?: string;
}

export interface RoomSendParams {
  readonly groupId: GroupId;
  readonly message: string;
  readonly clientId?: ClientId;
  /** The session the message came from; the host records it, never routes to it. */
  readonly sessionId?: SessionId;
  readonly platform?: string;
  readonly attachments?: readonly (GatewayAttachment | Record<string, unknown>)[];
}

export type RoomRoutingStrategy = 'everyone' | 'lead' | 'mention' | 'content' | 'leader';

export interface RoomRoutingEvaluation {
  readonly sessionId: SessionId;
  readonly score: number;
  readonly matchedTerms: readonly string[];
  readonly rationale?: string;
}

export interface RoomSendResult {
  readonly groupId: GroupId;
  /** The turn every event of this delivery carries. */
  readonly turnId: string;
  readonly policy: GroupRoutingPolicy;
  readonly reason: string;
  readonly recipients: readonly SessionId[];
  readonly assignments: readonly RoomAssignment[];
  readonly strategy?: RoomRoutingStrategy;
  readonly evaluations?: readonly RoomRoutingEvaluation[];
}

/** The routing decision the host made for a room message. */
export interface RoomRoutedEventPayload {
  readonly groupId: GroupId;
  /** The turn this decision belongs to. */
  readonly turnId: string;
  readonly policy: GroupRoutingPolicy;
  readonly reason: string;
  readonly recipients: readonly SessionId[];
  readonly originSessionId: SessionId | null;
  readonly at: string;
  readonly strategy?: RoomRoutingStrategy;
  readonly evaluations?: readonly RoomRoutingEvaluation[];
}

/** The delivery of a room message to one member session. */
export interface RoomAssignmentEventPayload {
  readonly groupId: GroupId;
  /** The turn this outcome belongs to. */
  readonly turnId: string;
  readonly sessionId: SessionId;
  readonly policy: GroupRoutingPolicy;
  readonly reason: string;
  readonly ok: boolean;
  readonly error?: string;
  readonly at: string;
}

/** One line of the room's own conversation. */
export interface RoomMessageEventPayload {
  readonly groupId: GroupId;
  /** The turn this line belongs to. */
  readonly turnId: string;
  readonly messageId: string;
  /** The member that answered; null for the operator's own message. */
  readonly sessionId: SessionId | null;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly at: string;
  readonly attachments?: readonly unknown[];
  readonly mediaUrls?: readonly string[];
  readonly widgetSpec?: Record<string, unknown>;
  readonly widgetSpecs?: readonly Record<string, unknown>[];
}

/** A piece of a member's answer, as it is being written. */
export interface RoomMessageDeltaEventPayload {
  readonly groupId: GroupId;
  /** The turn this piece belongs to. */
  readonly turnId: string;
  /** The member that is writing. */
  readonly sessionId: SessionId;
  /** The text written since the previous piece. */
  readonly delta: string;
  /** Everything the member has written so far. */
  readonly accumulated: string;
  readonly at: string;
}

/** One line of the room's transcript, as the host kept it. */
export interface RoomHistoryEntry {
  readonly id: string;
  readonly groupId: GroupId;
  readonly turnId: string;
  readonly sessionId: SessionId | null;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly at: string;
  readonly attachments?: readonly unknown[];
  readonly mediaUrls?: readonly string[];
  readonly widgetSpec?: Record<string, unknown>;
  readonly widgetSpecs?: readonly Record<string, unknown>[];
}

export interface RoomHistoryParams {
  readonly groupId: GroupId;
  /** How many lines to read. */
  readonly limit?: number;
  /** Read the lines older than this line id. */
  readonly before?: string | null;
}

export interface RoomHistoryResult {
  readonly groupId: GroupId;
  /** The lines of this page, oldest first. */
  readonly entries: readonly RoomHistoryEntry[];
  /** True when older lines exist beyond this page. */
  readonly hasMore: boolean;
  /** Cursor for the next older page. */
  readonly nextBefore: string | null;
}

// ============================================================================
// Transcript Row (Session History)
// ============================================================================

export type TranscriptRowKind = 'user' | 'assistant' | 'tool' | 'system' | 'reasoning' | 'interim';

export interface TranscriptRow {
  readonly rowId: RowId;
  readonly sessionId: SessionId;
  readonly kind: TranscriptRowKind;
  readonly author: TranscriptAuthor;
  readonly content: string;
  readonly timestamp: number;
  readonly displayKind?: string;
  readonly displayMetadata?: Record<string, unknown>;
  readonly toolName?: string;
  readonly toolArgs?: Record<string, unknown>;
  readonly toolResult?: unknown;
  readonly reasoning?: string;
}

export interface TranscriptAuthor {
  readonly type: 'human' | 'agent' | 'system';
  readonly id: string;
  readonly name?: string;
}

// ============================================================================
// MCP (Model Context Protocol) Methods
// ============================================================================

export interface McpCatalogParams {
  readonly profile?: string;
}

export interface McpCatalogResult {
  readonly servers: readonly McpServerSummary[];
}

export interface McpServerSummary {
  readonly id: string;
  readonly name: string;
  readonly status: 'connected' | 'connecting' | 'disconnected' | 'error';
  readonly tools: readonly McpToolSummary[];
  readonly transport: 'stdio' | 'sse' | 'websocket';
  readonly rawTransport?: 'stdio' | 'streamable-http' | 'sse';
  readonly command?: string | null;
  readonly args?: readonly string[];
  readonly url?: string | null;
  readonly enabled?: boolean;
  readonly oauthConfigured?: boolean;
  readonly oauthAuthorized?: boolean;
  readonly lastError?: string | null;
}

export interface McpToolSummary {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
  readonly estimatedCostUsd?: number;
  readonly costUnit?: 'call' | 'token' | 'byte';
}

export interface McpOAuthConfigInput {
  readonly authorizeUrl?: string;
  readonly tokenEndpoint: string;
  readonly clientId: string;
  readonly clientSecret?: string;
  readonly scopes?: readonly string[];
}

export interface McpServersAddParams {
  readonly id?: string;
  readonly name: string;
  readonly command?: string;
  readonly args?: readonly string[];
  readonly env?: Record<string, string>;
  readonly transport?: 'stdio' | 'sse' | 'streamable-http' | 'websocket';
  readonly url?: string;
  readonly enabled?: boolean;
  readonly oauth?: McpOAuthConfigInput;
}

export interface McpServersUpdateParams {
  readonly id: string;
  readonly name?: string;
  readonly command?: string;
  readonly args?: readonly string[];
  readonly env?: Record<string, string>;
  readonly transport?: 'stdio' | 'sse' | 'streamable-http' | 'websocket';
  readonly url?: string;
  readonly enabled?: boolean;
  readonly oauth?: McpOAuthConfigInput;
}

export interface McpServersRemoveParams {
  readonly serverId: string;
}

export interface McpServersRemoveResult {
  readonly success: boolean;
  readonly serverId: string;
  readonly action: string;
  readonly message: string;
}

export interface McpServersToggleParams {
  readonly serverId: string;
  readonly enabled: boolean;
}

export interface McpServersToggleResult {
  readonly ok: boolean;
  readonly serverId: string;
  readonly enabled: boolean;
  readonly message: string;
}

export interface McpServersTestParams {
  readonly serverId: string;
  readonly toolName?: string;
  readonly args?: Record<string, unknown>;
}

export interface McpServersTestResult {
  readonly ok: boolean;
  readonly serverId: string;
  readonly status: 'online' | 'offline';
  readonly latencyMs: number;
  readonly toolCount: number;
  readonly serverVersion: string | null;
  readonly error: string | null;
  readonly tools: readonly McpToolSummary[];
}

export interface McpOAuthStartParams {
  readonly serverId: string;
  readonly client_redirect_uri?: string;
  readonly redirectUri?: string;
  readonly authorizeUrl?: string;
  readonly tokenEndpoint?: string;
  readonly clientId?: string;
  readonly clientSecret?: string;
  readonly scopes?: readonly string[];
}

export interface McpOAuthStartResult {
  readonly sessionId: string;
  readonly serverId: string;
  readonly authorizeUrl: string;
  readonly redirectUri: string;
  readonly state: string;
  readonly expiresAt: number;
}

export interface McpOAuthPollParams {
  readonly sessionId: string;
}

export interface McpOAuthPollResult {
  readonly sessionId: string;
  readonly serverId: string;
  readonly status: 'pending' | 'authorized' | 'failed' | 'cancelled' | 'expired';
  readonly error: string | null;
  readonly expiresAt: number;
}

export interface McpOAuthCallbackParams {
  readonly sessionId: string;
  readonly code?: string;
  readonly state?: string;
  readonly error?: string;
  readonly iss?: string;
}

export interface McpOAuthCallbackResult {
  readonly ok: boolean;
  readonly sessionId: string;
  readonly serverId: string;
  readonly status: string;
  readonly tokenPath?: string;
}

// ============================================================================
// Provider OAuth, Uploads, Mail & Voice RPC Types
// ============================================================================

export interface GatewayOAuthProviderSummary {
  readonly id: string;
  readonly flowType: string;
  readonly supportsBrowserRedirect: boolean;
  readonly supportsDeviceCode: boolean;
  readonly clientConfigured: boolean;
  readonly connected: boolean;
  readonly email?: string;
  readonly displayName?: string;
  readonly expiresAt?: number;
}

export interface GatewayOAuthProvidersResult {
  readonly providers: readonly GatewayOAuthProviderSummary[];
}

export interface GatewayOAuthStartParams {
  readonly providerId: string;
  readonly redirectUri?: string;
  readonly client_redirect_uri?: string;
}

export interface GatewayOAuthStartResult {
  readonly sessionId: string;
  readonly providerId: string;
  readonly flowType: string;
  readonly authorizeUrl?: string;
  readonly redirectUri?: string;
  readonly state?: string;
  readonly userCode?: string;
  readonly verificationUri?: string;
  readonly interval?: number;
  readonly expiresAt: number;
}

export interface GatewayOAuthPollParams {
  readonly sessionId: string;
}

export interface GatewayOAuthPollResult {
  readonly sessionId: string;
  readonly providerId: string;
  readonly status: 'pending' | 'authorized' | 'failed' | 'cancelled' | 'expired';
  readonly error?: string | null;
  readonly account?: { readonly email?: string; readonly displayName?: string };
  readonly expiresAt: number;
}

export interface GatewayOAuthCallbackParams {
  readonly sessionId: string;
  readonly code?: string;
  readonly state?: string;
  readonly error?: string;
}

export interface GatewayOAuthCallbackResult {
  readonly ok: boolean;
  readonly sessionId: string;
  readonly providerId: string;
  readonly status: string;
  readonly account?: { readonly email?: string; readonly displayName?: string };
}

export interface UploadStartParams {
  readonly name: string;
  readonly mimeType?: string;
  readonly totalBytes?: number;
  readonly sessionId?: string;
}

export interface UploadStartResult {
  readonly uploadId: string;
  readonly maxChunkBytes: number;
  readonly uploadedBytes: number;
  readonly status: string;
}

export interface UploadChunkParams {
  readonly uploadId: string;
  readonly chunkBase64: string;
}

export interface UploadChunkResult {
  readonly uploadId: string;
  readonly uploadedBytes: number;
  readonly status: string;
}

export interface UploadCompleteParams {
  readonly uploadId: string;
}

export interface UploadCompleteResult {
  readonly ok: boolean;
  readonly uploadId: string;
  readonly filePath: string;
  readonly byteSize: number;
  readonly sha256: string;
  readonly mimeType: string;
}

export interface UploadCancelParams {
  readonly uploadId: string;
}

export interface MailMessageHeader {
  readonly id: string;
  readonly subject: string;
  readonly from: string;
  readonly date: string;
  readonly read: boolean;
  readonly snippet?: string;
}

export interface MailStatusResult {
  readonly imapConfigured: boolean;
  readonly smtpConfigured: boolean;
  readonly readIdsCount: number;
}

export interface MailListResult {
  readonly items: readonly MailMessageHeader[];
  readonly readIds: readonly string[];
}

export interface MailSendParams {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
}

export interface VoiceStatusResult {
  readonly sttConfigured: boolean;
  readonly ttsConfigured: boolean;
  readonly wakeStatus: 'idle' | 'listening' | 'processing' | 'error';
  readonly transcript: string;
  readonly activeLeases: readonly string[];
}

export interface VoiceTranscribeParams {
  readonly dataUrl?: string;
  readonly audioBase64?: string;
  readonly mimeType?: string;
  readonly languageHint?: string;
}

export interface VoiceSynthesizeParams {
  readonly text: string;
  readonly voiceId?: string;
  readonly format?: 'wav' | 'mp3' | 'ogg';
}

// ============================================================================
// Approval Methods
// ============================================================================

export type ApprovalScope = 'once' | 'session' | 'duration' | 'always';

export interface ApprovalListParams {
  readonly sessionId?: SessionId;
  readonly limit?: number;
}

/**
 * Canonical approval plane payload. Pending entries are the session's live
 * permission requests (status 'pending'); mutationPlans are the governance
 * plane's pending action plans awaiting the same decision.
 */
export interface ApprovalListResult {
  readonly generatedAt: string;
  readonly sessionId: string;
  readonly pending: readonly Record<string, unknown>[];
  readonly recent: readonly Record<string, unknown>[];
  readonly mutationPlans: readonly Record<string, unknown>[];
  readonly commands: Record<string, unknown> | null;
}

export interface ApprovalResolveParams {
  readonly approvalId: string;
  readonly decision: 'approve' | 'reject';
  readonly sessionId?: SessionId | null;
  readonly scope?: string | null;
  readonly approvalCode?: string | null;
}

export interface ApprovalResolveResult {
  readonly ok: boolean;
  readonly approvalId?: string;
  readonly decision?: string;
  readonly [key: string]: unknown;
}

export interface PendingApproval {
  readonly id: string;
  readonly sessionId: SessionId;
  readonly kind: 'tool' | 'command' | 'spend' | 'config' | 'connection';
  readonly title: string;
  readonly description: string;
  readonly riskLevel: 'low' | 'medium' | 'high' | 'critical';
  readonly requestedBy: TranscriptAuthor;
  readonly estimatedCostUsd?: number;
  readonly expiresAt?: number;
  readonly scopeOptions: readonly ApprovalScope[];
  readonly defaultScope: ApprovalScope;
  readonly metadata?: Record<string, unknown>;
}

export interface ApprovalRespondParams {
  readonly approvalId: string;
  readonly decision: 'allow' | 'deny' | 'other';
  readonly scope: ApprovalScope;
  readonly customResponse?: string;
}

// ============================================================================
// Spend/Cost Approval (MCP Cost Approval)
// ============================================================================

export interface SpendApprovalRequest {
  readonly id: string;
  readonly sessionId: SessionId;
  readonly serverId: string;
  readonly toolName: string;
  readonly estimatedCostUsd: number;
  readonly costUnit: 'call' | 'token' | 'byte';
  readonly confidence: 'low' | 'medium' | 'high';
  readonly requestedBy: TranscriptAuthor;
  readonly scopeOptions: readonly ApprovalScope[];
  readonly defaultScope: ApprovalScope;
  readonly expiresAt: number;
}

export interface SpendApprovalResponse {
  readonly approved: boolean;
  readonly scope: ApprovalScope;
  readonly actualCostUsd?: number;
  readonly receiptId?: string;
}

// ============================================================================
// MCP Cost Cap & Estimate Types
// ============================================================================

export interface McpCostCapLimits {
  readonly maxToolCallsPerSession?: number;
  readonly maxEstimatedCostUsdPerSession?: number | null;
  readonly currency?: string;
  readonly usdRate?: number;
}

export interface McpCostEstimate {
  readonly serverId: string;
  readonly toolName: string;
  readonly estimatedCostUsd: number;
  readonly costUnit: 'call' | 'token' | 'byte';
  readonly confidence: 'low' | 'medium' | 'high';
  readonly currency: string;
  readonly usdRate: number;
}

// ============================================================================
// Gateway Capabilities & Connection
// ============================================================================

export interface GatewayCapabilitiesResult {
  readonly version: string;
  readonly protocolVersion: string;
  readonly features: readonly string[];
  readonly maxMessageSize: number;
  readonly supportedTransports: readonly ('websocket' | 'ipc' | 'http')[];
}

export interface GatewayReadyPayload {
  readonly sessionId: SessionId;
  readonly profile: string;
  readonly capabilities: GatewayCapabilitiesResult;
  readonly skin: SkinPayload;
  readonly changeEventCapability: boolean;
  readonly replayEpoch: number;
}

// ============================================================================
// Server → Client Requests (Incoming requests the client must handle)
// ============================================================================

export interface ApprovalServerRequestParams {
  readonly requestId: RequestId;
  readonly approval: PendingApproval;
}

export interface ApprovalResult {
  readonly decision: 'allow' | 'deny' | 'other';
  readonly scope: ApprovalScope;
  readonly customResponse?: string;
}

export interface ClarifyRequestParams {
  readonly requestId: RequestId;
  readonly question: string;
  readonly options?: readonly string[];
  readonly multiSelect?: boolean;
}

export interface ClarifyResult {
  readonly answer: string | readonly string[];
}

export interface SecretRequestParams {
  readonly requestId: RequestId;
  readonly key: string;
  readonly prompt: string;
}

export interface ValueResult {
  readonly value: string;
}

export interface SudoRequestParams {
  readonly requestId: RequestId;
  readonly sessionId: SessionId;
  readonly command?: string;
}

export interface VaultUnlockRequestParams {
  readonly requestId: RequestId;
  readonly sessionId: SessionId;
  readonly backend: string;
  readonly displayName: string;
}

export interface VaultSaveLoginRequestParams {
  readonly requestId: RequestId;
  readonly sessionId: SessionId;
  readonly origin: string;
  readonly site: string;
}

export interface VaultCodeRequestParams {
  readonly requestId: RequestId;
  readonly sessionId: SessionId;
  readonly site?: string;
  readonly hint?: string;
}

export interface ReadRangeRequestParams {
  readonly requestId: RequestId;
  readonly sessionId: SessionId;
  readonly start?: number;
  readonly count?: number;
}

export interface EmptyRequestParams {
  readonly requestId: RequestId;
  readonly sessionId: SessionId;
}

export interface PreviewActRequestParams {
  readonly requestId: RequestId;
  readonly sessionId: SessionId;
  readonly action: string;
  readonly ref?: string;
  readonly selector?: string;
  readonly text?: string;
  readonly key?: string;
  readonly submit?: boolean;
  readonly full?: boolean;
  readonly to?: string;
  readonly amount?: number;
  readonly max?: number;
}

export interface TourRequestParams {
  readonly requestId: RequestId;
  readonly sessionId: SessionId;
  readonly action: string;
}

// ============================================================================
// Backend Gateway Events (Server → Client notifications)
// ============================================================================

export type GatewayEventName =
  | 'message.delta'
  | 'message.complete'
  | 'message.interim'
  | 'message.reaction'
  | 'message.start'
  | 'reasoning.delta'
  | 'reasoning.available'
  | 'tool.start'
  | 'tool.generating'
  | 'tool.complete'
  | 'tool.output_risk'
  | 'session.info'
  | 'session.runtime'
  | 'session.snapshot'
  | 'task.update'
  | 'workflow.update'
  | 'permission.request'
  | 'agent.stream'
  | 'agent.widget.stream'
  | 'agent.widget.state_changed'
  | 'widget.state_delta'
  | 'session.usage'
  | 'session.title'
  | 'session.reclaimed'
  | 'session.resume_progress'
  | 'session.control.update'
  | 'sessions.changed'
  | 'room.routed'
  | 'room.assignment'
  | 'room.message'
  | 'room.message.delta'
  | 'canvas.document.chunk'
  | 'agent.terminal.output'
  | 'terminal.close'
  | 'subagent.start'
  | 'subagent.complete'
  | 'subagent.progress'
  | 'subagent.thinking'
  | 'subagent.tool'
  | 'subagent.spawn_requested'
  | 'background.complete'
  | 'btw.complete'
  | 'moa.aggregating'
  | 'moa.phase'
  | 'moa.progress'
  | 'moa.reference'
  | 'error'
  | 'notice'
  | 'notification.show'
  | 'notification.clear'
  | 'status.update'
  | 'connection.request'
  | 'connection.update'
  | 'cron.changed'
  | 'platforms.changed'
  | 'preview.open'
  | 'preview.close'
  | 'preview.progress'
  | 'preview.restart.progress'
  | 'preview.restart.complete'
  | 'bot_relay.outbox.pending'
  | 'browser.controller.command'
  | 'browser.controller.cancel'
  | 'browser.progress'
  | 'layout.apply'
  | 'pane.reveal'
  | 'tip.show'
  | 'pet.changed'
  | 'pet.generate.progress'
  | 'pet.hatch.progress'
  | 'skin.changed'
  | 'setup.ready'
  | 'gateway.ready'
  | 'pairing.changed'
  | 'billing.step_up.verification'
  | 'wake.detected'
  | 'wake.status'
  | 'voice.status'
  | 'voice.transcript'
  | 'voice.interrupted'
  | 'todo.updated'
  | 'review.summary'
  | 'request.cancel'
  | 'disconnected';

export interface GatewayEventMap {
  'message.delta': StreamDeltaPayload;
  'message.complete': MessageCompletePayload;
  'message.interim': MessageInterimPayload;
  'message.reaction': MessageReactionPayload;
  'message.start': Record<string, never>;
  'reasoning.delta': StreamDeltaPayload;
  'reasoning.available': StreamDeltaPayload;
  'tool.start': ToolStartPayload;
  'tool.generating': ToolGeneratingPayload;
  'tool.complete': ToolCompletePayload;
  'tool.output_risk': ToolOutputRiskPayload;
  'session.info': SessionLiveInfo;
  'session.runtime': { sessionId: string | null; payload: unknown };
  'session.snapshot': { sessionId: string; replayMode?: string; state?: unknown; snapshot?: unknown };
  'task.update': { sessionId: string; task: unknown };
  'workflow.update': { sessionId: string; workflow: unknown };
  'permission.request': { sessionId: string; permission: unknown };
  'agent.stream': { sessionId: string; stream: unknown };
  'agent.widget.stream': Record<string, unknown>;
  'agent.widget.state_changed': Record<string, unknown>;
  'widget.state_delta': Record<string, unknown>;
  'session.usage': SessionUsagePayload;
  'session.title': SessionTitlePayload;
  'session.reclaimed': SessionReclaimedPayload;
  'session.resume_progress': SessionResumeProgressPayload;
  'session.control.update': SessionControlUpdatePayload;
  'sessions.changed': ChangeSignalPayload;
  'room.routed': RoomRoutedEventPayload;
  'room.assignment': RoomAssignmentEventPayload;
  'room.message': RoomMessageEventPayload;
  'room.message.delta': RoomMessageDeltaEventPayload;
  'canvas.document.chunk': CanvasDocumentChunkEventPayload;
  'agent.terminal.output': TerminalOutputPayload;
  'terminal.close': TerminalClosePayload;
  'subagent.start': SubagentEventPayload;
  'subagent.complete': SubagentEventPayload;
  'subagent.progress': SubagentEventPayload;
  'subagent.thinking': SubagentEventPayload;
  'subagent.tool': SubagentEventPayload;
  'subagent.spawn_requested': SubagentEventPayload;
  'background.complete': SideAgentCompletePayload;
  'btw.complete': SideAgentCompletePayload;
  'moa.aggregating': MoaAggregatingPayload;
  'moa.phase': MoaPhasePayload;
  'moa.progress': MoaProgressPayload;
  'moa.reference': MoaReferencePayload;
  'error': ErrorPayload;
  'notice': NoticePayload;
  'notification.show': NotificationShowPayload;
  'notification.clear': NotificationClearPayload;
  'status.update': StatusUpdatePayload;
  'connection.request': ConnectionRequestPayload;
  'connection.update': ConnectionUpdatePayload;
  'cron.changed': ChangeSignalPayload;
  'platforms.changed': ChangeSignalPayload;
  'preview.open': PreviewOpenPayload;
  'preview.close': PreviewClosePayload;
  'preview.restart.progress': PreviewRestartProgressPayload;
  'preview.restart.complete': SideAgentCompletePayload;
  'bot_relay.outbox.pending': ChangeSignalPayload;
  'browser.controller.command': BrowserControllerCommandPayload;
  'browser.controller.cancel': BrowserControllerCancelPayload;
  'browser.progress': BrowserProgressPayload;
  'layout.apply': LayoutApplyPayload;
  'pane.reveal': PaneRevealPayload;
  'tip.show': TipShowPayload;
  'pet.changed': PetChangedPayload;
  'pet.generate.progress': PetGenerateProgressPayload;
  'pet.hatch.progress': PetHatchProgressPayload;
  'skin.changed': SkinPayload;
  'setup.ready': SetupReadyPayload;
  'gateway.ready': GatewayReadyPayload;
  'pairing.changed': ChangeSignalPayload;
  'billing.step_up.verification': BillingStepUpVerificationPayload;
  'wake.detected': WakeDetectedPayload;
  'voice.status': VoiceStatusPayload;
  'voice.transcript': VoiceTranscriptPayload;
  'voice.interrupted': Record<string, never>;
  'todo.updated': TodoUpdatedPayload;
  'review.summary': ReviewSummaryPayload;
  'request.cancel': RequestCancelPayload;
}

export interface ChangeSignalPayload {
  readonly type: string;
}

export interface StreamDeltaPayload {
  readonly text: string;
  readonly sessionId: SessionId;
}

export interface MessageCompletePayload {
  readonly sessionId: SessionId;
  readonly rowId: RowId;
  readonly text: string;
  readonly role?: 'user' | 'assistant' | 'system';
  readonly usage?: UsagePayload;
  readonly outcome: 'success' | 'error' | 'interrupted' | 'stopped';
  readonly attachments?: readonly unknown[];
  readonly mediaUrls?: readonly string[];
  readonly widgetSpec?: Record<string, unknown>;
  readonly widgetSpecs?: readonly Record<string, unknown>[];
}

export interface MessageInterimPayload {
  readonly sessionId: SessionId;
  readonly text: string;
}

export interface MessageReactionPayload {
  readonly sessionId: SessionId;
  readonly rowId: RowId;
  readonly reaction: string;
}

/** `message.react` params: a durable row id, or `newest_role` for a live row. */
export interface MessageReactParams {
  readonly session_id: string;
  readonly profile?: string | null;
  readonly row_id?: number | null;
  readonly newest_role?: string | null;
  readonly emoji?: string | null;
  readonly author?: 'user' | 'agent' | null;
}

export interface MessageReactionEntry {
  readonly emoji: string;
  readonly author: string;
  readonly at?: number | null;
  readonly seen?: boolean | null;
}

export interface MessageReactResult {
  readonly row_id: number;
  readonly reactions: readonly MessageReactionEntry[];
}

export interface ToolStartPayload {
  readonly sessionId: SessionId;
  readonly callId: string;
  readonly name: string;
  readonly args: Record<string, unknown>;
}

export interface ToolGeneratingPayload {
  readonly sessionId: SessionId;
  readonly callId: string;
  readonly argsDelta: Record<string, unknown>;
}

export interface ToolCompletePayload {
  readonly sessionId: SessionId;
  readonly callId: string;
  readonly name: string;
  readonly result: unknown;
  readonly summary?: string;
  readonly diff?: string;
  readonly todoSnapshot?: unknown;
}

export interface ToolOutputRiskPayload {
  readonly sessionId: SessionId;
  readonly callId: string;
  readonly riskType: 'prompt_injection' | 'secret' | 'pii' | 'other';
  readonly details: string;
}

export interface SessionLiveInfo {
  readonly sessionId: SessionId;
  readonly title: string;
  readonly kind: 'chat' | 'room' | 'swarm';
  readonly status: 'active' | 'idle' | 'waiting_input' | 'streaming';
  readonly agentId?: AgentId;
  readonly groupId?: GroupId;
  readonly model?: string;
  readonly tools: readonly string[];
  readonly budget?: GroupBudget;
}

export interface SessionUsagePayload {
  readonly sessionId: SessionId;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly totalTokens: number;
  readonly estimatedCostUsd?: number;
}

export interface SessionTitlePayload {
  readonly sessionId: SessionId;
  readonly title: string;
}

export interface SessionReclaimedPayload {
  readonly sessionId: SessionId;
  readonly reason: string;
  readonly newOwner?: string;
}

export interface SessionResumeProgressPayload {
  readonly sessionId: SessionId;
  readonly progress: number;
  readonly stage: string;
}

export interface SessionControlUpdatePayload {
  readonly sessionId: SessionId;
  readonly control: unknown;
}

export interface TerminalOutputPayload {
  readonly sessionId: SessionId;
  readonly processId: string;
  readonly data: string;
}

export interface TerminalClosePayload {
  readonly sessionId: SessionId;
  readonly processId: string;
  readonly exitCode: number;
}

export interface SubagentEventPayload {
  readonly sessionId: SessionId;
  readonly subagentId: string;
  readonly name: string;
  readonly data?: unknown;
}

export interface SideAgentCompletePayload {
  readonly sessionId: SessionId;
  readonly subagentId: string;
  readonly result: unknown;
}

export interface MoaAggregatingPayload {
  readonly sessionId: SessionId;
  readonly references: number;
}

export interface MoaPhasePayload {
  readonly sessionId: SessionId;
  readonly phase: string;
}

export interface MoaProgressPayload {
  readonly sessionId: SessionId;
  readonly completed: number;
  readonly total: number;
}

export interface MoaReferencePayload {
  readonly sessionId: SessionId;
  readonly referenceId: string;
  readonly output: string;
}

export interface ErrorPayload {
  readonly sessionId?: SessionId;
  readonly code: string;
  readonly message: string;
  readonly recoverable: boolean;
  readonly details?: unknown;
}

export interface NoticePayload {
  readonly key: string;
  readonly message: string;
  readonly level: 'info' | 'warning' | 'error';
  readonly action?: { label: string; action: string };
}

export interface NotificationShowPayload {
  readonly key: string;
  readonly title: string;
  readonly body: string;
  readonly level: 'info' | 'warning' | 'error';
}

export interface NotificationClearPayload {
  readonly key: string;
}

export interface StatusUpdatePayload {
  readonly sessionId: SessionId;
  readonly kind: 'status' | 'lifecycle' | 'compacting' | 'goal' | 'loop' | 'heartbeat' | 'process';
  readonly message: string;
  readonly progress?: number;
}

export interface ConnectionRequestPayload {
  readonly requestId: RequestId;
  readonly connectionId: ConnectionId;
  readonly type: string;
  readonly title: string;
  readonly description: string;
}

export interface ConnectionUpdatePayload {
  readonly connectionId: ConnectionId;
  readonly status: 'pending' | 'connected' | 'failed' | 'disconnected';
  readonly details?: string;
}

export interface PreviewOpenPayload {
  readonly sessionId: SessionId;
  readonly url: string;
  readonly title: string;
}

export interface PreviewClosePayload {
  readonly sessionId: SessionId;
  readonly tabId?: string;
}

export interface PreviewRestartProgressPayload {
  readonly taskId: string;
  readonly text: string;
  readonly level?: string;
}

export interface LayoutApplyPayload {
  readonly preset: string;
}

export interface PaneRevealPayload {
  readonly pane: string;
}

export interface TipShowPayload {
  readonly elementId: string;
  readonly text: string;
}

export interface PetChangedPayload {
  readonly petId: string;
  readonly spritesheet: string;
}

export interface PetGenerateProgressPayload {
  readonly progress: number;
  readonly stage: string;
}

export interface PetHatchProgressPayload {
  readonly progress: number;
  readonly row: number;
}

export interface SkinPayload {
  readonly name: string;
  readonly colors: Record<string, string>;
}

export interface SetupReadyPayload {
  readonly profile: string;
}

export interface BillingStepUpVerificationPayload {
  readonly url: string;
  readonly code: string;
}

export interface WakeDetectedPayload {
  readonly sessionId: SessionId;
  readonly phrase: string;
}

export interface VoiceStatusPayload {
  readonly sessionId: SessionId;
  readonly status: 'listening' | 'processing' | 'idle' | 'error';
}

export interface VoiceTranscriptPayload {
  readonly sessionId: SessionId;
  readonly text: string;
  readonly final: boolean;
}

export interface TodoUpdatedPayload {
  readonly sessionId: SessionId;
  readonly todos: readonly unknown[];
}

export interface ReviewSummaryPayload {
  readonly sessionId: SessionId;
  readonly summary: string;
  readonly issues: readonly string[];
}

export interface RequestCancelPayload {
  readonly requestId: RequestId;
  readonly reason: string;
}

export interface BrowserControllerCommandPayload {
  readonly controllerId: string;
  readonly action: string;
  readonly args: Record<string, unknown>;
}

export interface BrowserControllerCancelPayload {
  readonly controllerId: string;
}

export interface BrowserProgressPayload {
  readonly stage: string;
  readonly progress: number;
}

export interface UsagePayload {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly totalTokens: number;
  readonly estimatedCostUsd?: number;
}

// ============================================================================
// Server Request Types (Server → Client requests)
// ============================================================================

export type ApprovalChoice = 'allow' | 'deny' | 'other';

export interface ApprovalRequestParams {
  readonly sessionId: SessionId;
  readonly requestId: RequestId;
  readonly command?: string;
  readonly description?: string;
  readonly choices?: readonly ApprovalChoice[];
  readonly allowPermanent?: boolean;
  readonly allowSession?: boolean;
  readonly smartDenied?: boolean;
  readonly toolName?: string;
  readonly gatewaySessionId?: SessionId;
  readonly [key: string]: unknown;
}

export interface ApprovalResult {
  readonly choice: ApprovalChoice;
  readonly all?: boolean;
}

// ============================================================================
// Server Request Map (Server → Client requests)
// ============================================================================

export interface ServerRequestMap {
  readonly approval: { params: ApprovalServerRequestParams; result: ApprovalResult };
  readonly clarify: { params: ClarifyRequestParams; result: ClarifyResult };
  readonly 'preview.act': { params: PreviewActRequestParams; result: ValueResult };
  readonly 'preview.read': { params: ReadRangeRequestParams; result: ValueResult };
  readonly secret: { params: SecretRequestParams; result: ValueResult };
  readonly sudo: { params: SudoRequestParams; result: ValueResult };
  readonly 'terminal.read': { params: ReadRangeRequestParams; result: ValueResult };
  readonly tour: { params: TourRequestParams; result: ValueResult };
  readonly 'vault.code': { params: VaultCodeRequestParams; result: ValueResult };
  readonly 'vault.save_login': { params: VaultSaveLoginRequestParams; result: ValueResult };
  readonly 'vault.unlock_prompt': { params: VaultUnlockRequestParams; result: ValueResult };
  readonly 'window.read': { params: EmptyRequestParams; result: ValueResult };
}

export type ServerRequestMethod = keyof ServerRequestMap;

// ============================================================================
// Design Export Wire Contracts
// ============================================================================

/** One live export renderer advertised by the Gateway registry. */
export interface DesignExportFormat {
  readonly format: string;
  readonly label: string;
  readonly description: string;
}

/** The registry's current format list. The list is never inferred client-side. */
export interface DesignExportFormatsResult {
  readonly formats: readonly DesignExportFormat[];
}

/**
 * Params for `design.export`.
 *
 * The Studio request carries only text from the active buffer. A visual
 * snapshot is intentionally absent: this contract does not let a surface
 * present an invented image as the exported design.
 */
export interface DesignExportRequest {
  readonly format: string;
  readonly title: string;
  readonly author?: string;
  readonly markdownText?: string;
}

/** A rendered artifact encoded for the JSON control socket. */
export interface DesignExportSuccessResult {
  readonly ok: true;
  readonly format: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly byteLength: number;
  readonly base64: string;
  readonly exportedAt: string;
}

/** A named refusal from the export registry or renderer. */
export interface DesignExportFailureResult {
  readonly ok: false;
  readonly error: string;
}

export type DesignExportResult = DesignExportSuccessResult | DesignExportFailureResult;

// ============================================================================
// Canvas Document Wire Contracts
// ============================================================================

/** The active attempt's HTML document, projected by the Gateway. */
export interface CanvasDocumentWire {
  readonly sessionId: string;
  readonly attemptId: string;
  readonly fileName: string;
  readonly mimeType: 'text/html';
  readonly content: string;
  readonly updatedAt: string;
}

/** Params for `canvas.document.read`. Reading never creates a session. */
export interface CanvasDocumentReadParams {
  readonly sessionId: string;
}

/** A null document means the session has no saved HTML document. */
export interface CanvasDocumentReadResult {
  readonly document: CanvasDocumentWire | null;
}

/** Params for `canvas.document.write`. */
export interface CanvasDocumentWriteParams {
  readonly sessionId: string;
  readonly content: string;
  readonly language?: string;
}

/** The write answer carries exactly what the Gateway persisted. */
export interface CanvasDocumentWriteResult {
  readonly document: CanvasDocumentWire;
}

/** Params for `canvas.document.generate`. The Gateway owns the provider route. */
export interface CanvasDocumentGenerateParams {
  readonly sessionId: string;
  readonly prompt: string;
  readonly model?: string;
}

/** The generation answer is the same projection a read returns. */
export type CanvasDocumentGenerateResult = CanvasDocumentWriteResult;

/** Incremental HTML chunk emitted over `gateway:event` while `canvas.document.generate` streams. */
export interface CanvasDocumentChunkEventPayload {
  readonly sessionId: string;
  readonly delta: string;
  readonly accumulated: string;
  readonly chunkIndex: number;
  readonly done: boolean;
}

// ============================================================================
// Runtime Control Wire Contracts
// ============================================================================
// The Gateway control surface exposes session-scoped settings as key/value
// writes (`config.set`), a workspace attachment (`session.cwd.set`), a prompt
// submit (`prompt.submit`) and a turn stop (`session.interrupt`).
//
// These wire contracts were verified against the legacy desktop client, which
// speaks this protocol against the live Gateway. The TypeScript side stays
// camelCase (EN-First rule); the client below emits the snake_case wire names.

/** Params for the `config.set` method (per-session key/value settings). */
export interface RuntimeConfigSetParams {
  /** The session that owns the setting. Omitted = the gateway's active session. */
  readonly sessionId?: string | undefined;
  /** Setting key, e.g. `model` or `reasoning`. */
  readonly key: string;
  /** The value written for the key. */
  readonly value: string;
}

/**
 * Result of `config.set`.
 *
 * `deferred` means the Gateway queued the write for the next turn start —
 * a model switch requested mid-turn is applied when the turn ends.
 */
export interface RuntimeConfigSetResult {
  readonly key: string;
  readonly value: string;
  readonly deferred?: boolean;
  readonly scope?: string;
}

/** Params for `chat.send` (send a prompt to a live session). */
export interface RuntimePromptSubmitParams {
  readonly sessionId: string;
  /** The message text the Gateway records as the user turn. */
  readonly message: string;
  /** The calling surface; the Gateway records it on the turn. */
  readonly platform?: 'desktop' | 'web';
  readonly attachments?: readonly GatewayAttachment[];
}

/** Params for `session.interrupt` (stop the running turn). */
export interface RuntimeSessionInterruptParams {
  readonly sessionId: string;
}

/**
 * Params for `session.patch` — the canonical per-session write on the Gateway
 * control socket. Every field is optional; only the fields sent are patched.
 */
export interface RuntimeSessionPatchParams {
  /**
   * The session to patch. Omitted = the Gateway connection's active session,
   * which is what a desktop-scoped change means.
   */
  readonly sessionId?: string | undefined;
  readonly label?: string | null;
  /** Workspace directory hint for the session. */
  readonly workspaceHint?: string | null;
  readonly pinned?: boolean;
  /** Model selection as the Gateway records it (`<model> --provider <provider>`). */
  readonly modelProfile?: string | null;
}

/** What `session.patch` returns: the session's stored metadata after the write. */
export interface RuntimeSessionPatchResult {
  readonly label: string | null;
  readonly workspaceHint: string | null;
  readonly pinned: boolean;
  readonly modelProfile: string | null;
  readonly updatedAt: string | null;
}

// ============================================================================
// Cockpit Parity Wire Contracts (Rewind, Workboard, Devices, Updates, Meetings)
// ============================================================================

export interface SessionBranchEntry {
  readonly id: string;
  readonly label: string;
  readonly parentEntryId: string | null;
  readonly createdAt: number;
  readonly messageCount: number;
}

export interface SessionRewindPoint {
  readonly id: string;
  readonly sessionKey: string;
  readonly entryId: string;
  readonly branchId: string;
  readonly label: string;
  readonly createdAt: number;
}

export interface SessionBranchesListResult {
  readonly sessionKey: string;
  readonly activeBranchId: string;
  readonly branches: readonly SessionBranchEntry[];
  readonly rewinds: readonly SessionRewindPoint[];
}

export interface SessionBranchSwitchParams {
  readonly sessionKey: string;
  readonly branchId?: string;
  readonly leafEntryId?: string;
}

export interface SessionBranchSwitchResult {
  readonly ok: boolean;
  readonly sessionKey: string;
  readonly activeBranchId: string;
  readonly branches: readonly SessionBranchEntry[];
}

export interface WorkboardItemRecord {
  readonly id: string;
  readonly title: string;
  readonly status: 'todo' | 'in_progress' | 'done' | 'archived';
  readonly priority: 'low' | 'medium' | 'high';
  readonly assignee?: string;
  readonly updatedAt: number;
}

export interface WorkboardSnapshotResult {
  readonly sessionKey: string;
  readonly title: string;
  readonly revision: number;
  readonly updatedAt: number;
  readonly items: readonly WorkboardItemRecord[];
}

export type WorkboardUpdateOp =
  | { readonly type: 'set_title'; readonly title: string }
  | { readonly type: 'remove'; readonly itemId: string }
  | { readonly type: 'move'; readonly itemId: string; readonly status: 'todo' | 'in_progress' | 'done' | 'archived' }
  | {
      readonly type: 'upsert';
      readonly item: {
        readonly id?: string;
        readonly title: string;
        readonly status?: 'todo' | 'in_progress' | 'done' | 'archived';
        readonly priority?: 'low' | 'medium' | 'high';
        readonly assignee?: string;
      };
    };

export interface WorkboardUpdateParams {
  readonly sessionKey: string;
  readonly title?: string;
  readonly ops?: readonly WorkboardUpdateOp[];
}

export interface WorkboardActionParams {
  readonly sessionKey: string;
  readonly action: string;
  readonly itemId?: string;
  readonly params?: Record<string, unknown>;
}

export interface PairedDeviceTokenSummary {
  readonly role: string;
  readonly scopes: readonly string[];
  readonly createdAtMs: number;
  readonly rotatedAtMs?: number;
  readonly revokedAtMs?: number;
}

export interface PairedDeviceSummary {
  readonly deviceId: string;
  readonly publicKey: string;
  readonly platform?: string;
  readonly operatorLabel?: string;
  readonly role: string;
  readonly roles: readonly string[];
  readonly scopes: readonly string[];
  readonly createdAtMs: number;
  readonly tokens: Record<string, PairedDeviceTokenSummary>;
}

export interface PendingDevicePairingSummary {
  readonly requestId: string;
  readonly deviceId: string;
  readonly publicKey: string;
  readonly platform?: string;
  readonly role: string;
  readonly scopes: readonly string[];
  readonly ts: number;
}

export interface DevicePairListResult {
  readonly pending: readonly PendingDevicePairingSummary[];
  readonly paired: readonly PairedDeviceSummary[];
}

export interface DeviceTokenRotateResult {
  readonly deviceId: string;
  readonly role: string;
  readonly token: string;
  readonly scopes: readonly string[];
  readonly rotatedAtMs: number;
  readonly tokenDelivery: 'in-band' | 'withheld-cross-device';
}

export type CockpitUpdateChannel = 'stable' | 'extended-stable' | 'beta' | 'dev';

export interface UpdateStatusResult {
  readonly currentVersion: string;
  readonly latestVersion: string;
  readonly updateAvailable: boolean;
  readonly channel: CockpitUpdateChannel;
  readonly lastCheckedAt: number | null;
  readonly running: boolean;
  readonly statusText: string;
  readonly lastRun: {
    readonly runId: string;
    readonly ok: boolean;
    readonly channel: CockpitUpdateChannel;
    readonly targetVersion: string;
    readonly completedAt: number;
    readonly message: string;
  } | null;
}

export interface MeetingSessionSummary {
  readonly sessionId: string;
  readonly meetingUrl: string;
  readonly host: string;
  readonly title: string;
  readonly mode: 'observe' | 'assist' | 'transcribe' | 'agent' | 'bidi';
  readonly status: 'active' | 'ended';
  readonly joinedAt: number;
  readonly endedAt: number | null;
  readonly transcriptCount: number;
}

export interface MeetingStatusResult {
  readonly activeCount: number;
  readonly totalCount: number;
  readonly activeSession: MeetingSessionSummary | null;
}

export interface MeetingJoinParams {
  readonly meetingUrl: string;
  readonly title?: string;
  readonly mode?: 'observe' | 'assist' | 'transcribe' | 'agent' | 'bidi';
}

export type MeetingProviderId = 'google-meet' | 'zoom-meetings' | 'teams-meetings' | 'slack-huddles';
export type MeetingSetupCheckState = 'ready' | 'configuration_required' | 'unavailable' | 'unknown';

export interface MeetingSetupCheck {
  readonly id: 'runtime' | 'browser' | 'login' | 'microphone' | 'transcription' | 'realtime' | 'audio_bridge';
  readonly state: MeetingSetupCheckState;
  readonly message: string;
}

export interface MeetingModeReadiness {
  readonly mode: 'agent' | 'bidi' | 'transcribe';
  readonly installationReady: boolean;
  readonly userReady: boolean;
  readonly checks: readonly MeetingSetupCheck[];
}

export interface MeetingProviderSetupResult {
  readonly providerId: MeetingProviderId;
  readonly providerLabel: string;
  readonly installed: true;
  readonly installationReady: boolean;
  readonly userReady: boolean;
  readonly checks: readonly MeetingSetupCheck[];
  readonly modes: readonly MeetingModeReadiness[];
  readonly openedLogin?: boolean;
  readonly tested?: boolean;
  readonly retainedPage?: boolean;
}

export interface MeetingSetupParams {
  readonly providerId: MeetingProviderId;
  readonly action?: 'status' | 'open-login' | 'test';
  readonly mode?: MeetingJoinParams['mode'];
}

export interface MeetingTranscriptLine {
  readonly at: string;
  readonly speaker?: string;
  readonly text: string;
}

export interface MeetingTranscriptResult {
  readonly sessionId: string;
  readonly startIndex: number;
  readonly nextIndex: number;
  readonly lines: readonly MeetingTranscriptLine[];
}

// ============================================================================
// Bot Screen & Take Over Wire Contracts
// ============================================================================

export type ScreenWireLeaseHolder = 'human' | 'agent' | 'none';

export interface ScreenStatusParams {
  readonly sessionId?: string;
}

export interface ScreenStatusResult {
  readonly available: boolean;
  readonly streaming: boolean;
  readonly holder: ScreenWireLeaseHolder | null;
  readonly epoch: number;
  readonly reason: string | null;
}

export interface ScreenObserveParams {
  readonly sessionId?: string;
  readonly viewerId?: string;
}

export interface ScreenObserveResult {
  readonly ticket: string;
  readonly viewerId: string;
}

export interface ScreenThumbnailParams {
  readonly sessionId?: string;
  readonly viewerId: string;
}

export interface ScreenThumbnailResult {
  readonly jpegBase64: string | null;
  readonly suppressed: boolean;
}

export interface ScreenLeaseAcquireParams {
  readonly sessionId?: string;
  readonly viewerId: string;
  readonly reason?: string;
}

export interface ScreenLeaseReleaseParams {
  readonly sessionId?: string;
  readonly viewerId: string;
  readonly force?: boolean;
}

export interface ScreenLeaseResult {
  readonly acquired?: boolean;
  readonly released?: boolean;
  readonly holder: ScreenWireLeaseHolder;
  readonly epoch: number;
  readonly reason?: string | null;
}

// ============================================================================
// MNEMOS Codex Wire Contracts
// ============================================================================

export type CodexWireScopeMode = 'strict_sources' | 'sources_and_agent_web';
export type CodexWireTone = 'concise' | 'executive' | 'detailed';
export type CodexWireLanguage = 'pt' | 'en' | 'es' | 'fr';
export type CodexWireArtifactType =
  | 'audio_overview'
  | 'slide_deck'
  | 'mind_map'
  | 'report'
  | 'flashcards'
  | 'quiz'
  | 'data_table';

export interface CodexWorkspaceSummary {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly scopeMode: CodexWireScopeMode;
  readonly tags: readonly string[];
  readonly sourceIds: readonly string[];
  readonly sourceCount: number;
  readonly artifactCount: number;
  readonly tone: CodexWireTone;
  readonly language: CodexWireLanguage;
  readonly customInstructions: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CodexSourceRecord {
  readonly id: string;
  readonly codexId: string;
  readonly title: string;
  readonly originalFilename: string;
  readonly mimeType: string;
  readonly byteSize: number;
  readonly sha256: string;
  readonly casStoragePath: string;
  readonly status: 'pending' | 'indexing' | 'indexed' | 'failed' | 'disabled';
  readonly chunkCount: number;
  readonly wordCount: number;
  readonly totalTokens: number;
  readonly isActive: boolean;
  readonly contentPreview: string;
  readonly aiSummary: string;
  readonly fullContent: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CodexCitationRecord {
  readonly index: number;
  readonly pill: string;
  readonly sourceId: string;
  readonly sourceTitle: string;
  readonly chunkId?: string;
  readonly lines?: string;
  readonly quote: string;
  readonly classification?: 'supported' | 'contradicted' | 'insufficient_evidence' | 'web';
  readonly entailmentScore?: number;
  readonly url?: string;
}

export interface CodexMessageRecord {
  readonly id: string;
  readonly codexId: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly citations: readonly CodexCitationRecord[];
  readonly scopeMode?: CodexWireScopeMode;
  readonly modelName?: string | null;
  readonly reasoningEffort?: string | null;
  readonly timestamp: string;
}

export interface CodexArtifactRecord {
  readonly id: string;
  readonly codexId: string;
  readonly artifactType: CodexWireArtifactType;
  readonly title: string;
  readonly format: 'markdown' | 'mermaid' | 'json' | 'audio/mp3' | 'audio/wav';
  readonly content: string;
  readonly sourceEvidenceIds: readonly string[];
  readonly durationLabel?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
  readonly createdAt: string;
}

export interface CodexModelDescriptor {
  readonly id: string;
  readonly label: string;
  readonly providerId: string;
  readonly providerLabel: string;
}

export interface CodexCreateParams {
  readonly title: string;
  readonly description?: string;
  readonly scopeMode?: CodexWireScopeMode;
  readonly tags?: readonly string[];
  readonly tone?: CodexWireTone;
  readonly language?: CodexWireLanguage;
  readonly customInstructions?: string;
}

export interface CodexUpdateParams {
  readonly codexId: string;
  readonly title?: string;
  readonly description?: string;
  readonly scopeMode?: CodexWireScopeMode;
  readonly tags?: readonly string[];
  readonly tone?: CodexWireTone;
  readonly language?: CodexWireLanguage;
  readonly customInstructions?: string;
}

export interface CodexAddSourceParams {
  readonly codexId: string;
  readonly title?: string;
  readonly content?: string;
  readonly contentBase64?: string;
  readonly filePath?: string;
  readonly url?: string;
  readonly mimeType?: string;
  readonly originalFilename?: string;
}

export interface CodexToggleSourceParams {
  readonly codexId?: string;
  readonly sourceId: string;
  readonly active?: boolean;
}

export interface CodexQueryParams {
  readonly codexId: string;
  readonly query: string;
  readonly modelName?: string;
  readonly reasoningEffort?: string;
  readonly limit?: number;
}

export interface CodexSynthesizeArtifactParams {
  readonly codexId: string;
  readonly artifactType: CodexWireArtifactType;
  readonly title?: string;
  readonly duration?: 'short' | 'default' | 'detailed';
  readonly language?: string;
  readonly style?: string;
  readonly focusPrompt?: string;
  readonly requireLlm?: boolean;
}

export interface CodexGetResult {
  readonly codex: CodexWorkspaceSummary;
  readonly sources: readonly CodexSourceRecord[];
  readonly artifacts: readonly CodexArtifactRecord[];
  readonly messages: readonly CodexMessageRecord[];
}

export interface CodexQueryResult {
  readonly userMessage: CodexMessageRecord;
  readonly assistantMessage: CodexMessageRecord;
  readonly audit?: Readonly<Record<string, unknown>> | null;
  readonly webResults?: readonly { readonly title: string; readonly url: string; readonly snippet: string }[];
  readonly webWarning?: string;
}

export interface CodexArtifactGetResult {
  readonly artifact: CodexArtifactRecord;
  readonly audioBase64?: string;
  readonly audioMimeType?: string;
}

export interface CodexSynthesizeResult {
  readonly artifact: CodexArtifactRecord;
  readonly overviewSpec?: Readonly<Record<string, unknown>>;
  readonly llmWarning?: string;
}

// ============================================================================
// Sessions Usage Wire Contracts
// ============================================================================

/**
 * Params for `sessions.usage`, shaped after `SessionsUsageParamsSchema`.
 *
 * Only the fields a caller needs to read one session's context weight are
 * declared; the Gateway accepts more, and this contract never has to grow to
 * keep that read working.
 */
export interface SessionsUsageParams {
  /** Specific session key to analyze. */
  readonly key?: string;
  readonly agentId?: string;
  readonly startDate?: string;
  readonly endDate?: string;
  readonly mode?: 'utc' | 'gateway' | 'specific';
  /** Preset window, for when no explicit start/end date is supplied. */
  readonly range?: '7d' | '30d' | '90d' | '1y' | 'all';
  readonly groupBy?: 'instance' | 'family';
  /** Maximum rows returned; one session needs no more than one. */
  readonly limit?: number;
  /** Ask the Gateway to attach the recorded system-prompt report per row. */
  readonly includeContextWeight?: boolean;
}

/**
 * The subset of one returned usage row a context panel reads.
 *
 * `contextWeight` stays unvalidated wire data: the surface parses it once at
 * the boundary instead of trusting a shape the protocol does not type.
 */
export interface SessionsUsageRow {
  readonly key: string;
  readonly sessionId?: string;
  readonly agentId?: string;
  readonly model?: string;
  readonly provider?: string;
  /** Cheap availability flag: the row may carry a report without sending it. */
  readonly hasContextWeight?: boolean;
  readonly contextWeight?: unknown;
}

/** Result subset of `sessions.usage` that the context read consumes. */
export interface SessionsUsageResult {
  readonly updatedAt: number;
  readonly startDate: string;
  readonly endDate: string;
  readonly sessions: readonly SessionsUsageRow[];
}

// ============================================================================
// Type Exports for Consumers