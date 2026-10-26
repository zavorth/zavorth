import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { defineChannel } from '../../../../../src/domain/channels/application/plugins/defineChannel.js';
import { ChannelDeliveryLedgerService } from '../../../../../src/domain/channels/application/ledger/ChannelDeliveryLedgerService.js';
import { ChannelCapabilityEvidenceStore } from '../../../../../src/domain/channels/application/capabilities/ChannelCapabilityEvidenceStore.js';
import { ChannelGatewayRegistry } from '../../../../../src/domain/channels/infrastructure/gateway/ChannelGatewayRegistry';
import { loadDiskChannelPlugins } from '../../../../../src/domain/providers/infrastructure/plugins/PluginLoader.js';

describe('Door 2 Channel Plugins & defineChannel', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-channel-plugin-test-'));
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe('defineChannel DX factory', () => {
    it('creates a strongly-typed channel descriptor with inherited affordances and SHA-256 verified delivery', async () => {
      const ledgerService = new ChannelDeliveryLedgerService({ autoPersist: false });
      const evidenceStore = new ChannelCapabilityEvidenceStore({ persist: false });

      let deliveredTarget = '';
      let deliveredContent = '';

      const myServiceChannel = defineChannel({
        id: 'matrix-secure',
        label: 'Matrix Secure Enterprise',
        preset: 'chat-interactive',
        ledgerService,
        evidenceStore,
        send: async (target, content) => {
          deliveredTarget = target;
          deliveredContent = typeof content === 'string' ? content : JSON.stringify(content);
          return { ok: true, id: 'evt-12345' };
        },
        probe: async () => ({ ready: true, status: 'pass', mode: 'live' }),
      });

      // 1. Verify descriptor properties
      expect(myServiceChannel.id).toBe('matrix-secure');
      expect(myServiceChannel.label).toBe('Matrix Secure Enterprise');
      expect(myServiceChannel.profile).toBeDefined();
      expect(myServiceChannel.profile.preset).toBe('chat-interactive');

      // 2. Probe readiness
      const probeResult = await myServiceChannel.probeReadiness();
      expect(probeResult.ready).toBe(true);
      expect(probeResult.mode).toBe('live');

      // 3. Send message and verify SHA-256 in ledger
      const testMessage = 'Hello secure mesh room!';
      const result = await myServiceChannel.send('!room:matrix.org', testMessage);
      expect(result).toEqual({ ok: true, id: 'evt-12345' });
      expect(deliveredTarget).toBe('!room:matrix.org');
      expect(deliveredContent).toBe(testMessage);

      // Verify delivery recorded in ledger with SHA-256
      const deliveries = ledgerService.getChannelDeliveries('matrix-secure');
      expect(deliveries.length).toBe(1);
      const entry = deliveries[0];
      expect(entry.status).toBe('sent');
      expect(entry.confirmedDelivery).toBe(true);
      expect(entry.payload).toBeDefined();
      expect(typeof entry.payload?.sha256).toBe('string');
      expect(entry.payload?.sha256).toHaveLength(64); // SHA-256 hex string length
    });

    it('records failure and tracks degradation in evidence store when send throws', async () => {
      const ledgerService = new ChannelDeliveryLedgerService({ autoPersist: false });
      const evidenceStore = new ChannelCapabilityEvidenceStore({ persist: false });

      const failingChannel = defineChannel({
        id: 'failing-mesh-pipe',
        ledgerService,
        evidenceStore,
        send: async () => {
          throw new Error('Connection timeout to mesh gateway');
        },
      });

      await expect(failingChannel.send('target-user', 'payload')).rejects.toThrow('Connection timeout to mesh gateway');

      // Verify ledger recorded failure
      const deliveries = ledgerService.getChannelDeliveries('failing-mesh-pipe');
      expect(deliveries.length).toBe(1);
      expect(deliveries[0].status).toBe('failed');
      expect(deliveries[0].confirmedDelivery).toBe(false);
      expect(deliveries[0].payload?.sha256).toBeDefined();

      // Verify degradation recorded in evidence store
      const hints = evidenceStore.getNextTurnHints('failing-mesh-pipe');
      expect(hints.length).toBeGreaterThan(0);
      expect(hints[0]).toContain('unavailable');

      const affordance = evidenceStore.resolveAffordance('failing-mesh-pipe', 'text');
      expect(affordance.available).toBe(false);
      expect(affordance.source).toBe('observed');
    });

    it('tracks degradation in evidence store when probeReadiness reports degraded mode', async () => {
      const ledgerService = new ChannelDeliveryLedgerService({ autoPersist: false });
      const evidenceStore = new ChannelCapabilityEvidenceStore({ persist: false });

      const degradedChannel = defineChannel({
        id: 'degraded-mesh-pipe',
        ledgerService,
        evidenceStore,
        send: async () => ({ ok: true }),
        probe: async () => ({
          ready: false,
          status: 'warn',
          mode: 'degraded',
          reason: 'Rate limit threshold exceeded',
        }),
      });

      const probeResult = await degradedChannel.probeReadiness();
      expect(probeResult.mode).toBe('degraded');

      const hints = evidenceStore.getNextTurnHints('degraded-mesh-pipe');
      expect(hints.length).toBeGreaterThan(0);
      expect(hints[0]).toContain('Rate limit threshold exceeded');
    });
  });

  describe('loadDiskChannelPlugins', () => {
    it('scans custom disk directory, loads manifest, and registers descriptor in ChannelGatewayRegistry', async () => {
      const registry = new ChannelGatewayRegistry();
      const ledgerService = new ChannelDeliveryLedgerService({ autoPersist: false });

      // Create dummy plugin on disk
      const pluginDir = path.join(tempDir, 'acme-sms');
      fs.mkdirSync(pluginDir, { recursive: true });

      const manifest = {
        name: 'acme-sms',
        type: 'channel',
        label: 'Acme SMS Carrier',
        maxMessageLength: 160,
        supportsMedia: false,
        supportsInteractiveApprovals: false,
        isPublicSurface: true,
        main: 'carrier.cjs',
      };
      fs.writeFileSync(path.join(pluginDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

      // Create carrier module
      const moduleContent = `
        module.exports = {
          label: 'Acme SMS Carrier',
          maxMessageLength: 160,
          supportsMedia: false,
          supportsInteractiveApprovals: false,
          isPublicSurface: true,
          probeReadiness: async () => ({ ready: true, status: 'pass', mode: 'live' }),
          send: async (target, content) => ({ sent: true, recipient: target })
        };
      `;
      fs.writeFileSync(path.join(pluginDir, 'carrier.cjs'), moduleContent, 'utf8');

      // Load plugins from temp directory
      const result = await loadDiskChannelPlugins({
        customDir: tempDir,
        registry,
        ledgerService,
      });

      expect(result.loaded).toContain('acme-sms');
      expect(result.failed).toHaveLength(0);

      // Verify registered in registry
      expect(registry.hasPlatformDescriptor('acme-sms')).toBe(true);
      const descriptor = registry.resolvePlatformDescriptor('acme-sms');
      expect(descriptor?.label).toBe('Acme SMS Carrier');
      expect(descriptor?.maxMessageLength).toBe(160);

      // Verify probe works
      const probe = await descriptor?.probeReadiness();
      expect(probe?.ready).toBe(true);
      expect(probe?.mode).toBe('live');

      // Verify ledger entry
      const deliveries = ledgerService.getChannelDeliveries('acme-sms');
      expect(deliveries.length).toBeGreaterThan(0);
      expect(deliveries[0].status).toBe('sent');
    });

    it('skips non-channel plugins and handles invalid manifests gracefully without throwing', async () => {
      const registry = new ChannelGatewayRegistry();
      const ledgerService = new ChannelDeliveryLedgerService({ autoPersist: false });

      // 1. Directory with non-channel manifest
      const nonChannelDir = path.join(tempDir, 'tool-plugin');
      fs.mkdirSync(nonChannelDir, { recursive: true });
      fs.writeFileSync(
        path.join(nonChannelDir, 'manifest.json'),
        JSON.stringify({ name: 'tool-plugin', type: 'tool' }),
        'utf8',
      );

      // 2. Directory with corrupt manifest
      const corruptDir = path.join(tempDir, 'corrupted-plugin');
      fs.mkdirSync(corruptDir, { recursive: true });
      fs.writeFileSync(path.join(corruptDir, 'manifest.json'), '{ invalid json', 'utf8');

      const result = await loadDiskChannelPlugins({
        customDir: tempDir,
        registry,
        ledgerService,
      });

      expect(result.loaded).toHaveLength(0);
      expect(result.failed.length).toBe(1);
      expect(result.failed[0].dir).toBe(corruptDir);
    });
  });
});
