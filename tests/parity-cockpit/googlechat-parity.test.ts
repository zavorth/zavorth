/**
 * Cockpit parity evidence (ADR-058 Fase 3): googlechat extension.
 *
 * The cockpit extension shipped only a plugin manifest declaring the
 * `googlechat` channel; the canonical successor implements that channel in
 * the simple channel plugin (GoogleChatGateway) with `googlechat` normalized
 * to the canonical `google-chat` mesh id.
 */
import { describe, expect, it } from '@jest/globals';
import os from 'node:os';
import path from 'node:path';
import { normalizeChannelId } from '../../src/domain/channels/domain/normalizeChannelId.js';
import { GoogleChatGateway } from '../../src/domain/channels/infrastructure/plugins/simple/GoogleChatGateway.js';

describe('googlechat parity (cockpit successor)', () => {
  it('normalizes every googlechat alias to the canonical google-chat id', () => {
    expect(normalizeChannelId('googlechat')).toBe('google-chat');
    expect(normalizeChannelId('google-chat')).toBe('google-chat');
    expect(normalizeChannelId('Google_Chat')).toBe('google-chat');
    expect(normalizeChannelId('gchat')).toBe('google-chat');
    expect(normalizeChannelId('slack')).toBe('slack');
  });

  it('exposes a Google Chat gateway with the canonical webhook surface', () => {
    const dir = path.join(os.tmpdir(), 'zavorth-googlechat-parity');
    const gateway = new GoogleChatGateway({
      outboxDir: path.join(dir, 'outbox'),
      statusFile: path.join(dir, 'status.json'),
    });

    expect(gateway.id).toBe('google-chat');
    expect(gateway.name).toBe('Google Chat');
    expect(gateway.describe().webhookPath).toBe('/api/webhooks/google-chat');
  });
});
