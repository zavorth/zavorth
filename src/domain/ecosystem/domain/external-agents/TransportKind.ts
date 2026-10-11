/**
 * External agent transport kinds, ordered by the richness of what the runtime
 * can observe when invoking an external agent through them.
 */

export type TransportKind = 'acp' | 'mcp' | 'http' | 'cli' | 'pty';

export const TRANSPORT_KINDS: readonly TransportKind[] = ['acp', 'mcp', 'http', 'cli', 'pty'];

/**
 * Higher richness means the runtime observes more of the external agent's
 * behavior (sessions, tool requests, streaming output). Used to order a
 * transport chain so the richest reachable transport is always preferred.
 */
export const TRANSPORT_RICHNESS: Readonly<Record<TransportKind, number>> = {
  acp: 4,
  mcp: 3,
  http: 2,
  cli: 1,
  pty: 0,
};

export function isTransportKind(value: unknown): value is TransportKind {
  return typeof value === 'string' && (TRANSPORT_KINDS as readonly string[]).includes(value);
}

export function parseTransportKind(value: unknown): TransportKind | null {
  return isTransportKind(value) ? value : null;
}
