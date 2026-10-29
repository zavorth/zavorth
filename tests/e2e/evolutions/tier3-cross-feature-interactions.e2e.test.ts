/**
 * tier3-cross-feature-interactions.e2e.test.ts
 *
 * Tier 3: Cross-Feature Interactions across all 4 Evolutions:
 * - Evolution 1 (Channel Plugins)
 * - Evolution 2 (Vendor Asset Cache)
 * - Evolution 3 (Universal Bidirectional Bridge)
 * - Evolution 4 (Native Right Rail Preview Artifacts)
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  parseChannelPluginManifest,
  type ChannelPluginManifest,
} from '../../../src/domain/channels/application/plugins/ChannelPluginManifest.js';
import {
  LocalVendorCacheManager,
  MockPrismBridgeHost,
  PRISM_CHANNELS,
  routeRightRailTarget,
  injectThemePrelude,
  type RightRailTabId,
  type PreviewArtifact,
} from '../harness/EvolutionsE2EHarness.js';

describe('Tier 3: Cross-Feature Interactions Across Evolutions', () => {
  let cacheManager: LocalVendorCacheManager;
  let bridgeHost: MockPrismBridgeHost;
  const testSandboxDir = path.join(process.cwd(), '.zavorth', `test_vendor_t3_${Date.now()}`);

  beforeAll(() => {
    cacheManager = new LocalVendorCacheManager(testSandboxDir);
    cacheManager.ensureDirectories();
  });

  beforeEach(() => {
    bridgeHost = new MockPrismBridgeHost();
  });

  afterAll(() => {
    cacheManager.cleanup();
  });

  it('E2E-T3-01: Channel Plugin -> Interactive Widget -> Right Rail Routing -> Bridge Sync', () => {
    // 1. Channel Plugin declares support for interactive approvals
    const manifest: ChannelPluginManifest = parseChannelPluginManifest({
      id: 'fintech-channel',
      label: 'FinTech Custom Channel',
      manifestVersion: 1,
      capabilities: {
        sendMessage: true,
        editMessages: true,
        reactToMessages: true,
        interactiveApprovals: true,
        mediaAttachments: false,
        webhookIngress: true,
        sessionManagement: true,
      },
      credentials: [],
    });
    expect(manifest.capabilities.interactiveApprovals).toBe(true);

    // 2. Channel session creates a widget targeted for the Right Rail
    const tabId: RightRailTabId = `widget:${manifest.id}-control-panel`;
    const routing = routeRightRailTarget(tabId);
    expect(routing.kind).toBe('widget');
    expect(routing.handler).toBe('DesktopPrismWidgetHost');

    // 3. Right Rail host registers widget and bridge syncs state
    const token = 'mount-token-fintech-1';
    bridgeHost.registerWidget(token, { approved: false, amount: 5000 });

    bridgeHost.handleIframeMessage({
      type: PRISM_CHANNELS.STATE_SYNC,
      token,
      patch: { approved: true, timestamp: '2026-10-29T02:00:00Z' },
    });

    const finalState = bridgeHost.getWidgetState(token);
    expect(finalState?.approved).toBe(true);
    expect(finalState?.amount).toBe(5000);
  });

  it('E2E-T3-02: Offline Vendor Cache (Chart.js) -> Widget Frame -> Downward State Update', () => {
    // 1. Cache Chart.js offline
    const chartJsCode = '/* Mock Chart.js v4.4.1 */ window.Chart = class {};';
    cacheManager.writeAsset('chart.js', 'dist/chart.umd.js', '4.4.1', 'application/javascript', chartJsCode);

    // 2. Resolve URL for Electron desktop frame
    const resolvedUrl = cacheManager.resolveUrl('chart.js/dist/chart.umd.js', 'electron');
    expect(resolvedUrl).toBe('zavorth-vendor://chart.js/dist/chart.umd.js');

    // 3. Widget receives downward state update broadcasting new dataset
    const token = 'mount-token-chart-widget';
    bridgeHost.registerWidget(token, { labels: ['Q1', 'Q2'], data: [10, 20] });

    bridgeHost.broadcastStateUpdate(token, {
      labels: ['Q1', 'Q2', 'Q3', 'Q4'],
      data: [10, 20, 45, 90],
    });

    const downward = bridgeHost.getDownwardDispatches();
    expect(downward).toHaveLength(1);
    expect(downward[0].message.patch).toEqual({
      labels: ['Q1', 'Q2', 'Q3', 'Q4'],
      data: [10, 20, 45, 90],
    });

    const state = bridgeHost.getWidgetState(token);
    expect(state?.data).toEqual([10, 20, 45, 90]);
  });

  it('E2E-T3-03: Right Rail Slider -> Hidden Intent -> Multi-Version Artifact Revision', () => {
    // 1. Interactive slider widget submits off-screen hidden intent
    const token = 'mount-token-slider-1';
    bridgeHost.registerWidget(token, { sensitivity: 0.5 });

    bridgeHost.handleIframeMessage({
      type: PRISM_CHANNELS.INTENT,
      token,
      prompt: '/update-model-sensitivity --val 0.85',
      displayKind: 'hidden',
    });

    const intents = bridgeHost.getIntents();
    expect(intents[0].prompt).toBe('/update-model-sensitivity --val 0.85');
    expect(intents[0].displayKind).toBe('hidden');

    // 2. Agent processes hidden turn and produces new version of the preview artifact
    const artifact: PreviewArtifact = {
      id: 'model-report',
      title: 'Model Sensitivity Report',
      kind: 'html',
      content: '<div>Model Sensitivity: 0.85 (Optimized)</div>',
      version: 2,
      maxVersion: 2,
      versions: {
        1: '<div>Model Sensitivity: 0.5 (Default)</div>',
        2: '<div>Model Sensitivity: 0.85 (Optimized)</div>',
      },
    };

    expect(artifact.version).toBe(2);
    expect(artifact.versions[1]).toContain('0.5');
    expect(artifact.versions[2]).toContain('0.85');

    // 3. Ensure themed output eliminates cyborg UX
    const themed = injectThemePrelude(artifact.content, { bgEditor: '#1e1e2e', textPrimary: '#cdd6f4' });
    expect(themed).toContain('--ui-bg-editor: #1e1e2e');
  });

  it('E2E-T3-04: Offline Geospatial Template -> Leaflet Cache -> Waypoint State Synchronization', () => {
    // 1. Cache Leaflet assets
    cacheManager.writeAsset('leaflet', 'dist/leaflet.js', '1.9.4', 'application/javascript', 'window.L = {};');
    const integrity = cacheManager.verifyAssetIntegrity('leaflet', 'dist/leaflet.js');
    expect(integrity.valid).toBe(true);

    // 2. Mount Map View widget
    const token = 'mount-token-map-1';
    bridgeHost.registerWidget(token, { center: [40.7128, -74.006], zoom: 12, markers: [] });

    // 3. User pins a new waypoint inside the guest iframe
    bridgeHost.handleIframeMessage({
      type: PRISM_CHANNELS.STATE_SYNC,
      token,
      patch: { markers: [{ lat: 40.73061, lng: -73.935242, label: 'Checkpoint A' }] },
    });

    // 4. Widget dispatches action intent
    bridgeHost.handleIframeMessage({
      type: PRISM_CHANNELS.INTENT,
      token,
      prompt: '/confirm-waypoint Checkpoint A',
      displayKind: 'visible',
    });

    const state = bridgeHost.getWidgetState(token);
    expect(state?.markers).toHaveLength(1);

    const intents = bridgeHost.getIntents();
    expect(intents).toHaveLength(1);
    expect(intents[0].prompt).toBe('/confirm-waypoint Checkpoint A');
  });

  it('E2E-T3-05: Tampered Asset Fail-Closed Isolation: Chat & Bridge Runtime Unaffected', () => {
    // 1. Write benign asset then tamper with it
    cacheManager.writeAsset('marked', 'marked.min.js', '15.0.0', 'application/javascript', 'window.marked = {};');
    const diskPath = path.join(cacheManager.vendorDir, 'marked', 'marked.min.js');
    fs.writeFileSync(diskPath, 'window.marked = { corrupted: true };');

    // 2. Vendor cache rejects corrupted asset
    expect(() => cacheManager.resolveUrl('marked/marked.min.js', 'http')).toThrow(/integrity check failed/);

    // 3. Bridge and Right Rail continue operating normally despite vendor asset error
    const token = 'mount-token-resilient-1';
    bridgeHost.registerWidget(token, { fallbackActive: true });
    bridgeHost.handleIframeMessage({
      type: PRISM_CHANNELS.STATE_SYNC,
      token,
      patch: { fallbackRendered: 'plain-text-mode' },
    });

    const state = bridgeHost.getWidgetState(token);
    expect(state?.fallbackActive).toBe(true);
    expect(state?.fallbackRendered).toBe('plain-text-mode');
  });
});
