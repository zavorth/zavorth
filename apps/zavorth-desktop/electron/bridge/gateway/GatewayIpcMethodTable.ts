/**
 * Desktop IPC channel → canonical Gateway v4 method.
 *
 * The desktop renderer keeps its per-operation IPC channels; this table is the
 * single place that says which canonical method each one invokes, so the wire
 * stays owned by `@zavorth/gateway-client` and a channel cannot silently call
 * something the Gateway does not serve.
 */

export type GatewayIpcMethodRequest = {
  readonly method: string;
  readonly params?: Readonly<Record<string, unknown>>;
};

/** Operations the canonical v4 Gateway serves today. */
const CANONICAL_METHODS: Readonly<Record<string, string>> = {
  "gateway:connect": "connect",
  "gateway:disconnect": "disconnect",
  "gateway:get-state": "state",
  "gateway:wait-until-ready": "waitUntilReady",
  "gateway:get-capabilities": "capabilities",
  "gateway:session-create": "sessions.create",
  "gateway:session-list": "sessions.list",
  "gateway:session-history": "chat.history",
  "gateway:session-send": "chat.send",
  "gateway:session-close": "sessions.close",
  "gateway:session-delete": "sessions.delete",
  "gateway:session-rewind": "sessions.rewind",
  "gateway:agents-list": "agents.list",
  // Rooms are canonical entities on the v4 wire (ADR-041); the legacy
  // "groups" channels map onto them instead of a second group dialect.
  "gateway:group-list": "rooms.list",
  "gateway:group-create": "rooms.create",
  "gateway:group-update": "rooms.update",
  "gateway:group-set-leader": "rooms.update",
  "gateway:group-delete": "rooms.delete",
  "gateway:approval-pending": "approval.list",
  "gateway:approval-respond": "approval.resolve",
};

/** Operations with no canonical method yet: they must fail closed. */
const UNSERVED_CHANNELS: readonly string[] = [
  "gateway:mcp-catalog",
  "gateway:mcp-add-server",
  "gateway:mcp-test-server",
  "gateway:spend-approve",
  "gateway:spend-status",
  "gateway:cost-cap-get",
  "gateway:cost-cap-set",
  "gateway:cost-estimate",
];

/** Canonical methods whose params schema is an empty object. */
const PARAMLESS_METHODS: ReadonlySet<string> = new Set(["rooms.list"]);

/**
 * Renderer method name → canonical v4 method.
 *
 * The renderer keeps one generic call channel and names the operation itself;
 * this is the single place that says which canonical method each name invokes.
 */
const RENDERER_METHODS: Readonly<Record<string, string>> = {
  "gateway.ready": "connect",
  "gateway.capabilities": "capabilities",
  "session.create": "sessions.create",
  "session.list": "sessions.list",
  "session.close": "sessions.close",
  "session.delete": "sessions.delete",
  "session.rewind": "sessions.rewind",
  "session.patch": "sessions.patch",
  "chat.send": "chat.send",
  "config.set": "config.set",
  "chat.history": "chat.history",
  "chat.abort": "chat.abort",
  "agents.list": "agents.list",
  "agents.create": "agents.create",
  "agents.update": "agents.update",
  "approval.list": "approval.list",
  "approval.resolve": "approval.resolve",
  "room.send": "room.send",
  "rooms.list": "rooms.list",
  "rooms.create": "rooms.create",
  "rooms.update": "rooms.update",
  "rooms.delete": "rooms.delete",
};

/** Renderer methods with no canonical v4 method: they must fail closed. */
const UNSERVED_RENDERER_METHODS: readonly string[] = ["mcp.catalog", "mcp.servers.add", "mcp.servers.test"];

/** Normalizes a renderer payload into the canonical request shape. */
function normalizeParams(channel: string, args: readonly unknown[]): Record<string, unknown> | undefined {
  const [first] = args;
  if (channel === "gateway:connect") {
    return undefined;
  }
  if (channel === "gateway:session-close" || channel === "gateway:session-delete") {
    return typeof first === "string" ? { key: first } : undefined;
  }
  if (channel === "gateway:group-set-leader") {
    const record = asRecord(first);
    return record ? { roomId: record.roomId ?? record.groupId, leaderSessionId: record.leaderSessionId ?? null } : undefined;
  }
  if (channel === "gateway:group-delete") {
    const record = asRecord(first);
    const roomId = typeof first === "string" ? first : record?.roomId ?? record?.groupId;
    return typeof roomId === "string" ? { roomId } : undefined;
  }
  if (channel === "gateway:group-update") {
    const record = asRecord(first);
    return record ? { ...record, roomId: record.roomId ?? record.groupId } : undefined;
  }
  const record = asRecord(first);
  return record ?? undefined;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export type GatewayIpcMethodResolution =
  | { readonly ok: true; readonly request: GatewayIpcMethodRequest }
  | { readonly ok: false; readonly reason: "unserved" | "bad-params"; readonly channel: string };

/** Resolves one IPC invocation into the canonical request it must make. */
export function resolveGatewayIpcMethod(channel: string, args: readonly unknown[]): GatewayIpcMethodResolution {
  if (UNSERVED_CHANNELS.includes(channel)) {
    return { ok: false, reason: "unserved", channel };
  }
  const method = CANONICAL_METHODS[channel];
  if (!method) {
    return { ok: false, reason: "unserved", channel };
  }
  // Lifecycle operations are not wire requests.
  if (method === "connect" || method === "disconnect" || method === "state" || method === "waitUntilReady" || method === "capabilities") {
    return { ok: true, request: { method } };
  }
  const params = normalizeParams(channel, args);
  if (!params) {
    if (PARAMLESS_METHODS.has(method)) {
      return { ok: true, request: { method, params: {} } };
    }
    return { ok: false, reason: "bad-params", channel };
  }
  return { ok: true, request: { method, params } };
}

export const UNSERVED_GATEWAY_IPC_CHANNELS: readonly string[] = UNSERVED_CHANNELS;

/** Renderer methods that must fail closed on the canonical wire. */
export const UNSERVED_RENDERER_GATEWAY_METHODS: readonly string[] = UNSERVED_RENDERER_METHODS;

/**
 * Resolves a renderer method call into the canonical request it must make.
 * Lifecycle names (`gateway.ready`) resolve without params.
 */
export function resolveRendererGatewayMethod(
  method: string,
  params: unknown,
): GatewayIpcMethodResolution {
  if (UNSERVED_RENDERER_METHODS.includes(method)) {
    return { ok: false, reason: "unserved", channel: method };
  }
  const canonical = RENDERER_METHODS[method];
  if (!canonical) {
    return { ok: false, reason: "unserved", channel: method };
  }
  if (canonical === "connect" || canonical === "capabilities") {
    return { ok: true, request: { method: canonical } };
  }
  const record = asRecord(params);
  if (!record) {
    if (PARAMLESS_METHODS.has(canonical)) {
      return { ok: true, request: { method: canonical, params: {} } };
    }
    return { ok: false, reason: "bad-params", channel: method };
  }
  return { ok: true, request: { method: canonical, params: record } };
}