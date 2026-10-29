/**
 * tier1-bidirectional-state-bridge.e2e.test.ts
 *
 * Tier 1: Feature Coverage for Evolution 3 (Universal Bidirectional Bridge).
 * Tests opaque-box behavior, canonical PRISM_CHANNELS protocol constants,
 * upward state-sync, downward state-update, off-screen hidden intents, and macro-templates.
 */

import {
  PRISM_CHANNELS,
  MockPrismBridgeHost,
  type PrismBridgeMessage,
} from '../harness/EvolutionsE2EHarness.js';

describe('Tier 1: Evolution 3 - Universal Bidirectional Bridge', () => {
  let bridgeHost: MockPrismBridgeHost;

  beforeEach(() => {
    bridgeHost = new MockPrismBridgeHost();
  });

  it('E3-T1-01: should define canonical zavorth:prism:* protocol channels', () => {
    expect(PRISM_CHANNELS.STATE_SYNC).toBe('zavorth:prism:state-sync');
    expect(PRISM_CHANNELS.STATE_UPDATE).toBe('zavorth:prism:state-update');
    expect(PRISM_CHANNELS.INTENT).toBe('zavorth:prism:intent');
    expect(PRISM_CHANNELS.EVENT).toBe('zavorth:prism:event');
    expect(PRISM_CHANNELS.RESIZE).toBe('zavorth:prism:resize');
    expect(PRISM_CHANNELS.THEME).toBe('zavorth:prism:theme');
  });

  it('E3-T1-02: should synchronize upward state patches from guest iframe to host', () => {
    const token = 'widget-mount-101';
    bridgeHost.registerWidget(token, { count: 0, status: 'idle' });

    const syncMessage: PrismBridgeMessage = {
      type: PRISM_CHANNELS.STATE_SYNC,
      token,
      patch: { count: 42, status: 'active' },
    };

    bridgeHost.handleIframeMessage(syncMessage);
    const updated = bridgeHost.getWidgetState(token);

    expect(updated).toBeDefined();
    expect(updated?.count).toBe(42);
    expect(updated?.status).toBe('active');
  });

  it('E3-T1-03: should broadcast downward state updates from host to guest iframe', () => {
    const token = 'widget-mount-102';
    bridgeHost.registerWidget(token, { volume: 50 });

    bridgeHost.broadcastStateUpdate(token, { volume: 75, muted: false });

    const downward = bridgeHost.getDownwardDispatches();
    expect(downward).toHaveLength(1);
    expect(downward[0].token).toBe(token);
    expect(downward[0].message.type).toBe(PRISM_CHANNELS.STATE_UPDATE);
    expect(downward[0].message.patch).toEqual({ volume: 75, muted: false });

    const hostState = bridgeHost.getWidgetState(token);
    expect(hostState?.volume).toBe(75);
    expect(hostState?.muted).toBe(false);
  });

  it('E3-T1-04: should dispatch off-screen hidden intents with displayKind: hidden', () => {
    const token = 'widget-mount-103';
    bridgeHost.registerWidget(token);

    const intentMessage: PrismBridgeMessage = {
      type: PRISM_CHANNELS.INTENT,
      token,
      prompt: '/recalculate-metrics --deep',
      displayKind: 'hidden',
    };

    bridgeHost.handleIframeMessage(intentMessage);

    const intents = bridgeHost.getIntents();
    expect(intents).toHaveLength(1);
    expect(intents[0].prompt).toBe('/recalculate-metrics --deep');
    expect(intents[0].displayKind).toBe('hidden');
    expect(intents[0].token).toBe(token);
  });

  it('E3-T1-05: should record geometry resize notifications from guest iframe', () => {
    const token = 'widget-mount-104';
    bridgeHost.registerWidget(token);

    const resizeMessage: PrismBridgeMessage = {
      type: PRISM_CHANNELS.RESIZE,
      token,
      height: 380,
    };

    bridgeHost.handleIframeMessage(resizeMessage);

    const resizes = bridgeHost.getResizeEvents();
    expect(resizes).toHaveLength(1);
    expect(resizes[0].token).toBe(token);
    expect(resizes[0].height).toBe(380);
  });

  it('E3-T1-06: should support macro-templates: quiz, simulator, slider, and interactive-form', () => {
    const templates = ['quiz', 'simulator', 'slider', 'interactive-form'] as const;

    for (const template of templates) {
      const token = `macro-token-${template}`;
      bridgeHost.registerWidget(token, { templateKind: template, ready: true });

      // Simulate macro action state change
      bridgeHost.handleIframeMessage({
        type: PRISM_CHANNELS.STATE_SYNC,
        token,
        patch: { activeStep: 1, lastAction: `${template}-initialized` },
      });

      const state = bridgeHost.getWidgetState(token);
      expect(state?.templateKind).toBe(template);
      expect(state?.activeStep).toBe(1);
      expect(state?.lastAction).toBe(`${template}-initialized`);
    }
  });
});
