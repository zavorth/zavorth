import { describe, expect, it } from '@jest/globals';
import { ChannelCapabilityMatrix } from '../../../src/domain/execution/infrastructure/reply/ChannelCapabilityMatrix';;
import { UNIVERSAL_AGENT_CHANNELS } from '../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';
import { MESSAGE_CHANNELS, PLATFORM_KEYS } from '../../../src/contracts/core/PlatformContract.js';
import { normalizeChannelId } from '../../../src/domain/channels/domain/normalizeChannelId.ts.js';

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

describe('ChannelCapabilityMatrix (dynamic derivation)', () => {
  it('returns capabilities for every known agent channel', () => {
    const matrix = new ChannelCapabilityMatrix();
    for (const channel of UNIVERSAL_AGENT_CHANNELS) {
      const capabilities = matrix.get(channel);
      expect(capabilities.kind).toBe(channel);
      expect(capabilities.maxTextLength).toBeGreaterThan(0);
    }
  });

  it('grants baseline capabilities to channels without explicit overrides', () => {
    const matrix = new ChannelCapabilityMatrix();
    const dynamicChannel = normalizeChannelId('feishu');
    const capabilities = matrix.get(dynamicChannel as (typeof UNIVERSAL_AGENT_CHANNELS)[number]);
    expect(capabilities.kind).toBe('feishu');
    expect(capabilities.supportsChunks).toBe(true);
    expect(capabilities.supportsArtifacts).toBe(true);
  });

  it('keeps per-channel overrides intact (discord tightest, unknown safest)', () => {
    const matrix = new ChannelCapabilityMatrix();
    expect(matrix.get('discord').maxTextLength).toBe(2_000);
    expect(matrix.get('unknown').supportsArtifacts).toBe(false);
    expect(matrix.get('telegram').supportsEdit).toBe(true);
  });
});
