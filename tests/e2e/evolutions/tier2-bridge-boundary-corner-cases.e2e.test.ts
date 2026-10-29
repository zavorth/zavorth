/**
 * tier2-bridge-boundary-corner-cases.e2e.test.ts
 *
 * Tier 2: Boundary & Corner Cases for Evolution 3 (Universal Bidirectional Bridge).
 * Tests missing tokens, non-object patches, intent truncation, invalid types, and malformations.
 */

import {
  PRISM_CHANNELS,
  MockPrismBridgeHost,
  type PrismBridgeMessage,
} from '../harness/EvolutionsE2EHarness.js';

describe('Tier 2: Evolution 3 - Universal Bridge Boundaries & Corner Cases', () => {
  let bridgeHost: MockPrismBridgeHost;

  beforeEach(() => {
    bridgeHost = new MockPrismBridgeHost();
  });

  it('E3-T2-01: should reject bridge messages missing a mount token', () => {
    const invalidMessage: PrismBridgeMessage = {
      type: PRISM_CHANNELS.STATE_SYNC,
      token: '', // Missing mount token
      patch: { data: 'test' },
    };

    expect(() => bridgeHost.handleIframeMessage(invalidMessage)).toThrow(/missing mount token/);
  });

  it('E3-T2-02: should reject state-sync messages with non-object or null patches', () => {
    const token = 'mount-token-boundary-1';
    bridgeHost.registerWidget(token);

    const nullPatchMessage = {
      type: PRISM_CHANNELS.STATE_SYNC,
      token,
      patch: null as unknown as Record<string, unknown>,
    };

    expect(() => bridgeHost.handleIframeMessage(nullPatchMessage as PrismBridgeMessage)).toThrow(
      /State sync patch must be a non-null object/
    );
  });

  it('E3-T2-03: should truncate excessive intent prompt length strictly to 500 characters', () => {
    const token = 'mount-token-boundary-2';
    bridgeHost.registerWidget(token);

    const oversizedPrompt = 'A'.repeat(800);
    const intentMessage: PrismBridgeMessage = {
      type: PRISM_CHANNELS.INTENT,
      token,
      prompt: oversizedPrompt,
      displayKind: 'hidden',
    };

    bridgeHost.handleIframeMessage(intentMessage);

    const intents = bridgeHost.getIntents();
    expect(intents).toHaveLength(1);
    expect(intents[0].prompt).toHaveLength(500);
    expect(intents[0].prompt).toBe('A'.repeat(500));
  });

  it('E3-T2-04: should reject intent messages with empty or non-string prompts', () => {
    const token = 'mount-token-boundary-3';
    bridgeHost.registerWidget(token);

    const emptyIntent: PrismBridgeMessage = {
      type: PRISM_CHANNELS.INTENT,
      token,
      prompt: '',
    };

    expect(() => bridgeHost.handleIframeMessage(emptyIntent)).toThrow(
      /Intent message must carry a non-empty string prompt/
    );
  });

  it('E3-T2-05: should ignore unhandled channel types gracefully without crashing host', () => {
    const token = 'mount-token-boundary-4';
    bridgeHost.registerWidget(token);

    const unknownMessage = {
      type: 'zavorth:prism:unknown-future-channel' as any,
      token,
      payload: { arbitrary: 123 },
    };

    expect(() => bridgeHost.handleIframeMessage(unknownMessage)).not.toThrow();
  });

  it('E3-T2-06: should ignore non-number or negative resize heights safely', () => {
    const token = 'mount-token-boundary-5';
    bridgeHost.registerWidget(token);

    const invalidResize = {
      type: PRISM_CHANNELS.RESIZE,
      token,
      height: '350px' as unknown as number,
    };

    bridgeHost.handleIframeMessage(invalidResize as PrismBridgeMessage);
    const resizes = bridgeHost.getResizeEvents();
    expect(resizes).toHaveLength(0); // Safely ignored
  });
});
