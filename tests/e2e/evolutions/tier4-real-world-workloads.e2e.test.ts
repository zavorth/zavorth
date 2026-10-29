/**
 * tier4-real-world-workloads.e2e.test.ts
 *
 * Tier 4: Real-World Application Workloads (End-to-End Scenarios).
 * Tests complete user journeys exercising all 4 architectural evolutions in realistic,
 * mission-critical enterprise workflows.
 */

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

describe('Tier 4: Real-World Application Workloads & End-to-End User Journeys', () => {
  let cacheManager: LocalVendorCacheManager;
  let bridgeHost: MockPrismBridgeHost;
  const testSandboxDir = path.join(process.cwd(), '.zavorth', `test_vendor_t4_${Date.now()}`);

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

  it('Scenario 1: Custom FinTech Channel & Live Portfolio Simulator with Offline Chart.js', () => {
    // 1. Channel Discovery: FinTech investment plugin auto-discovered
    const fintechManifest: ChannelPluginManifest = parseChannelPluginManifest({
      id: 'fintech-wealth-advisory',
      label: 'Wealth Advisory Automated Channel',
      manifestVersion: 1,
      readinessLevel: 'live',
      capabilities: {
        sendMessage: true,
        editMessages: true,
        reactToMessages: true,
        interactiveApprovals: true,
        mediaAttachments: true,
        webhookIngress: true,
        sessionManagement: true,
      },
      credentials: [{ name: 'Advisory API Key', envRef: 'FINTECH_ADVISORY_KEY', required: true }],
    });
    expect(fintechManifest.readinessLevel).toBe('live');

    // 2. Vendor Cache: Ensure Chart.js is cached offline with verified SHA-256
    cacheManager.writeAsset(
      'chart.js',
      'dist/chart.umd.js',
      '4.4.1',
      'application/javascript',
      'window.Chart = class { constructor(ctx, config) { this.config = config; } };'
    );
    const integrity = cacheManager.verifyAssetIntegrity('chart.js', 'dist/chart.umd.js');
    expect(integrity.valid).toBe(true);

    // 3. Right Rail Preview Routing: Open interactive simulator widget
    const tabId: RightRailTabId = 'widget:wealth-portfolio-simulator';
    const routing = routeRightRailTarget(tabId);
    expect(routing.kind).toBe('widget');
    expect(routing.handler).toBe('DesktopPrismWidgetHost');

    // 4. Bridge Interaction: User adjusts risk allocation slider
    const token = 'token-wealth-simulator-01';
    bridgeHost.registerWidget(token, {
      riskLevel: 'moderate',
      stocks: 60,
      bonds: 30,
      crypto: 10,
    });

    // Slider adjustment synchronizes upward to host
    bridgeHost.handleIframeMessage({
      type: PRISM_CHANNELS.STATE_SYNC,
      token,
      patch: { riskLevel: 'aggressive', stocks: 80, bonds: 10, crypto: 10 },
    });

    // Hidden intent sent to agent to recalculate projected 10-year yield
    bridgeHost.handleIframeMessage({
      type: PRISM_CHANNELS.INTENT,
      token,
      prompt: '/recalculate-yield --risk aggressive',
      displayKind: 'hidden',
    });

    // Downward sync updates chart data without CDN
    bridgeHost.broadcastStateUpdate(token, {
      projectedYield: '14.8%',
      expectedValue2035: 420000,
    });

    const finalState = bridgeHost.getWidgetState(token);
    expect(finalState?.riskLevel).toBe('aggressive');
    expect(finalState?.stocks).toBe(80);
    expect(finalState?.projectedYield).toBe('14.8%');

    const intents = bridgeHost.getIntents();
    expect(intents[0].displayKind).toBe('hidden');
  });

  it('Scenario 2: Field Operations Geospatial Tracking in 100% Offline Environment', () => {
    // 1. Seed Leaflet offline in .zavorth/vendor/
    cacheManager.writeAsset(
      'leaflet',
      'dist/leaflet.js',
      '1.9.4',
      'application/javascript',
      'window.L = { map: () => ({ setView: () => ({}), addLayer: () => ({}) }) };'
    );

    // 2. Offline resolver provides protocol URL
    const url = cacheManager.resolveUrl('leaflet/dist/leaflet.js', 'electron');
    expect(url).toBe('zavorth-vendor://leaflet/dist/leaflet.js');

    // 3. Field operative updates GPS location via state-sync
    const token = 'token-field-tracker-02';
    bridgeHost.registerWidget(token, { lat: 34.0522, lng: -118.2437, speedKmh: 45 });

    bridgeHost.handleIframeMessage({
      type: PRISM_CHANNELS.STATE_SYNC,
      token,
      patch: { lat: 34.0588, lng: -118.2489, speedKmh: 52, heading: 'NW' },
    });

    // 4. Operative submits emergency geofence alert intent
    bridgeHost.handleIframeMessage({
      type: PRISM_CHANNELS.INTENT,
      token,
      prompt: '/geofence-alert Sector 4 entered',
      displayKind: 'visible',
    });

    const state = bridgeHost.getWidgetState(token);
    expect(state?.speedKmh).toBe(52);
    expect(state?.heading).toBe('NW');

    const intents = bridgeHost.getIntents();
    expect(intents[0].prompt).toBe('/geofence-alert Sector 4 entered');
  });

  it('Scenario 3: Educational Interactive Quiz & Self-Grading Lifecycle', () => {
    const token = 'token-quiz-macro-03';
    bridgeHost.registerWidget(token, {
      template: 'quiz',
      currentQuestion: 1,
      totalQuestions: 3,
      score: 0,
      answers: {},
    });

    // Student answers question 1
    bridgeHost.handleIframeMessage({
      type: PRISM_CHANNELS.STATE_SYNC,
      token,
      patch: {
        answers: { 1: 'TypeScript' },
        currentQuestion: 2,
        score: 1,
      },
    });

    // Student answers question 2 and 3
    bridgeHost.handleIframeMessage({
      type: PRISM_CHANNELS.STATE_SYNC,
      token,
      patch: {
        answers: { 1: 'TypeScript', 2: 'Agnostic DDD', 3: 'Zero any' },
        currentQuestion: 3,
        score: 3,
        completed: true,
      },
    });

    // Quiz completion dispatches intent to issue Certificate of Completion artifact
    bridgeHost.handleIframeMessage({
      type: PRISM_CHANNELS.INTENT,
      token,
      prompt: '/issue-certificate --score 100',
      displayKind: 'hidden',
    });

    // Right Rail renders the generated certificate artifact
    const certArtifact: PreviewArtifact = {
      id: 'completion-cert',
      title: 'Zavorth Architecture Certification',
      kind: 'html',
      content: '<div class="cert"><h1>Certified Engineer</h1><p>Score: 100%</p></div>',
      version: 1,
      maxVersion: 1,
      versions: { 1: '<div class="cert"><h1>Certified Engineer</h1><p>Score: 100%</p></div>' },
    };

    const themedCert = injectThemePrelude(certArtifact.content, { bgEditor: '#0f172a', textPrimary: '#f8fafc' });
    expect(themedCert).toContain('--ui-bg-editor: #0f172a');
    expect(themedCert).toContain('Certified Engineer');

    const state = bridgeHost.getWidgetState(token);
    expect(state?.completed).toBe(true);
    expect(state?.score).toBe(3);
  });

  it('Scenario 4: Algorithmic Simulation Pipeline with Continuous Downward Sync & Markdown Reporting', () => {
    // 1. Cache Marked & Prism for offline rendering of simulation reports
    cacheManager.writeAsset('marked', 'marked.min.js', '15.0.0', 'application/javascript', 'window.marked = {};');
    cacheManager.writeAsset('prismjs', 'prism.js', '1.29.0', 'application/javascript', 'window.Prism = {};');

    // 2. Initialize Monte Carlo Simulation widget
    const token = 'token-simulation-04';
    bridgeHost.registerWidget(token, { iterations: 1000, volatility: 0.2, complete: false });

    // Host updates simulation progress in increments
    bridgeHost.broadcastStateUpdate(token, { progress: '25%', currentMean: 104.2 });
    bridgeHost.broadcastStateUpdate(token, { progress: '75%', currentMean: 105.8 });
    bridgeHost.broadcastStateUpdate(token, { progress: '100%', currentMean: 106.1, complete: true });

    const downward = bridgeHost.getDownwardDispatches();
    expect(downward).toHaveLength(3);
    expect(downward[2].message.patch?.complete).toBe(true);

    const state = bridgeHost.getWidgetState(token);
    expect(state?.currentMean).toBe(106.1);
    expect(state?.complete).toBe(true);
  });

  it('Scenario 5: High-Concurrency Multi-Channel Multi-Widget Orchestration', () => {
    const channels = ['slack-enterprise', 'teams-corp', 'discord-community', 'telegram-mobile'];
    const tokens: string[] = [];

    // Simulate 4 simultaneous channel sessions launching independent widgets
    for (let i = 0; i < channels.length; i++) {
      const channel = channels[i];
      const token = `token-concurrent-${channel}-${i}`;
      tokens.push(token);

      bridgeHost.registerWidget(token, { channel, activeUsers: (i + 1) * 10 });

      // Each widget synchronizes state independently
      bridgeHost.handleIframeMessage({
        type: PRISM_CHANNELS.STATE_SYNC,
        token,
        patch: { lastPing: Date.now(), pingCount: i + 1 },
      });

      // Each widget submits an intent
      bridgeHost.handleIframeMessage({
        type: PRISM_CHANNELS.INTENT,
        token,
        prompt: `/status --channel ${channel}`,
        displayKind: i % 2 === 0 ? 'hidden' : 'visible',
      });
    }

    // Verify isolation and state consistency across all 4 sessions
    for (let i = 0; i < channels.length; i++) {
      const token = tokens[i];
      const state = bridgeHost.getWidgetState(token);
      expect(state?.channel).toBe(channels[i]);
      expect(state?.pingCount).toBe(i + 1);
    }

    const allIntents = bridgeHost.getIntents();
    expect(allIntents).toHaveLength(4);
    expect(allIntents[0].displayKind).toBe('hidden');
    expect(allIntents[1].displayKind).toBe('visible');
  });
});
