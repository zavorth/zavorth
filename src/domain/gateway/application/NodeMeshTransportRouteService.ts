import type { NodeHeartbeatService } from '../../../application/services/NodeHeartbeatService.js';
import type { NodeMeshStatus } from '../../../contracts/core/NodeMeshContract.js';
import {
  verifyInboundFederatedRequest,
  type FederatedPeerEnvelope,
} from './RemotePeerFederationBridge.js';

type NodeMeshLike = {
  buildSnapshot: (input: { selectedNodeId: string }) => unknown;
};

type NodeHeartbeatLike = Pick<NodeHeartbeatService, 'claimPairing' | 'receiveHeartbeat'>;

export type NodeMeshTransportRouteDeps = {
  nodeHeartbeat: NodeHeartbeatLike;
  nodeMesh?: NodeMeshLike | null;
  resolvePeerSharedSecret?: (nodeId: string) => string | null;
  onFederatedMessage?: (envelope: FederatedPeerEnvelope) => Promise<{ readonly messageId: string }> | { readonly messageId: string };
};

export type NodeMeshTransportRouteResponse = {
  statusCode: number;
  body: Record<string, unknown>;
};

export class NodeMeshTransportRouteService {
  public handleClaim(
    body: Record<string, unknown>,
    deps: NodeMeshTransportRouteDeps,
  ): NodeMeshTransportRouteResponse {
    const claim = deps.nodeHeartbeat.claimPairing({
      nodeId: String(body.nodeId || '').trim(),
      pairingCode: String(body.pairingCode || '').trim() || null,
      capabilityIds: Array.isArray(body.capabilityIds) ? body.capabilityIds : null,
      hostHints: body.hostHints && typeof body.hostHints === 'object' ? body.hostHints as Record<string, unknown> : null,
      operatorSummary: String(body.operatorSummary || '').trim() || null,
    });
    if (!claim) {
      return {
        statusCode: 400,
        body: { ok: false, error: 'Could not complete the node claim.' },
      };
    }

    return {
      statusCode: 200,
      body: {
        ok: true,
        claim,
        nodeMesh: deps.nodeMesh?.buildSnapshot({ selectedNodeId: claim.node.id }) || null,
      },
    };
  }

  public handleHeartbeat(
    body: Record<string, unknown>,
    deps: NodeMeshTransportRouteDeps,
  ): NodeMeshTransportRouteResponse {
    const rawStatus = String(body.status || '').trim();
    const validStatuses: NodeMeshStatus[] = ['online', 'idle', 'offline', 'blocked', 'pairing'];
    const heartbeat = deps.nodeHeartbeat.receiveHeartbeat({
      nodeId: String(body.nodeId || '').trim(),
      sharedSecret: String(body.sharedSecret || '').trim() || null,
      status: validStatuses.includes(rawStatus as NodeMeshStatus) ? rawStatus as NodeMeshStatus : null,
      capabilityIds: Array.isArray(body.capabilityIds) ? body.capabilityIds : null,
      hostHints: body.hostHints && typeof body.hostHints === 'object' ? body.hostHints as Record<string, unknown> : null,
      results: Array.isArray(body.results)
        ? body.results
        : (Array.isArray(body.completedInvocations) ? body.completedInvocations : null),
    });
    if (!heartbeat) {
      return {
        statusCode: 401,
        body: { ok: false, error: 'Heartbeat rejected para o node informado.' },
      };
    }

    return {
      statusCode: 200,
      body: {
        ok: true,
        heartbeat,
        nodeMesh: deps.nodeMesh?.buildSnapshot({ selectedNodeId: heartbeat.node.id }) || null,
      },
    };
  }

  public async handleFederatedMessage(
    body: Record<string, unknown>,
    signature: string | null | undefined,
    deps: NodeMeshTransportRouteDeps,
  ): Promise<NodeMeshTransportRouteResponse> {
    if (!deps.resolvePeerSharedSecret || !deps.onFederatedMessage) {
      return {
        statusCode: 501,
        body: { ok: false, error: 'Federated message ingestion is not configured on this host.' },
      };
    }
    const verified = verifyInboundFederatedRequest({
      rawBody: body,
      signature,
      resolveSharedSecret: deps.resolvePeerSharedSecret,
    });
    if (!verified.ok) {
      return {
        statusCode: 'statusCode' in verified ? verified.statusCode : 401,
        body: { ok: false, error: 'error' in verified ? verified.error : 'Verification failed.' },
      };
    }
    const persisted = await deps.onFederatedMessage(verified.envelope);
    return {
      statusCode: 200,
      body: {
        ok: true,
        messageId: persisted.messageId,
        spaceId: verified.envelope.spaceId,
        conversationId: verified.envelope.conversationId,
        nodeId: verified.envelope.nodeId,
      },
    };
  }
}
