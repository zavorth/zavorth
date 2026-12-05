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

export const defaultRemotePeerBridge = new RemotePeerFederationBridge();
