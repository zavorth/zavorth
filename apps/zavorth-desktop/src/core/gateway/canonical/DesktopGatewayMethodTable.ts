/**
 * Desktop surface method → canonical Gateway v4 method.
 *
 * The desktop stores call a small, stable method surface. This module is the
 * single place that says which canonical method each one invokes and how its
 * params are translated, so the renderer never speaks a dialect of its own.
 * It is pure and Electron-free: the main-process bridge imports the same
 * resolution path, so both ends of the IPC agree by construction.
 */

export type DesktopGatewayRequest = {
  readonly method: string;
  readonly params: Readonly<Record<string, unknown>>;
};

/** The desktop's own method names, with their canonical method and params. */
const DESKTOP_METHODS: Readonly<Record<string, (args: Record<string, unknown>) => Record<string, unknown> | null>> = {
  listAgents: () => ({}),
  listSessions: () => ({}),
  createSession: (args) => ({ label: args.title }),
  sendMessage: (args) => ({ sessionKey: args.sessionId, message: args.message }),
  getSessionHistory: (args) => ({ sessionKey: args.sessionKey ?? args.sessionId }),
  subscribeSession: (args) => ({ key: args.sessionKey ?? args.sessionId }),
  listGroups: () => ({}),
  createGroup: (args) => ({
    name: args.name,
    ...(args.sessionIds ? { sessionIds: args.sessionIds } : {}),
    ...(args.leaderSessionId === undefined ? {} : { leaderSessionId: args.leaderSessionId }),
    ...(args.routing ? { routing: args.routing } : {}),
  }),
  updateGroup: (args) => ({
    roomId: args.groupId,
    ...(args.routing ? { routing: args.routing } : {}),
  }),
  sendRoomMessage: (args) => ({ roomId: args.groupId, message: args.message }),
  listApprovals: () => ({}),
  resolveApproval: (args) => ({ id: args.id, decision: args.decision }),
};

/** The canonical method each desktop method invokes. */
const CANONICAL_METHODS: Readonly<Record<string, string>> = {
  listAgents: "agents.list",
  listSessions: "sessions.list",
  createSession: "sessions.create",
  sendMessage: "chat.send",
  getSessionHistory: "chat.history",
  subscribeSession: "sessions.messages.subscribe",
  listGroups: "rooms.list",
  createGroup: "rooms.create",
  updateGroup: "rooms.update",
  sendRoomMessage: "room.send",
  listApprovals: "approval.list",
  resolveApproval: "approval.resolve",
};

/** Desktop methods the canonical v4 Gateway does not serve yet. */
const UNSERVED_DESKTOP_METHODS: readonly string[] = [];

export type DesktopMethodResolution =
  | { readonly ok: true; readonly request: DesktopGatewayRequest }
  | { readonly ok: false; readonly reason: "unknown" | "bad-params"; readonly method: string };

/** Resolves one desktop surface call into the canonical request it must make. */
export function resolveDesktopGatewayMethod(
  method: string,
  args: unknown,
): DesktopMethodResolution {
  if (UNSERVED_DESKTOP_METHODS.includes(method)) {
    return { ok: false, reason: "unknown", method };
  }
  const canonical = CANONICAL_METHODS[method];
  const build = DESKTOP_METHODS[method];
  if (!canonical || !build) {
    return { ok: false, reason: "unknown", method };
  }
  const record =
    typeof args === "object" && args !== null && !Array.isArray(args)
      ? (args as Record<string, unknown>)
      : {};
  const params = build(record);
  if (!params) {
    return { ok: false, reason: "bad-params", method };
  }
  return { ok: true, request: { method: canonical, params } };
}

/** Every desktop method name the resolver knows, for support reporting. */
export const DESKTOP_GATEWAY_METHODS: readonly string[] = Object.keys(CANONICAL_METHODS);