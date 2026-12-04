# Conversations Protocol v1

Status: **frozen for the UI handoff** on 2026-12-03. Changes must be additive and versioned.

This document is the boundary between the backend/transport layer and the Conversations UI.
The UI owns presentation only. It must not read SQLite, call the host directly, or invent
conversation state.

## Transport chain

```text
Renderer (presentation)
  -> GatewayClient methods (listConversations, createConversation, createOrGetDm, ...)
  -> RendererIpcTransport -> api.ipcSend('gateway:call', JSON-RPC request)
  -> GatewayRpcRouter (Electron main)
  -> GatewayClientImpl (gateway-client-core)
  -> host control socket (conversation.* methods)

Renderer (realtime)
  -> desktopBridge.sendIpc('gateway:realtime-ticket')
  -> WebSocket /api/domain/surface/web/conversations/ws?ticket=...
```

The Desktop never talks to SQLite. The host is the authority for channels, membership,
routing, and approvals.

## Request/response RPCs

All methods use the existing control-socket envelope:

```json
{ "id": "request-1", "method": "conversation.list", "params": {} }
```

Success responses use `{ "id": "request-1", "result": { ... } }`; failures use the standard
gateway error envelope with `code` and `message`.

### `conversation.list`

Returns the conversations visible to the authenticated actor.

```ts
listConversations(): Promise<{ conversations: readonly Channel[] }>
```

### `conversation.create`

Creates a channel. `id` is optional; omitting it lets the host generate one.
A `role_restricted` channel requires at least one `audienceRoleIds` entry.
Members may be people or agents; `autoReply` only applies to agents, and sending it for a
person is rejected as `invalid_params`.

```ts
createConversation(params: {
  id?: string;
  name: string;
  visibility: 'public' | 'private' | 'role_restricted' | 'user_only';
  topic?: string;
  audienceRoleIds?: readonly string[];
  members?: readonly {
    memberType: 'person' | 'agent';
    memberId: string;
    role?: 'owner' | 'admin' | 'member';
    autoReply?: boolean;
  }[];
}): Promise<{ conversation: Channel }>
```

### `conversation.dm`

Creates or returns the canonical DM for the participant set. Repeating the same set returns
the same `conversation.id`. The caller must be one of the participants.

```ts
createOrGetDm(params: {
  participants: readonly { type: 'person' | 'agent'; id: string }[];
  name?: string;
}): Promise<{ conversation: Channel }>
```

### `conversation.get`

Returns one authorized conversation and its active members.

```ts
getConversation(params: { conversationId: string }): Promise<{
  conversation: Channel;
  members: readonly ConversationMember[];
}>
```

### `conversation.join` and `conversation.leave`

Self-service membership for public and role-restricted channels. Private, user-only,
and direct conversations cannot be joined.

```ts
joinConversation(params: { conversationId: string }): Promise<{ member: ConversationMember }>
leaveConversation(params: { conversationId: string }): Promise<{ ok: true; conversationId: string }>
```

### `conversation.members.add`, `remove` and `update`

Membership management requires an owner/admin at the organization or channel level.
Direct messages and user-only channels cannot be modified.

```ts
addConversationMember(params: {
  conversationId: string;
  memberType: 'person' | 'agent';
  memberId: string;
  role?: 'owner' | 'admin' | 'member';
  autoReply?: boolean;
}): Promise<{ member: ConversationMember }>

removeConversationMember(params: {
  conversationId: string;
  memberType: 'person' | 'agent';
  memberId: string;
}): Promise<{ ok: true; conversationId: string }>

updateConversationMember(params: {
  conversationId: string;
  memberType: 'agent';
  memberId: string;
  autoReply: boolean;
}): Promise<{ member: ConversationMember }>
```

### `conversation.send`

Sends one message with durable idempotency. Repeating the same `(orgId, userId, clientId)`
with the same payload replays the stored receipt and does not execute the delivery again.

```ts
sendConversationMessage(params: {
  conversationId: string;
  clientId: string;       // caller-generated, required
  body: string;
  threadId?: string | null;
  sessionId?: string;     // delivery session; defaults to conversationId
  platform?: string;
}): Promise<{
  conversationId: string;
  orgId: string;
  clientId: string;
  replayed: boolean;
  result: unknown;        // delivery-specific result
}>
```

The desktop client exposes this RPC as `sendConversationMessage`. Adapter-only payloads
continue to use `LogicalConversationSendParams/Result`; the old
`ConversationSendParams/Result` names remain as deprecated aliases.

### `conversation.reconcile`

Looks up a previous submission after a reconnect or restart.

```ts
reconcileConversationSubmission(params: { clientId: string }): Promise<
  | { status: 'found_completed'; result: unknown }
  | { status: 'definitely_absent' }
  | { status: 'indeterminate'; reason: string }
>
```

### `conversation.realtime.state`

Returns the durable realtime projection for the authenticated actor: observed presence,
per-channel and per-thread reads, channel unread counts and thread unread counts. The
projection is scoped to conversations the actor can read; presence never leaks `hidden`
as online.

```ts
getConversationRealtimeState(): Promise<{
  presence: readonly Presence[];
  channelReads: readonly ChannelReads[];
  threadReads: readonly ThreadReads[];
  unread: readonly { conversationId: string; unreadCount: number }[];
  threadUnread: readonly { conversationId: string; threadId: string; unreadCount: number }[];
}>
```

### `conversation.read`, `conversation.thread.read` and `conversation.presence.set`

Reads and presence are durable and idempotent. `lastReadAt` defaults to the host clock and
must be a non-negative finite number when supplied. `muted` is channel-level only. The
returned read/presence is the canonical persisted record.

```ts
markConversationRead(params: {
  conversationId: string;
  lastReadMessageId?: string | null;
  lastReadAt?: number;
  muted?: boolean;
}): Promise<{ read: ChannelReads }>

markConversationThreadRead(params: {
  conversationId: string;
  threadId: string;
  lastReadMessageId?: string | null;
  lastReadAt?: number;
}): Promise<{ read: ThreadReads }>

setConversationPresence(params: {
  status: 'online' | 'away' | 'busy' | 'hidden' | 'offline';
}): Promise<{ presence: Presence }>
```

`conversation.presence.set` is optional when a realtime socket is open: `heartbeat` and
`presence.set` frames already update presence. A person becomes `offline` only when their
last realtime device disconnects; stale presence expires to `offline` after the host TTL.

### Threads, pins and follows

```ts
listThreadMessages(params: { conversationId: string; rootMessageId: string }): Promise<{ messages: Message[] }>
replyInThread(params: { conversationId: string; rootMessageId: string; body: string }): Promise<{ message: Message }>
pinConversationMessage(params: { conversationId: string; messageId: string }): Promise<{ pin: unknown }>
unpinConversationMessage(params: { conversationId: string; messageId: string }): Promise<{ removed: boolean }>
setConversationFollow(params: { conversationId: string; threadId?: string | null; follow: boolean }): Promise<unknown>
```

### Approvals and decisions

```ts
listConversationApprovals(params: { conversationId: string; surface?: 'desktop' }): Promise<{
  approvals: readonly Record<string, unknown>[];
  presentations?: readonly Record<string, unknown>[];
}>
decideConversationApproval(params: {
  approvalId: string;
  decision: 'approve' | 'reject';
  idempotencyKey?: string;
}): Promise<{ approval: Record<string, unknown> }>
reconcileConversationApproval(params: {
  approvalId: string;
  outcome: 'succeeded' | 'failed';
  error?: string;
}): Promise<{ approval: Record<string, unknown> }>
listDecisions(params?: { conversationId?: string; groupKey?: string }): Promise<{ decisions: readonly Record<string, unknown>[] }>
answerDecision(params: {
  decisionId: string;
  revision: number;
  answers: readonly {
    questionId: string;
    selectedOptionIds: readonly string[];
    writeInText?: string;
  }[];
  deny?: boolean;
}): Promise<{ decision: Record<string, unknown> }>
reconcileDecision(params: {
  decisionId: string;
  outcome: 'completed' | 'failed';
  evidence: string;
}): Promise<{ decision: Record<string, unknown> }>
```

## Data model

Canonical types live in `packages/gateway-client-core/src/protocol.ts`. Every entity carries
`orgId`; the personal workspace uses `org-personal`.

### `Channel`

| Field | Type | Notes |
|---|---|---|
| `id` | `string` | Conversation identity |
| `orgId` | `string` | Tenant boundary |
| `backend` | `'local' \| 'gateway'` | Delivery adapter |
| `kind` | `'channel' \| 'dm'` | Channel or direct message |
| `name` | `string` | Display name |
| `visibility` | `'public' \| 'private' \| 'role_restricted' \| 'user_only'` | Authorization policy |
| `audienceRoleIds` | `string[]` | Roles allowed for `role_restricted` |
| `memberSessionIds` | `string[]` | Agent session members |
| `createdByUserId` | `string` | Creator |
| `createdAt` / `updatedAt` | `number` | Epoch milliseconds |
| `topic` | `string?` | Optional topic |
| `dmKey` | `string?` | Canonical DM identity |
| `sessionId` | `string?` | Direct conversation session |
| `leaderSessionId` | `string \| null?` | Room routing leader |
| `routing` | `GroupRoutingPolicy?` | Room routing policy |
| `archivedAt` | `number \| null?` | Archive marker |
| `metadata` | `Record<string, unknown>?` | Extension bag |

### `Message`

| Field | Type | Notes |
|---|---|---|
| `id` | `string` | Message identity |
| `orgId` | `string` | Tenant boundary |
| `channelId` | `string` | Conversation identity |
| `author` | `{ type: 'person' \| 'agent' \| 'system'; id: string }` | Author |
| `role` | `'user' \| 'assistant' \| 'system' \| 'tool'` | Transcript role |
| `body` | `string` | Message text |
| `createdAt` / `updatedAt` | `number` | Epoch milliseconds |
| `clientId` | `string?` | Idempotency key |
| `threadId` | `string \| null?` | Thread root |
| `metadata` | `Record<string, unknown>?` | Extension bag |

### `ChannelReads`, `ThreadReads`, `Presence`

| Type | Key fields |
|---|---|
| `ChannelReads` | `orgId`, `channelId`, `userId`, `lastReadMessageId`, `lastReadAt`, `muted`, `updatedAt` |
| `ThreadReads` | `orgId`, `channelId`, `threadId`, `userId`, `lastReadMessageId`, `lastReadAt`, `updatedAt` |
| `Presence` | `orgId`, `subject { type, id }`, `status`, `lastSeenAt`, `updatedAt` |

Presence statuses: `online`, `away`, `busy`, `hidden`, `offline`.

## Realtime protocol

Server to client frames:

```json
{ "type": "ready", "orgId": "org-personal", "userId": "user-local", "deviceId": "desktop" }
{ "type": "event", "event": { "seq": 1, "type": "message.created", "...": "..." } }
{ "type": "subscribed", "conversationId": "channel-general" }
{ "type": "unsubscribed", "conversationId": "channel-general" }
{ "type": "resume", "events": [], "cursor": 0 }
{ "type": "ack", "cursor": 1 }
{ "type": "presence", "presence": { "orgId": "org-personal", "subject": { "type": "person", "id": "user-local" }, "status": "online", "lastSeenAt": 1796256000000, "updatedAt": 1796256000000 } }
{ "type": "snapshot", "state": { "presence": [], "channelReads": [], "threadReads": [], "unread": [], "threadUnread": [] } }
{ "type": "error", "code": "invalid_params", "message": "..." }
```

Client to server frames:

```json
{ "type": "subscribe", "conversationId": "channel-general" }
{ "type": "unsubscribe", "conversationId": "channel-general" }
{ "type": "resume", "sinceSeq": 10 }
{ "type": "ack", "seq": 10 }
{ "type": "heartbeat", "status": "online" }
{ "type": "presence.set", "status": "busy" }
{ "type": "typing", "conversationId": "channel-general", "active": true, "threadId": "message-root" }
{ "type": "read", "conversationId": "channel-general", "lastReadMessageId": "message-1", "lastReadAt": 1796256000000, "muted": false }
{ "type": "thread.read", "conversationId": "channel-general", "threadId": "message-root", "lastReadMessageId": "message-2", "lastReadAt": 1796256000100 }
{ "type": "snapshot" }
```

`snapshot` returns the same projection as `conversation.realtime.state`. `heartbeat` and
`presence.set` accept the five presence statuses; `hidden` is observed as `offline` by other
actors. Malformed IDs, timestamps or booleans return an `error` frame and never coerce.

Event types:

- `conversation.created`, `conversation.updated`;
- `message.created`, `message.updated`, `message.deleted`;
- `message.read`, `thread.read`;
- `thread.created`, `thread.updated`;
- `presence.changed`;
- `typing.start`, `typing.stop`.

## Error codes

`conversation.*` failures use:

- `invalid_params` — malformed or missing required fields;
- `not_found` — conversation or message does not exist;
- `forbidden` — actor is not allowed to read/write the conversation;
- `conflict` — `clientId` reused with a different payload;
- `pending` — the same `clientId` is in flight or indeterminate.

## Fixtures

Canonical payloads: `docs/protocol/fixtures/conversations-v1.json`.
They are shaped exactly like the real RPC results and can be used as UI mocks.

## Local workflow

1. Start the host from the repository root: `npm run dev` (or `npm run start:supervised`).
2. Start the Electron shell: `npm --prefix apps/zavorth-desktop run dev:electron`.
   This step requires an installed `electron` binary.
3. For jsdom/unit work, inject the fixture JSON through a fake `ConversationHostRpcClient`.
   Do not call the host from component tests.
4. Treat `conversation.list` as the source of channels and `conversation.create` /
   `conversation.dm` as the only creation paths. Local stores are projections, not authority.

## Compatibility rules

1. Add fields; never rename or remove existing ones.
2. New enum values must degrade to a neutral state in the UI.
3. `clientId` is always caller-generated and required on send.
4. The host remains the authority for membership, routing and approvals.
5. UI code must not import SQLite or host-only modules.

## Acceptance evidence

- `tests/domain/gateway/application/ConversationRpcAcceptance.test.ts` — organization isolation,
  visibility rules, role access, DM privacy, polymorphic members, autoReply, list, create, DM,
  send/replay and restart through the control socket.
- `apps/zavorth-desktop/tests/gateway-rpc-router.test.ts` — IPC method mapping.
- `apps/zavorth-desktop/tests/gateway-client-conversation-contract.test.ts` — wire method names.
- `apps/zavorth-desktop/tests/conversation-foundation.test.ts` /
  `conversation-persistence.test.ts` / `conversation-durable-idempotency.test.ts` — Phase 0/1
  regression coverage.
- `tests/domain/gateway/application/ConversationRealtimeAcceptance.test.ts` — Phase 3 real
  socket acceptance: `message.created` publication, unread/read clearing, presence frames,
  hidden masking, last-device disconnect, thread reads, SQLite hydration and strict validation.
- `tests/domain/gateway/infrastructure/SqliteGatewayConversationStoreMigration.test.ts` —
  schema v3 tables for channel reads, thread reads and presence.
