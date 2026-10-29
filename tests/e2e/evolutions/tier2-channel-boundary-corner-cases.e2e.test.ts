/**
 * tier2-channel-boundary-corner-cases.e2e.test.ts
 *
 * Tier 2: Boundary & Corner Cases for Evolution 1 (Channel as a Folder Plugin System).
 * Tests fail-closed validation, malformed manifests, credential protection, and limits.
 */

import {
  parseChannelPluginManifest,
} from '../../../src/domain/channels/application/plugins/ChannelPluginManifest.js';
import { isPlatformKeyOpenUnion } from '../harness/EvolutionsE2EHarness.js';

describe('Tier 2: Evolution 1 - Channel Boundaries & Corner Cases', () => {
  it('E1-T2-01: should reject channel ID with uppercase characters, spaces, or special symbols', () => {
    const invalidIds = ['MatrixChannel', 'slack plugin', 'telegram$', '123_invalid', ''];

    for (const id of invalidIds) {
      const raw = {
        id,
        label: 'Invalid Channel',
        manifestVersion: 1,
        capabilities: {
          sendMessage: true,
          editMessages: false,
          reactToMessages: false,
          interactiveApprovals: false,
          mediaAttachments: false,
          webhookIngress: false,
          sessionManagement: false,
        },
      };

      expect(() => parseChannelPluginManifest(raw)).toThrow(/Invalid channel plugin manifest/);
    }
  });

  it('E1-T2-02: should reject manifestVersion other than literal 1', () => {
    const raw = {
      id: 'custom-channel',
      label: 'Custom Channel',
      manifestVersion: 2, // Only version 1 is allowed
      capabilities: {
        sendMessage: true,
        editMessages: false,
        reactToMessages: false,
        interactiveApprovals: false,
        mediaAttachments: false,
        webhookIngress: false,
        sessionManagement: false,
      },
    };

    expect(() => parseChannelPluginManifest(raw)).toThrow(/manifestVersion/);
  });

  it('E1-T2-03: should reject manifest missing required capability boolean flags', () => {
    const raw = {
      id: 'custom-channel',
      label: 'Custom Channel',
      manifestVersion: 1,
      capabilities: {
        sendMessage: true,
        // Missing other required capabilities
      },
    };

    expect(() => parseChannelPluginManifest(raw)).toThrow(/Invalid channel plugin manifest/);
  });

  it('E1-T2-04: should enforce strict credential schema requiring envRef reference', () => {
    const raw = {
      id: 'secure-channel',
      label: 'Secure Channel',
      manifestVersion: 1,
      capabilities: {
        sendMessage: true,
        editMessages: false,
        reactToMessages: false,
        interactiveApprovals: false,
        mediaAttachments: false,
        webhookIngress: false,
        sessionManagement: false,
      },
      credentials: [
        {
          name: 'Empty Ref Credential',
          envRef: '', // Invalid empty reference
          required: true,
        },
      ],
    };

    expect(() => parseChannelPluginManifest(raw)).toThrow(/envRef/);
  });

  it('E1-T2-05: should reject non-positive or non-integer message limits', () => {
    const invalidLimits = [-100, 0, 1024.5];

    for (const limit of invalidLimits) {
      const raw = {
        id: 'limit-channel',
        label: 'Limit Test Channel',
        manifestVersion: 1,
        capabilities: {
          sendMessage: true,
          editMessages: false,
          reactToMessages: false,
          interactiveApprovals: false,
          mediaAttachments: false,
          webhookIngress: false,
          sessionManagement: false,
        },
        limits: {
          maxMessageLength: limit,
        },
      };

      expect(() => parseChannelPluginManifest(raw)).toThrow(/limits\.maxMessageLength/);
    }
  });

  it('E1-T2-06: should reject empty string in open union platform key guard', () => {
    expect(isPlatformKeyOpenUnion('')).toBe(false);
    expect(isPlatformKeyOpenUnion('   ')).toBe(false);
    expect(isPlatformKeyOpenUnion('valid-channel-key')).toBe(true);
  });
});
