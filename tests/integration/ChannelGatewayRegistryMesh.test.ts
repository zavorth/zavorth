import { ChannelGatewayFactory } from '../../src/domain/channels/infrastructure/gateway/ChannelGatewayFactory';
import { ChannelMeshConsistencyService } from '../../src/domain/channels/application/mesh/ChannelMeshConsistencyService.js';
import {
  ChannelGatewayRegistry,
  type SurfacePlatformDescriptor,
} from '../../src/domain/channels/infrastructure/gateway/ChannelGatewayRegistry';
import { ChannelDeliveryLedgerService } from '../../src/domain/channels/application/ledger/ChannelDeliveryLedgerService.js';
import { loadChannelGatewayModules } from '../../src/domain/channels/infrastructure/gateway/loadChannelGatewayModules.js';

describe('ChannelGatewayRegistryMesh Integration', () => {
  beforeAll(async () => {
    await loadChannelGatewayModules({ force: true });
  });

  it('correctly integrates ChannelGatewayRegistry with ChannelMeshConsistencyService to build consistency snapshot', () => {
    // 1. Create a registry containing all unconfigured gateways
    const gatewayRegistry = ChannelGatewayFactory.createAll();
    expect(gatewayRegistry.size).toBeGreaterThanOrEqual(22);

    // 2. Instantiate ChannelMeshConsistencyService using the registry
    const consistencyService = new ChannelMeshConsistencyService({
      gatewayRegistry,
      now: () => new Date('2026-06-20T12:00:00.000Z'),
    });

    // 3. Build snapshot
    const snapshot = consistencyService.buildSnapshot();

    // 4. Validate snapshot integrity
    expect(snapshot.primitiveId).toBe('channel.message');
    expect(snapshot.summary.sourceChannels).toBeGreaterThanOrEqual(20);
    expect(snapshot.summary.secretValuesSerialized).toBe(false);

    // 5. Validate specific gateway-backed channel structures inside the snapshot
    expect(snapshot.entries.length).toBeGreaterThanOrEqual(20);

    // 6. Ensure all generated entries have mapped features
    for (const entry of snapshot.entries) {
      expect(entry.route.features).toBeDefined();
      expect(typeof entry.route.features.inbound).toBe('boolean');
      expect(typeof entry.route.features.outbound).toBe('boolean');
    }
  });

  describe('Hot-Reload & Cached Readiness Probing', () => {
    it('supports dynamic unregistration and hot-reload of platform descriptors with ledger tracking', () => {
      const ledgerService = new ChannelDeliveryLedgerService({ autoPersist: false });
      const registry = new ChannelGatewayRegistry({ ledgerService });

      const customDescriptor: SurfacePlatformDescriptor = {
        id: 'matrix-custom',
        label: 'Matrix Custom Community',
        isPublicSurface: true,
        maxMessageLength: 8000,
        supportsMedia: true,
        supportsInteractiveApprovals: false,
        probeReadiness: async () => ({
          ready: true,
          status: 'pass',
          mode: 'live',
        }),
      };

      // 1. Register descriptor
      registry.registerPlatformDescriptor(customDescriptor);
      expect(registry.hasPlatformDescriptor('matrix-custom')).toBe(true);

      // 2. Hot-reload updated descriptor
      const reloadedDescriptor: SurfacePlatformDescriptor = {
        ...customDescriptor,
        maxMessageLength: 12000,
      };
      registry.reloadPlatformDescriptor(reloadedDescriptor);
      expect(registry.resolvePlatformDescriptor('matrix-custom')?.maxMessageLength).toBe(12000);

      // 3. Unregister descriptor
      const unregistered = registry.unregisterPlatformDescriptor('matrix-custom');
      expect(unregistered).toBe(true);
      expect(registry.hasPlatformDescriptor('matrix-custom')).toBe(false);

      // 4. Verify unregister nonexistent returns false
      expect(registry.unregisterPlatformDescriptor('matrix-custom')).toBe(false);

      // 5. Verify ledger entries recorded
      const recent = ledgerService.getRecentDeliveries(10);
      expect(recent.some((e) => e.channel === 'matrix-custom' && e.status === 'sent')).toBe(true);
      expect(recent.some((e) => e.channel === 'matrix-custom' && e.status === 'failed')).toBe(true);
    });

    it('caches probeReadiness results within TTL and prevents redundant probe calls', async () => {
      let probeCallCount = 0;
      const customDescriptor: SurfacePlatformDescriptor = {
        id: 'matrix-probed',
        label: 'Matrix Probed Channel',
        isPublicSurface: false,
        maxMessageLength: 4000,
        supportsMedia: false,
        supportsInteractiveApprovals: false,
        probeReadiness: async () => {
          probeCallCount++;
          return { ready: true, status: 'pass', mode: 'live' };
        },
      };

      const registry = new ChannelGatewayRegistry({
        ledgerService: new ChannelDeliveryLedgerService({ autoPersist: false }),
      });
      registry.registerPlatformDescriptor(customDescriptor);

      // First call invokes probe
      const first = await registry.probeReadinessCached('matrix-probed', 5000);
      expect(first.ready).toBe(true);
      expect(probeCallCount).toBe(1);

      // Second immediate call returns cached result without invoking probe
      const second = await registry.probeReadinessCached('matrix-probed', 5000);
      expect(second.ready).toBe(true);
      expect(probeCallCount).toBe(1);
    });

    it('records ledger failure entry when probe transitions to degraded mode', async () => {
      const ledgerService = new ChannelDeliveryLedgerService({ autoPersist: false });
      const registry = new ChannelGatewayRegistry({ ledgerService });

      const degradedDescriptor: SurfacePlatformDescriptor = {
        id: 'slack-enterprise-degraded',
        label: 'Slack Enterprise Degraded',
        isPublicSurface: true,
        maxMessageLength: 4000,
        supportsMedia: true,
        supportsInteractiveApprovals: true,
        probeReadiness: async () => ({
          ready: false,
          status: 'warn',
          mode: 'degraded',
          reason: 'Token expired or rate-limited',
        }),
      };

      registry.registerPlatformDescriptor(degradedDescriptor);

      const result = await registry.probeReadinessCached('slack-enterprise-degraded');
      expect(result.mode).toBe('degraded');

      const recent = ledgerService.getRecentDeliveries(10);
      expect(recent.some((e) => e.channel === 'slack-enterprise-degraded' && e.status === 'failed')).toBe(true);
    });
  });
});
