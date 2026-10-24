import { describe, expect, it } from '@jest/globals';
import { ChannelCapabilityMatrix } from '../../../src/domain/execution/infrastructure/reply/ChannelCapabilityMatrix.js';
import { UNIVERSAL_AGENT_CHANNELS } from '../../../src/runtime/agent/UniversalAgentRuntimeTypes.js';
import { MESSAGE_CHANNELS, PLATFORM_KEYS } from '../../../src/contracts/core/PlatformContract.js';
import { normalizeChannelId } from '../../../src/domain/channels/domain/normalizeChannelId.js';

describe('UNIVERSAL_AGENT_CHANNELS', () => {
  it('covers every registered message channel plus the unknown fallback', () => {
    for (const channel of MESSAGE_CHANNELS) {
      expect(UNIVERSAL_AGENT_CHANNELS).toContain(channel);
    }
    expect(UNIVERSAL_AGENT_CHANNELS).toContain('unknown');
  });

  it('derives from PLATFORM_KEYS so a new platform is automatically an agent channel', () => {
    for (const platform of PLATFORM_KEYS) {
      expect(UNIVERSAL_AGENT_CHANNELS).toContain(platform);
    }
  });
});

describe('ChannelCapabilityMatrix (declaration-derived)', () => {
  it('returns reply caps for every known agent channel', () => {
    const matrix = new ChannelCapabilityMatrix();
    for (const channel of UNIVERSAL_AGENT_CHANNELS) {
      const capabilities = matrix.get(channel);
      expect(capabilities.kind).toBe(channel);
      expect(capabilities.maxTextLength).toBeGreaterThan(0);
    }
  });

  it('derives the declared reply limit from the adopted surface profile', () => {
    const matrix = new ChannelCapabilityMatrix();
    // Declared by the plugins' own surface declarations (chat-interactive
    // preset and explicit limits) — the matrix carries no channel data.
    expect(matrix.get('telegram').maxTextLength).toBe(4_096);
    expect(matrix.get('discord').maxTextLength).toBe(2_000);
    expect(matrix.get('whatsapp').maxTextLength).toBe(3_500);
    expect(matrix.get('signal').maxTextLength).toBe(1_800);
  });

  it('keeps the safe baseline for ports without an adopted profile', () => {
    const matrix = new ChannelCapabilityMatrix();
    const dynamicChannel = normalizeChannelId('feishu');
    expect(matrix.get(dynamicChannel as (typeof UNIVERSAL_AGENT_CHANNELS)[number]).maxTextLength).toBe(4_000);
    expect(matrix.get('unknown').maxTextLength).toBe(4_000);
  });

  it('lets composition override a port', () => {
    const matrix = new ChannelCapabilityMatrix({ telegram: { maxTextLength: 100 } });
    expect(matrix.get('telegram').maxTextLength).toBe(100);
    // Other ports stay declaration-derived.
    expect(matrix.get('discord').maxTextLength).toBe(2_000);
  });
});
