import {
  GatewayConversationService,
  type ConversationAuthContext,
} from '../../../../src/domain/gateway/application/GatewayConversationService.js';
import {
  HostEndpointTransportRegistry,
  validateCustomHostEndpoint,
  type HostEndpointProvider,
} from '../../../../src/domain/gateway/application/HostEndpointTransportRegistry.js';
import {
  RemotePeerFederationBridge,
  signFederatedEnvelope,
  verifyFederatedEnvelopeSignature,
  type RemotePeerTransportAdapter,
} from '../../../../src/domain/gateway/application/RemotePeerFederationBridge.js';
import { SqliteGatewayConversationStore } from '../../../../src/domain/gateway/infrastructure/SqliteGatewayConversationStore.js';
import type { OrgId, UserId } from '../../../../packages/gateway-client-core/src/protocol.js';

describe('Multi-Space Isolation, Agnostic Transport Registry & Federated BYOZ Bridge', () => {
  const ownerCtx: ConversationAuthContext = {
    orgId: 'org-primary' as OrgId,
    userId: 'user-owner' as UserId,
    orgRole: 'owner',
    roles: ['owner', 'admin', 'member'],
  };

  it('discovers pluggable transport adapters without vendor lock-in and validates custom URLs', () => {
    const registry = new HostEndpointTransportRegistry();
    const customProvider: HostEndpointProvider = {
      kind: 'tunnel',
      discover: (ctx) => [
        {
          id: 'tunnel:frp',
          adapter: 'tunnel',
          label: 'FRP Tunnel',
          endpoint: `wss://frp.example.org:${ctx.port}`,
          available: true,
          scope: 'public_internet',
          description: 'Injected custom tunnel adapter.',
        },
      ],
    };
    registry.registerProvider(customProvider);

    const endpoints = registry.listEndpoints({
      port: 18789,
      customEndpoint: 'wss://alunos.zavorth.example',
      interfaces: {
        'Wi-Fi': [
          {
            address: '192.168.1.42',
            netmask: '255.255.255.0',
            family: 'IPv4',
            mac: '00:00:00:00:00:00',
            internal: false,
            cidr: '192.168.1.42/24',
          },
        ],
        tailscale0: [
          {
            address: '100.88.12.34',
            netmask: '255.255.255.255',
            family: 'IPv4',
            mac: '00:00:00:00:00:00',
            internal: false,
            cidr: '100.88.12.34/32',
          },
        ],
        wg0: [
          {
            address: '10.200.0.1',
            netmask: '255.255.255.0',
            family: 'IPv4',
            mac: '00:00:00:00:00:00',
            internal: false,
            cidr: '10.200.0.1/24',
          },
        ],
      },
    });

    expect(endpoints.some((e) => e.adapter === 'local' && e.endpoint === 'ws://127.0.0.1:18789')).toBe(true);
    expect(endpoints.some((e) => e.adapter === 'lan' && e.endpoint === 'ws://192.168.1.42:18789')).toBe(true);
    expect(endpoints.some((e) => e.adapter === 'tailscale' && e.endpoint === 'ws://100.88.12.34:18789')).toBe(true);
    expect(endpoints.some((e) => e.adapter === 'wireguard' && e.endpoint === 'ws://10.200.0.1:18789')).toBe(true);
    expect(endpoints.some((e) => e.adapter === 'custom_url' && e.endpoint === 'wss://alunos.zavorth.example')).toBe(true);
    expect(endpoints.some((e) => e.adapter === 'tunnel' && e.id === 'tunnel:frp')).toBe(true);

    expect(validateCustomHostEndpoint('wss://my-host.dev/')).toBe('wss://my-host.dev');
    expect(() => validateCustomHostEndpoint('ftp://bad.host')).toThrow(/Unsupported hostEndpoint protocol/);
  });

  it('signs and verifies federated envelopes with HMAC-SHA256 and supports pluggable peer transport', async () => {
    const envelope = {
      spaceId: 'space-1',
      conversationId: 'ch-1',
      nodeId: 'node-abc',
      senderUserId: 'user-owner',
      body: '@ZavorthAluno revise o PR',
      timestamp: 1700000000000,
    };
    const secret = 'super-secret-shared-key';
    const sig = signFederatedEnvelope(envelope, secret);
    expect(verifyFederatedEnvelopeSignature(envelope, secret, sig)).toBe(true);
    expect(verifyFederatedEnvelopeSignature({ ...envelope, body: 'tampered' }, secret, sig)).toBe(false);

    const mockAdapter: RemotePeerTransportAdapter = {
      ping: async () => ({ ok: true, latencyMs: 12, detail: 'HTTP 200 (12ms)' }),
      dispatch: async () => ({ ok: true, detail: 'HTTP 200' }),
    };
    const bridge = new RemotePeerFederationBridge(mockAdapter);
    const localOnly = await bridge.pingPeer({
      spaceId: 'space-1' as OrgId,
      memberType: 'zavorth_peer',
      memberId: 'node-abc',
      role: 'member',
      nodeId: 'node-abc',
      peerEndpoint: null,
      joinedAt: Date.now(),
    });
    expect(localOnly.status).toBe('paired_local_only');
    expect(localOnly.reachable).toBe(false);

    const remoteOnline = await bridge.pingPeer({
      spaceId: 'space-1' as OrgId,
      memberType: 'zavorth_peer',
      memberId: 'node-abc',
      role: 'member',
      nodeId: 'node-abc',
      peerEndpoint: 'wss://peer.example.com',
      joinedAt: Date.now(),
    });
    expect(remoteOnline.status).toBe('online');
    expect(remoteOnline.reachable).toBe(true);
    expect(remoteOnline.latencyMs).toBe(12);
  });

  it('isolates spaces, pairs BYOZ peers via NodePairingService, updates roles, removes peers, and cascades space.delete', async () => {
    const store = new SqliteGatewayConversationStore(':memory:');
    const service = new GatewayConversationService({ store });
    try {
      service.listSpaces(ownerCtx);
      const alunos = service.createSpace(ownerCtx, { name: 'Meus Alunos' });
      const updated = service.updateSpace(ownerCtx, alunos.id, {
        transportAdapter: 'custom_url',
        hostEndpoint: 'wss://alunos.zavorth.example',
      });
      expect(updated.hostEndpoint).toBe('wss://alunos.zavorth.example');

      const invite = service.createSpaceInvite(
        { ...ownerCtx, orgId: alunos.id },
        { spaceId: alunos.id, kind: 'zavorth_peer', role: 'member' },
      );
      expect(invite.hostEndpoint).toBe('wss://alunos.zavorth.example');
      expect(invite.nodeId).toBeTruthy();

      const accepted = service.acceptSpaceInvite(ownerCtx, invite.code, 'Zavorth do Aluno');
      expect(accepted.member.memberType).toBe('zavorth_peer');
      expect(accepted.pairingClaim?.sharedSecret).toBeTruthy();

      const promoted = service.updateSpaceMemberRole(
        ownerCtx,
        alunos.id,
        'zavorth_peer',
        accepted.member.memberId,
        'admin',
      );
      expect(promoted.role).toBe('admin');

      const ping = await service.pingSpacePeer(ownerCtx, alunos.id, accepted.member.memberId);
      expect(ping.status).toBe('unreachable');
      expect(ping.reachable).toBe(false);

      const removed = service.removeSpaceMember(
        ownerCtx,
        alunos.id,
        'zavorth_peer',
        accepted.member.memberId,
      );
      expect(removed).toBe(true);
      expect(service.listSpaceMembers(ownerCtx, alunos.id).some((m) => m.memberId === accepted.member.memberId)).toBe(false);

      expect(() => service.deleteSpace(ownerCtx, ownerCtx.orgId)).toThrow(/Cannot delete the primary default Space/);
      expect(service.deleteSpace(ownerCtx, alunos.id)).toBe(true);
      expect(service.listSpaces(ownerCtx).some((s) => s.id === alunos.id)).toBe(false);
    } finally {
      store.close();
    }
  });
});
