import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  NodePairingManager,
  createCompanionSurfaceDescriptor,
} from '../../../src/domain/nodes/pairing/NodePairingManager.js';
import { ChannelGatewayRegistry } from '../../../src/domain/channels/infrastructure/gateway/ChannelGatewayRegistry';
import { NodePairingService } from '../../../src/application/services/NodePairingService.js';

describe('16.3.1 Companion Device Pairing QR & Handshake Protocol', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const target = tempDirs.pop();
      if (target && fs.existsSync(target)) {
        fs.rmSync(target, { recursive: true, force: true });
      }
    }
  });

  describe('URI Generation and Parsing', () => {
    it('generates canonical zavorth://pair URIs with normalized parameters', () => {
      const uri = NodePairingManager.generatePairingUri({
        nodeId: 'IPhone-16 Pro',
        pairingCode: 'PAIR-XYZ-123',
        baseUrl: 'http://192.168.1.100:33333/',
        token: 'ephemeral_token_abc',
        label: 'My iPhone',
      });

      expect(uri).toContain('zavorth://pair?');
      expect(uri).toContain('nodeId=iphone-16-pro');
      expect(uri).toContain('code=PAIR-XYZ-123');
      expect(uri).toContain('baseUrl=http%3A%2F%2F192.168.1.100%3A33333');
      expect(uri).toContain('token=ephemeral_token_abc');
      expect(uri).toContain('label=My+iPhone');
    });

    it('parses valid zavorth://pair and web URLs into typed payload', () => {
      const rawUri = 'zavorth://pair?nodeId=macbook-air&code=CODE777&baseUrl=http%3A%2F%2F127.0.0.1%3A44444&token=tok_live';
      const parsed = NodePairingManager.parsePairingUri(rawUri);

      expect(parsed).toEqual({
        nodeId: 'macbook-air',
        pairingCode: 'CODE777',
        baseUrl: 'http://127.0.0.1:44444',
        token: 'tok_live',
        label: null,
      });
    });

    it('rejects malformed pairing URIs missing nodeId or code', () => {
      expect(() => NodePairingManager.parsePairingUri('zavorth://pair?baseUrl=http://localhost')).toThrow(
        'missing required "nodeId" or "code"',
      );
    });
  });

  describe('Direct Pairing from QR URI', () => {
    it('claims pairing directly using a QR URI and adopts custom baseUrl dynamically', async () => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-qr-pairing-'));
      tempDirs.push(root);

      let requestedUrl = '';
      let sentBody: Record<string, unknown> = {};

      const fetchImpl = jest.fn(async (url: string, init: { body: string }) => {
        requestedUrl = url;
        sentBody = JSON.parse(init.body);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            claim: {
              claimedAt: '2026-09-16T10:00:00.000Z',
              sharedSecret: 'sec_companion_qr_999',
              heartbeatIntervalMs: 12000,
            },
          }),
        };
      });

      const manager = new NodePairingManager({
        configDir: root,
        fetchImpl,
        now: () => new Date('2026-09-16T10:00:00.000Z'),
      });

      const qrUri = 'zavorth://pair?nodeId=tablet-pro&code=QRPAIR999&baseUrl=http%3A%2F%2F192.168.1.50%3A33333';
      const credentials = await manager.initiatePairing(qrUri);

      expect(requestedUrl).toBe('http://192.168.1.50:33333/api/node-mesh/pairing/claim');
      expect(sentBody.nodeId).toBe('tablet-pro');
      expect(sentBody.pairingCode).toBe('QRPAIR999');
      expect(credentials.nodeId).toBe('tablet-pro');
      expect(credentials.sharedSecret).toBe('sec_companion_qr_999');
      expect(credentials.baseUrl).toBe('http://192.168.1.50:33333');
    });
  });

  describe('Companion SurfacePlatformDescriptor & Handshake', () => {
    it('generates pairingUri automatically in NodePairingService createPairingDraft', () => {
      const service = new NodePairingService();
      const draft = service.createPairingDraft({
        nodeId: 'companion-draft-node',
        label: 'Field Companion',
      });

      expect(draft.pairingUri).toBeDefined();
      expect(draft.pairingUri).toContain('zavorth://pair?');
      expect(draft.pairingUri).toContain('nodeId=companion-draft-node');
      expect(draft.pairingUri).toContain(`code=${draft.pairingCode}`);
    });

    it('creates SurfacePlatformDescriptor capable of probeReadiness and registry integration', async () => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-surface-descriptor-'));
      tempDirs.push(root);

      const fetchImpl = jest.fn(async (url: string) => {
        if (url.endsWith('/api/node-mesh/heartbeat')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ ok: true, status: 'alive' }),
          };
        }
        return {
          ok: false,
          status: 404,
          json: async () => ({}),
        };
      });

      const manager = new NodePairingManager({
        configDir: root,
        baseUrl: 'http://127.0.0.1:33333',
        nodeId: 'ipad-satellite',
        fetchImpl,
      });

      // Initially no credentials -> probe fails gracefully
      const descriptor = createCompanionSurfaceDescriptor({
        nodeId: 'ipad-satellite',
        label: 'iPad Satellite',
        manager,
      });

      expect(descriptor.id).toBe('companion-ipad-satellite');
      expect(descriptor.supportsInteractiveApprovals).toBe(true);

      const unconfiguredProbe = await descriptor.probeReadiness();
      expect(unconfiguredProbe.ready).toBe(false);
      expect(unconfiguredProbe.status).toBe('fail');
      expect(unconfiguredProbe.evidence?.[0]).toContain('node_credentials.json');

      // After storing credentials -> probe succeeds
      await manager.storeCredentials({
        nodeId: 'ipad-satellite',
        sharedSecret: 'sec_ipad_123',
        pairedAt: new Date().toISOString(),
        baseUrl: 'http://127.0.0.1:33333',
      });

      const configuredProbe = await descriptor.probeReadiness();
      expect(configuredProbe.ready).toBe(true);

      // Successfully registers into ChannelGatewayRegistry
      const registry = new ChannelGatewayRegistry();
      registry.registerPlatformDescriptor(descriptor);
      const resolved = registry.resolvePlatformDescriptor('companion-ipad-satellite');
      expect(resolved).not.toBeNull();
      expect(resolved?.label).toBe('Companion (iPad Satellite)');
    });
  });
});
