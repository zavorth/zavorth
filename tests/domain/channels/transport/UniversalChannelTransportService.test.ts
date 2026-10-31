import { describe, expect, it, beforeEach } from '@jest/globals';
import { UniversalChannelTransportService } from '../../../../src/domain/channels/application/transport/UniversalChannelTransportService.js';
import type { ChannelTransportProfile } from '../../../../src/domain/channels/contracts/ChannelTransportContracts.js';

describe('UniversalChannelTransportService', () => {
  let service: UniversalChannelTransportService;

  beforeEach(() => {
    service = new UniversalChannelTransportService();
  });

  it('provides sensible default limits for unconfigured channels', () => {
    const limits = service.getChannelLimits('unregistered-custom-channel');
    expect(limits.maxChunkLength).toBeGreaterThanOrEqual(2000);
    expect(limits.minLiveEditIntervalMs).toBeGreaterThanOrEqual(500);
    expect(limits.safeSplitMode).toBe('markdown_ast');
  });

  it('recognizes platform-tuned defaults for Telegram and Discord', () => {
    const tgLimits = service.getChannelLimits('telegram');
    expect(tgLimits.maxChunkLength).toBe(4096);
    expect(tgLimits.minLiveEditIntervalMs).toBe(1200);

    const discordLimits = service.getChannelLimits('discord');
    expect(discordLimits.maxChunkLength).toBe(2000);
    expect(discordLimits.minLiveEditIntervalMs).toBe(1000);
  });

  it('allows dynamic update of channel profile via configuration', () => {
    service.updateChannelLimits('telegram', {
      minLiveEditIntervalMs: 1500,
      maxChunkLength: 3800,
    });

    const updated = service.getChannelLimits('telegram');
    expect(updated.minLiveEditIntervalMs).toBe(1500);
    expect(updated.maxChunkLength).toBe(3800);
  });

  it('applies high-level profile presets (safe, balanced, fast)', () => {
    service.applyChannelPreset('telegram', 'safe');
    const safeLimits = service.getChannelLimits('telegram');
    expect(safeLimits.minLiveEditIntervalMs).toBe(1500);

    service.applyChannelPreset('telegram', 'fast');
    const fastLimits = service.getChannelLimits('telegram');
    expect(fastLimits.minLiveEditIntervalMs).toBeLessThanOrEqual(800);
  });

  it('determines whether a live update should be throttled or dispatched', () => {
    const channel = 'telegram';
    const targetId = 'chat-123';

    // First update should pass immediately
    const check1 = service.checkLiveEditAffordance(channel, targetId, 1000);
    expect(check1.allowed).toBe(true);
    service.recordLiveEditDispatch(channel, targetId, 1000);

    // Immediate second update within the 1200ms window should be throttled
    const check2 = service.checkLiveEditAffordance(channel, targetId, 1500);
    expect(check2.allowed).toBe(false);
    expect(check2.retryAfterMs).toBeGreaterThan(0);

    // Update after window opens should be allowed
    const check3 = service.checkLiveEditAffordance(channel, targetId, 2300);
    expect(check3.allowed).toBe(true);
  });

  it('splits long outbound payload into safe deliverable chunks', () => {
    const longPayload = 'Paragraph one.\n\n' + 'B'.repeat(3000) + '\n\nParagraph two.';
    const chunks = service.prepareOutboundChunks('discord', longPayload);

    // Discord limit is 2000, so 3000+ chars should split into 2 or more chunks
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    for (const chunk of chunks) {
      expect(chunk.text.length).toBeLessThanOrEqual(2000);
    }
  });
});
