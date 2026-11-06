import { ChannelPluginRegistry } from '../../../../../src/domain/channels/infrastructure/gateway/ChannelPluginRegistry.js';
import { defineChannelPlugin } from '../../../../../src/domain/channels/application/plugins/defineChannelPlugin.js';
import { type DefineChannelPluginOptions } from '../../../../../src/domain/channels/application/plugins/ChannelPluginContract.js';
import { ChannelCapabilityEvidenceStore } from '../../../../../src/domain/channels/application/capabilities/ChannelCapabilityEvidenceStore.js';
import { ChannelCapabilityAdoptionService } from '../../../../../src/domain/channels/application/capabilities/ChannelCapabilityAdoptionService.js';
import { SURFACE_AFFORDANCE_IDS } from '../../../../../src/contracts/surface/SurfaceAffordanceContract.js';
import { resetSurfaceProfileRegistryForTests } from '../../../../../src/domain/surface/application/surface-affordance/index.js';

/**
 * P8/S3 — registration IS adoption.
 *
 * Every channel plugin is born fed: registering it records the complete
 * declared affordance set, registers its live probe and runs that probe once
 * at load. No manual wiring step, no per-channel table — a brand-new channel
 * needs only its declaration.
 */

const CAPABILITIES = {
  sendMessage: true,
  editMessages: true,
  reactToMessages: true,
  interactiveApprovals: true,
  mediaAttachments: false,
  webhookIngress: false,
  sessionManagement: false,
} as const;

function makePlugin(
  id: string,
  extra: Partial<DefineChannelPluginOptions> = {},
) {
  return defineChannelPlugin({
    manifest: { id, label: id, manifestVersion: 1, capabilities: CAPABILITIES },
    module: { createGateway: () => ({}), isConfigured: () => true },
    ...extra,
  });
}

describe('ChannelCapabilityAdoption (P8/S3 — todo plugin nasce alimentado)', () => {
  beforeEach(() => {
    ChannelCapabilityEvidenceStore.resetForTests();
    resetSurfaceProfileRegistryForTests();
  });

  it('adopts the full declared affordance set at registration (no manual wiring)', () => {
    const registry = new ChannelPluginRegistry();
    registry.registerChannelPlugin(makePlugin('adoption-alpha', {
      surface: { preset: 'chat-interactive' },
    }));

    const store = ChannelCapabilityEvidenceStore.getInstance();
    const resolved = SURFACE_AFFORDANCE_IDS.map((affordanceId) =>
      store.resolveAffordance('adoption-alpha', affordanceId));

    expect(resolved.every((entry) => entry.source === 'declared')).toBe(true);
    expect(resolved.some((entry) => entry.available)).toBe(true);
    expect(resolved.some((entry) => !entry.available)).toBe(true);
    expect(store.resolveAffordance('adoption-alpha', 'inline_buttons')).toMatchObject({
      available: true,
      source: 'declared',
    });
  });

  it('registers the declared live probe and runs it once at load', async () => {
    const registry = new ChannelPluginRegistry();
    registry.registerChannelPlugin(makePlugin('adoption-beta', {
      capabilityProbe: async () => [{
        affordanceId: 'slash_commands',
        available: true,
        reason: 'bot exposes three commands',
      }],
    }));

    await registry.whenCapabilityProbesSettled();
    const store = ChannelCapabilityEvidenceStore.getInstance();
    const probed = store.resolveAffordance('adoption-beta', 'slash_commands');
    expect(probed.source).toBe('probed');
    expect(probed.available).toBe(true);
    expect(probed.reason).toBe('bot exposes three commands');
  });

  it('fails closed with an honest reason when nothing adopted the channel', () => {
    const store = ChannelCapabilityEvidenceStore.getInstance();
    const ghost = store.resolveAffordance('ghost-channel', 'inline_buttons');
    expect(ghost.available).toBe(false);
    expect(ghost.source).toBe('declared');
    expect(ghost.reason).toContain('no channel plugin or surface owner declared');
    expect(ghost.confidence).toBe(0);
  });

  it('detects drift when observed evidence contradicts the adopted declaration', () => {
    const registry = new ChannelPluginRegistry();
    registry.registerChannelPlugin(makePlugin('adoption-gamma', {
      surface: { preset: 'chat-interactive' },
    }));

    const store = ChannelCapabilityEvidenceStore.getInstance();
    expect(store.resolveAffordance('adoption-gamma', 'inline_buttons').available).toBe(true);
    store.recordEvidence({
      channelId: 'adoption-gamma',
      affordanceId: 'inline_buttons',
      source: 'observed',
      available: false,
      reason: 'Missing Permissions',
    });

    const resolved = store.resolveAffordance('adoption-gamma', 'inline_buttons');
    expect(resolved.source).toBe('observed');
    expect(resolved.driftDetected).toBe(true);
    expect(store.listDrift().some((report) => report.channelId === 'adoption-gamma')).toBe(true);
  });

  it('rejects a broken surface declaration without stranding the plugin (fail-soft, reported)', () => {
    const registry = new ChannelPluginRegistry();
    const plugin = makePlugin('adoption-delta', {
      surface: { preset: 'not-a-preset' as never },
    });

    expect(() => registry.registerChannelPlugin(plugin)).not.toThrow();
    const receipt = new ChannelCapabilityAdoptionService().adopt(plugin);
    expect(receipt.warnings.join(' ')).toContain('surface declaration rejected');

    const store = ChannelCapabilityEvidenceStore.getInstance();
    expect(store.resolveAffordance('adoption-delta', 'text').source).toBe('declared');
  });

  it('adopts every affordance even when the plugin declares no surface (neutral declaration)', () => {
    const registry = new ChannelPluginRegistry();
    registry.registerChannelPlugin(makePlugin('adoption-epsilon'));

    const store = ChannelCapabilityEvidenceStore.getInstance();
    expect(store.resolveAffordance('adoption-epsilon', 'text').source).toBe('declared');
    expect(store.resolveAffordance('adoption-epsilon', 'text').available).toBe(true);
  });

  it('skips adoption only when explicitly disabled (isolated registry tests)', () => {
    const registry = new ChannelPluginRegistry({ capabilityAdopter: null });
    registry.registerChannelPlugin(makePlugin('adoption-zeta'));

    const store = ChannelCapabilityEvidenceStore.getInstance();
    expect(store.resolveAffordance('adoption-zeta', 'text').reason)
      .toContain('no channel plugin or surface owner declared');
  });

  it('emits an adoption receipt with the complete declaration count', () => {
    const receipt = new ChannelCapabilityAdoptionService().adopt(makePlugin('adoption-eta'));
    expect(receipt).toMatchObject({
      channelId: 'adoption-eta',
      declaredAffordances: SURFACE_AFFORDANCE_IDS.length,
    });
    expect(receipt.declaredAvailable).toBeGreaterThan(0);
    expect(receipt.declaredAvailable).toBeLessThan(SURFACE_AFFORDANCE_IDS.length);
    expect(receipt.warnings).toEqual([]);
  });
});
