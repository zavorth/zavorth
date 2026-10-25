/**
 * The chat's connection-card segment - the web leg of the card protocol.
 *
 * The domain tool emits the fenced block; the chat's message parser swaps
 * it for the ConnectionCard segment. These tests prove the detection on the
 * REAL emitter (the domain's own formatConnectionCardBlock, the same module
 * the gateway imports at runtime) and the honest degradation: a malformed
 * block stays a plain code block, nothing is guessed into a card.
 */

import { parseMessageSegments } from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlChatSurface.js';
import {
  buildConnectionCardPayload,
  findDesignConnection,
  formatConnectionCardBlock,
} from '../../src/domain/ecosystem/application/contracts/DesignConnectionCatalog.js';

describe('the chat message connection card segment', () => {
  it('swaps the card block for a connection-card segment with the exact payload', () => {
    const definition = findDesignConnection('google-slides');
    if (!definition) {
      throw new Error('unreachable: the catalog is pinned in its own suite');
    }
    const block = formatConnectionCardBlock(buildConnectionCardPayload(definition, false));

    const segments = parseMessageSegments(`Before the card.\n\n${block}\n\nAfter the card.`);

    expect(segments.map((segment) => segment.type)).toEqual(['text', 'connection-card', 'text']);
    expect(segments[1]?.payload?.service).toBe('google-slides');
    expect(segments[1]?.payload?.label).toBe('Google Slides');
    expect(segments[1]?.payload?.brandIcon).toBe('googleslides');
    expect(segments[1]?.payload?.connected).toBe(false);
  });

  it('keeps a malformed block as plain code - nothing is guessed into a card', () => {
    const segments = parseMessageSegments('```zavorth-connection\n{not json\n```');

    expect(segments).toHaveLength(1);
    expect(segments[0]?.type).toBe('code');
    expect(segments[0]?.language).toBe('zavorth-connection');
  });
});
