import { atom } from 'nanostores';
import {
  createGatewayClient,
  WsTransport,
  type ConversationSpace,
  type GatewayClient,
  type OrgId,
} from '@zavorth/gateway-client-core';

export type RemoteSpaceConnectionStatus =
  | 'connected'
  | 'connecting'
  | 'reconnecting'
  | 'disconnected';

export const remoteSpaceStatusStore = atom<Readonly<Record<string, RemoteSpaceConnectionStatus>>>({});

function setRemoteSpaceStatus(spaceId: string, status: RemoteSpaceConnectionStatus): void {
  remoteSpaceStatusStore.set({
    ...remoteSpaceStatusStore.get(),
    [spaceId]: status,
  });
}

const REMOTE_SPACES_STORAGE_KEY = 'zavorth:remote-spaces';

export interface ParsedInviteUri {
  readonly kind: 'person' | 'zavorth_peer';
  readonly code: string;
  readonly nodeId: string | null;
  readonly endpoint: string | null;
}

export interface RemoteSpaceConnectionRecord {
  readonly space: ConversationSpace;
  readonly endpoint: string;
  readonly nodeId: string | null;
  readonly sharedSecret: string | null;
  readonly peerLabel: string | null;
  readonly joinedAt: number;
}

export function parseInviteUri(raw: string): ParsedInviteUri {
  const trimmed = raw.trim();
  if (!trimmed.toLowerCase().startsWith('zavorth://')) {
    return { kind: 'person', code: trimmed, nodeId: null, endpoint: null };
  }
  const isPair = /^zavorth:\/\/pair/i.test(trimmed);
  try {
    const normalized = trimmed.replace(/^zavorth:\/\//i, 'https://zavorth.local/');
    const url = new URL(normalized);
    const code = (
      url.searchParams.get('code') ||
      url.pathname.replace(/^\/(?:join|pair)\/?/i, '')
    ).trim();
    const nodeId = url.searchParams.get('node')?.trim() || null;
    const endpoint = url.searchParams.get('endpoint')?.trim() || null;
    return {
      kind: isPair ? 'zavorth_peer' : 'person',
      code,
      nodeId,
      endpoint,
    };
  } catch {
    return { kind: isPair ? 'zavorth_peer' : 'person', code: trimmed, nodeId: null, endpoint: null };
  }
}

export function toHttpBaseUrl(endpoint: string): string {
  return endpoint
    .trim()
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://')
    .replace(/\/+$/, '');
}

export function toWsUrl(endpoint: string): string {
  const clean = endpoint.trim().replace(/\/+$/, '');
  if (/^wss?:\/\//i.test(clean)) return clean;
  if (/^https:\/\//i.test(clean)) return clean.replace(/^https:\/\//i, 'wss://');
  if (/^http:\/\//i.test(clean)) return clean.replace(/^http:\/\//i, 'ws://');
  return clean;
}

export function listStoredRemoteSpaces(): readonly RemoteSpaceConnectionRecord[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(REMOTE_SPACES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as RemoteSpaceConnectionRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveStoredRemoteSpace(record: RemoteSpaceConnectionRecord): readonly RemoteSpaceConnectionRecord[] {
  const existing = listStoredRemoteSpaces().filter((r) => r.space.id !== record.space.id);
  const next = [...existing, record];
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(REMOTE_SPACES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors.
    }
  }
  return next;
}

export function removeStoredRemoteSpace(spaceId: OrgId): readonly RemoteSpaceConnectionRecord[] {
  const next = listStoredRemoteSpaces().filter((r) => r.space.id !== spaceId);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(REMOTE_SPACES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors.
    }
  }
  return next;
}

const activeRemoteClients = new Map<string, GatewayClient>();

export async function claimRemoteSpaceInvite(input: {
  readonly endpoint: string;
  readonly code: string;
  readonly peerLabel?: string;
}): Promise<RemoteSpaceConnectionRecord> {
  const httpBase = toHttpBaseUrl(input.endpoint);
  const res = await fetch(`${httpBase}/api/node-mesh/space/invite/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code: input.code,
      ...(input.peerLabel ? { peerLabel: input.peerLabel } : {}),
    }),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    readonly ok?: boolean;
    readonly error?: string;
    readonly space?: ConversationSpace;
    readonly pairingClaim?: { readonly nodeId: string; readonly sharedSecret: string } | null;
  };
  if (!res.ok || !payload.ok || !payload.space) {
    throw new Error(payload.error || `Remote host rejected invite (HTTP ${res.status}).`);
  }
  const record: RemoteSpaceConnectionRecord = {
    space: {
      ...payload.space,
      hostEndpoint: input.endpoint,
    },
    endpoint: input.endpoint,
    nodeId: payload.pairingClaim?.nodeId ?? null,
    sharedSecret: payload.pairingClaim?.sharedSecret ?? null,
    peerLabel: input.peerLabel ?? null,
    joinedAt: Date.now(),
  };
  saveStoredRemoteSpace(record);
  return record;
}

export async function connectRemoteSpaceClient(
  record: RemoteSpaceConnectionRecord,
): Promise<GatewayClient> {
  const existing = activeRemoteClients.get(record.space.id);
  if (existing) return existing;

  setRemoteSpaceStatus(record.space.id, 'connecting');
  const wsUrl = toWsUrl(record.endpoint);
  const httpBaseUrl = toHttpBaseUrl(record.endpoint);
  const transport = new WsTransport({
    clientId: `remote-space-${record.nodeId || record.space.id}`,
    url: wsUrl,
    httpBaseUrl,
    ...(record.sharedSecret ? { token: record.sharedSecret } : {}),
    onStateChange: (nextState) => {
      if (
        nextState === 'connected' ||
        nextState === 'connecting' ||
        nextState === 'reconnecting' ||
        nextState === 'disconnected'
      ) {
        setRemoteSpaceStatus(record.space.id, nextState);
      }
    },
  });
  const client = createGatewayClient(transport);
  activeRemoteClients.set(record.space.id, client);
  try {
    await client.connect();
    setRemoteSpaceStatus(record.space.id, 'connected');
  } catch {
    setRemoteSpaceStatus(record.space.id, 'reconnecting');
  }
  return client;
}

export async function reconnectRemoteSpaceClient(spaceId: string): Promise<GatewayClient | null> {
  await disconnectRemoteSpaceClient(spaceId);
  const record = loadStoredRemoteSpaces().find((entry) => entry.space.id === spaceId);
  if (!record) return null;
  return connectRemoteSpaceClient(record);
}

export function getActiveRemoteSpaceClient(spaceId: string | null | undefined): GatewayClient | null {
  if (!spaceId) return null;
  return activeRemoteClients.get(spaceId) ?? null;
}

export async function disconnectRemoteSpaceClient(spaceId: string): Promise<void> {
  const client = activeRemoteClients.get(spaceId);
  if (!client) {
    setRemoteSpaceStatus(spaceId, 'disconnected');
    return;
  }
  activeRemoteClients.delete(spaceId);
  setRemoteSpaceStatus(spaceId, 'disconnected');
  try {
    await client.disconnect();
  } catch {
    // Ignore close errors.
  }
}
