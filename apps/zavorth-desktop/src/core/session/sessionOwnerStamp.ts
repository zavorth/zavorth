/**
 * Which gateway owns a session row.
 *
 * The renderer paints backend truth, so a row must carry the identity of the
 * gateway that served it: the endpoint plus the gateway profile. That identity
 * answers two questions later — whether cached fields may ride along when the
 * row is refreshed, and which delivery plane (gateway or local) a resume/send
 * targets. Without it, a refresh after a profile switch could splice a
 * same-named session's transcript from the previous profile, and a restored
 * gateway session could be resumed against the local plane.
 *
 * The legacy desktop stamped only non-local registry rows because a bare local
 * row still routed through its profile-scoped API. This desktop separates the
 * gateway plane from the local persistence plane, so every gateway-served row
 * is stamped; an unstamped row is a local-plane row by definition.
 */
import type { SessionOwnerStamp } from './types.js';

/** The connection facts this policy needs; `GatewayStatusPayload` satisfies it. */
export interface SessionOwnerSource {
  readonly connected: boolean;
  readonly url: string;
  readonly profileName?: string | null;
}

/**
 * Exact owner from live connection facts. Returns null when there is no
 * gateway to name, so a caller never invents an owner from a bare profile.
 */
export function resolveSessionOwner(source: SessionOwnerSource): SessionOwnerStamp | null {
  if (!source.connected) return null;
  const connectionId = source.url.trim().replace(/\/+$/, '');
  if (!connectionId) return null;
  return {
    connectionId,
    profile: (source.profileName ?? '').trim() || 'default',
  };
}

/** Both owners name the same gateway socket and profile; undefined = local. */
export function sessionOwnersEqual(
  a: SessionOwnerStamp | undefined,
  b: SessionOwnerStamp | undefined,
): boolean {
  if (!a || !b) return a === b;
  return a.connectionId === b.connectionId && a.profile === b.profile;
}

/**
 * Stamps an unowned row with its serving owner. A row that already names an
 * exact owner is returned untouched — an explicit tag is authoritative and the
 * ambient owner must never rewrite it. Without an owner the same object comes
 * back, so local rows keep reference identity.
 */
export function stampSessionOwner<T extends object>(
  row: T,
  owner: SessionOwnerStamp | null | undefined,
): T & { readonly owner?: SessionOwnerStamp } {
  if (!owner) return row;
  if ((row as { readonly owner?: SessionOwnerStamp }).owner) return row;
  return { ...row, owner };
}

/** Gateway rows read the gateway plane; unstamped rows are local. */
export function sessionOwnerBackend(owner: SessionOwnerStamp | undefined): 'gateway' | 'local' {
  return owner ? 'gateway' : 'local';
}

/**
 * Delivery plane for a conversation target. An exact gateway owner always wins
 * — even while the socket is momentarily down, because the local plane never
 * held that session. An unlisted/synthetic row (bot chats, a fresh draft) uses
 * the ambient plane: the live gateway when one is connected.
 */
export function resolveConversationBackend(
  owner: SessionOwnerStamp | undefined,
  gatewayLive: boolean,
): 'gateway' | 'local' {
  if (owner) return 'gateway';
  return gatewayLive ? 'gateway' : 'local';
}

/**
 * Whether a fresh row may inherit cached fields (transcript, cwd, pin state)
 * from a prior row. Only the same plane and the same exact owner may merge; a
 * plane change or a different connection/profile starts from the fresh row.
 */
export function canReusePriorSessionFields(
  priorOwner: SessionOwnerStamp | undefined,
  nextOwner: SessionOwnerStamp | undefined,
): boolean {
  return sessionOwnersEqual(priorOwner, nextOwner);
}
