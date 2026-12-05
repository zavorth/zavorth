import crypto from 'node:crypto';
import type { SpaceMember } from '../../../../packages/gateway-client-core/src/protocol.js';

export interface FederatedPeerEnvelope {
  readonly spaceId: string;
  readonly conversationId: string;
  readonly nodeId: string;
  readonly senderUserId: string;
  readonly body: string;
  readonly timestamp: number;
}

export interface FederatedPeerPingResult {
  readonly nodeId: string;
  readonly reachable: boolean;
  readonly latencyMs: number | null;
  readonly status: 'online' | 'paired_local_only' | 'unreachable';
  readonly detail: string;
}

/**
 * Pluggable transport contract for dispatching signed messages or health checks
 * to a paired remote Zavorth peer over any network (LAN, Tailscale, WireGuard,
 * Cloudflare Tunnel, reverse proxy, etc.).
 */
export interface RemotePeerTransportAdapter {
  ping(endpoint: string, nodeId: string, timeoutMs?: number): Promise<{ readonly ok: boolean; readonly latencyMs: number; readonly detail: string }>;
  dispatch(endpoint: string, envelope: FederatedPeerEnvelope, signature: string): Promise<{ readonly ok: boolean; readonly detail: string }>;
}

export function signFederatedEnvelope(
  envelope: FederatedPeerEnvelope,
  sharedSecret: string,
): string {
  const payload = `${envelope.spaceId}:${envelope.conversationId}:${envelope.nodeId}:${envelope.timestamp}:${envelope.body}`;
  return crypto.createHmac('sha256', sharedSecret).update(payload).digest('hex');
}

export function verifyFederatedEnvelopeSignature(
  envelope: FederatedPeerEnvelope,
  sharedSecret: string,
  signature: string,
): boolean {
  const expected = signFederatedEnvelope(envelope, sharedSecret);
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(signature, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export class HttpRemotePeerTransportAdapter implements RemotePeerTransportAdapter {
  async ping(
    endpoint: string,
    nodeId: string,
    timeoutMs = 3_000,
  ): Promise<{ readonly ok: boolean; readonly latencyMs: number; readonly detail: string }> {
    const httpUrl = endpoint.replace(/^wss:\/\//i, 'https://').replace(/^ws:\/\//i, 'http://').replace(/\/+$/, '');
    const t0 = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${httpUrl}/health`, {
        method: 'GET',
        headers: { 'x-zavorth-node-id': nodeId },
        signal: controller.signal,
      });
      const latencyMs = Date.now() - t0;
      if (res.ok) {
        return { ok: true, latencyMs, detail: `HTTP ${res.status} (${latencyMs}ms)` };
      }
      return { ok: false, latencyMs, detail: `HTTP ${res.status}` };
    } catch (error: unknown) {
      return {
        ok: false,
        latencyMs: Date.now() - t0,
        detail: error instanceof Error ? error.message : 'Network error',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async dispatch(
    endpoint: string,
    envelope: FederatedPeerEnvelope,
    signature: string,
  ): Promise<{ readonly ok: boolean; readonly detail: string }> {
    const httpUrl = endpoint.replace(/^wss:\/\//i, 'https://').replace(/^ws:\/\//i, 'http://').replace(/\/+$/, '');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5_000);
    try {
      const res = await fetch(`${httpUrl}/api/node-mesh/federated-message`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-zavorth-signature': signature,
          'x-zavorth-node-id': envelope.nodeId,
        },
        body: JSON.stringify(envelope),
        signal: controller.signal,
      });
      return { ok: res.ok, detail: `HTTP ${res.status}` };
    } catch (error: unknown) {
      return {
        ok: false,
        detail: error instanceof Error ? error.message : 'Dispatch failed',
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

export class RemotePeerFederationBridge {
  readonly #transport: RemotePeerTransportAdapter;

  constructor(transport?: RemotePeerTransportAdapter) {
    this.#transport = transport ?? new HttpRemotePeerTransportAdapter();
  }

  async pingPeer(member: SpaceMember): Promise<FederatedPeerPingResult> {
    const nodeId = member.nodeId ?? member.memberId;
    if (!member.peerEndpoint) {
      return {
        nodeId,
        reachable: false,
        latencyMs: null,
        status: 'paired_local_only',
        detail: 'Pareado via NodePairingService (sem endpoint remoto configurado).',
      };
    }
    const probe = await this.#transport.ping(member.peerEndpoint, nodeId);
    return {
      nodeId,
      reachable: probe.ok,
      latencyMs: probe.latencyMs,
      status: probe.ok ? 'online' : 'unreachable',
      detail: probe.detail,
    };
  }

  async dispatchMention(
    member: SpaceMember,
    envelope: FederatedPeerEnvelope,
    sharedSecret: string,
  ): Promise<{ readonly ok: boolean; readonly detail: string }> {
    if (!member.peerEndpoint) {
      return { ok: false, detail: 'Peer has no remote endpoint configured.' };
    }
    const signature = signFederatedEnvelope(envelope, sharedSecret);
    return this.#transport.dispatch(member.peerEndpoint, envelope, signature);
  }
}

export const FEDERATED_REPLAY_WINDOW_MS = 5 * 60 * 1000;

export function parseFederatedEnvelope(raw: unknown): FederatedPeerEnvelope | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const spaceId = typeof rec.spaceId === 'string' ? rec.spaceId.trim() : '';
  const conversationId = typeof rec.conversationId === 'string' ? rec.conversationId.trim() : '';
  const nodeId = typeof rec.nodeId === 'string' ? rec.nodeId.trim() : '';
  const senderUserId = typeof rec.senderUserId === 'string' ? rec.senderUserId.trim() : '';
  const body = typeof rec.body === 'string' ? rec.body.trim() : '';
  const timestamp = typeof rec.timestamp === 'number' && Number.isFinite(rec.timestamp) ? rec.timestamp : NaN;
  if (!spaceId || !conversationId || !nodeId || !senderUserId || !body || !Number.isFinite(timestamp)) {
    return null;
  }
  return { spaceId, conversationId, nodeId, senderUserId, body, timestamp };
}

export type InboundFederatedVerificationResult =
  | { readonly ok: true; readonly envelope: FederatedPeerEnvelope }
  | { readonly ok: false; readonly statusCode: 400 | 401 | 403; readonly error: string };

export function verifyInboundFederatedRequest(input: {
  readonly rawBody: unknown;
  readonly signature: string | null | undefined;
  readonly resolveSharedSecret: (nodeId: string) => string | null;
  readonly now?: number;
  readonly maxSkewMs?: number;
}): InboundFederatedVerificationResult {
  const envelope = parseFederatedEnvelope(input.rawBody);
  if (!envelope) {
    return { ok: false, statusCode: 400, error: 'Invalid federated message envelope.' };
  }
  const signature = typeof input.signature === 'string' ? input.signature.trim() : '';
  if (!signature || !/^[0-9a-f]{64}$/i.test(signature)) {
    return { ok: false, statusCode: 401, error: 'Missing or malformed HMAC-SHA256 signature.' };
  }
  const now = input.now ?? Date.now();
  const maxSkew = input.maxSkewMs ?? FEDERATED_REPLAY_WINDOW_MS;
  if (Math.abs(now - envelope.timestamp) > maxSkew) {
    return { ok: false, statusCode: 401, error: 'Federated message timestamp outside replay window.' };
  }
  const sharedSecret = input.resolveSharedSecret(envelope.nodeId);
  if (!sharedSecret) {
    return { ok: false, statusCode: 403, error: 'Unknown or revoked federated peer nodeId.' };
  }
  if (!verifyFederatedEnvelopeSignature(envelope, sharedSecret, signature)) {
    return { ok: false, statusCode: 401, error: 'Invalid federated message HMAC-SHA256 signature.' };
  }
  return { ok: true, envelope };
}

export const defaultRemotePeerBridge = new RemotePeerFederationBridge();
