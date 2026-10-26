import { describe, expect, it } from '@jest/globals';
import { getChannelFeatureProfile, getSupportedFeatureChannels, listChannelFeatureProfiles } from '../../../../src/domain/channels/domain/ChannelFeatureProfile.ts.js';
import { PLATFORM_KEYS } from '../../../../src/contracts/core/PlatformContract.js';

describe('ChannelFeatureProfile', () => {
  it('covers every platform declared in PLATFORM_KEYS (single source)', () => {
    const covered = Object.keys(listChannelFeatureProfiles());
    for (const key of PLATFORM_KEYS) {
      expect(covered).toContain(key);
    }
    expect(getSupportedFeatureChannels().length).toBeGreaterThanOrEqual(PLATFORM_KEYS.length);
  });

  it('returns a deterministic default profile for unknown channels', () => {
    const profile = getChannelFeatureProfile('not-a-real-channel');
    expect(profile.attachments).toBe(false);
    expect(profile.slashCommands).toBe(false);
    expect(profile.richReplies).toBe(false);
  });

  it('normalizes channel ids case-insensitively', () => {
    expect(getChannelFeatureProfile('TELEGRAM')).toEqual(getChannelFeatureProfile('telegram'));
    expect(getChannelFeatureProfile(' WhatsApp ')).toEqual(getChannelFeatureProfile('whatsapp'));
  });

  it('marks the current 9 production surfaces with the features the boot pipeline expects', () => {
    for (const id of ['telegram', 'discord', 'whatsapp', 'instagram', 'slack', 'signal', 'imessage', 'teams', 'email']) {
      expect(getChannelFeatureProfile(id).groupPolicy).toBe(true);
    }
    for (const id of ['discord', 'slack', 'telegram', 'teams', 'email']) {
      expect(getChannelFeatureProfile(id).threads).toBe(true);
    }
    for (const id of ['discord', 'whatsapp', 'slack', 'signal', 'teams', 'email']) {
      expect(getChannelFeatureProfile(id).attachments).toBe(true);
    }
  });
});
