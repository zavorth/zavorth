/**
 * tier1-channel-folder-plugins.e2e.test.ts
 *
 * Tier 1: Feature Coverage for Evolution 1 (Channel as a Folder Plugin System).
 * Tests opaque-box behavior, manifest schema validation, open-union PlatformKeys,
 * dynamic feature profiles, and backward compatibility with all 33 channels.
 */

import {
  parseChannelPluginManifest,
  type ChannelPluginManifest,
} from '../../../src/domain/channels/application/plugins/ChannelPluginManifest.js';
import { PLATFORM_KEYS, type PlatformKey } from '../../../src/contracts/core/PlatformContract.js';
import {
  isPlatformKeyOpenUnion,
  deriveFeatureProfileFromManifest,
} from '../harness/EvolutionsE2EHarness.js';

describe('Tier 1: Evolution 1 - Channel as a Folder Plugin System', () => {
  it('E1-T1-01: should parse and strictly validate a fully specified channel manifest', () => {
    const rawManifest = {
      id: 'matrix-custom',
      label: 'Matrix Custom Community Plugin',
      manifestVersion: 1,
      summary: 'Self-hosted Matrix federation bridge for encrypted chat',
      readinessLevel: 'live',
      capabilities: {
        sendMessage: true,
        editMessages: true,
        reactToMessages: true,
        interactiveApprovals: false,
        mediaAttachments: true,
        webhookIngress: true,
        sessionManagement: true,
      },
      limits: {
        maxMessageLength: 4096,
      },
      credentials: [
        {
          name: 'Access Token',
          envRef: 'MATRIX_HOMESERVER_TOKEN',
          required: true,
        },
      ],
    };

    const parsed: ChannelPluginManifest = parseChannelPluginManifest(rawManifest);

    expect(parsed.id).toBe('matrix-custom');
    expect(parsed.label).toBe('Matrix Custom Community Plugin');
    expect(parsed.manifestVersion).toBe(1);
    expect(parsed.readinessLevel).toBe('live');
    expect(parsed.capabilities.sendMessage).toBe(true);
    expect(parsed.capabilities.webhookIngress).toBe(true);
    expect(parsed.credentials).toHaveLength(1);
    expect(parsed.credentials[0].envRef).toBe('MATRIX_HOMESERVER_TOKEN');
  });

  it('E1-T1-02: should accept dynamic channel identifiers via open-union PlatformKey', () => {
    const dynamicKey1 = 'internal-ops-bot';
    const dynamicKey2 = 'whatsapp-business-crm';

    expect(isPlatformKeyOpenUnion(dynamicKey1)).toBe(true);
    expect(isPlatformKeyOpenUnion(dynamicKey2)).toBe(true);

    // Verify open union type assignment compiles cleanly
    const keyAssignment: PlatformKey = dynamicKey1 as PlatformKey;
    expect(keyAssignment).toBe('internal-ops-bot');
  });

  it('E1-T1-03: should auto-derive feature profile from declared manifest capabilities', () => {
    const manifest: ChannelPluginManifest = {
      id: 'fintech-alert',
      label: 'FinTech Notification Channel',
      manifestVersion: 1,
      readinessLevel: 'live',
      capabilities: {
        sendMessage: true,
        editMessages: false,
        reactToMessages: false,
        interactiveApprovals: true,
        mediaAttachments: true,
        webhookIngress: true,
        sessionManagement: false,
      },
      credentials: [],
    };

    const profile = deriveFeatureProfileFromManifest(manifest);

    expect(profile.markdown).toBe(true);
    expect(profile.inlineButtons).toBe(true);
    expect(profile.media).toBe(true);
    expect(profile.webhooks).toBe(true);
    expect(profile.transport).toBe('webhook');
  });

  it('E1-T1-04: should maintain 100% backward compatibility with all 34 existing channels', () => {
    const expectedLegacyChannels = [
      'telegram', 'discord', 'whatsapp', 'instagram', 'slack', 'signal', 'imessage',
      'teams', 'email', 'matrix', 'feishu', 'google-chat', 'irc', 'zalo', 'wecom',
      'weixin', 'yuanbao', 'sms', 'home-assistant', 'voice-call', 'google-meet',
      'line', 'twitch', 'qq', 'nextcloud-talk', 'mattermost', 'synology-chat',
      'clickclack', 'nostr', 'a2a', 'ntfy', 'x', 'twilio', 'zulip',
    ];

    expect(PLATFORM_KEYS).toHaveLength(34);
    for (const channelId of expectedLegacyChannels) {
      expect(PLATFORM_KEYS).toContain(channelId);
      expect(isPlatformKeyOpenUnion(channelId)).toBe(true);
    }
  });

  it('E1-T1-05: should default readinessLevel to partial-live when omitted', () => {
    const rawManifest = {
      id: 'test-sandbox-channel',
      label: 'Sandbox Channel',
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
      credentials: [],
    };

    const parsed = parseChannelPluginManifest(rawManifest);
    expect(parsed.readinessLevel).toBe('partial-live');
  });

  it('E1-T1-06: should simulate folder plugin discovery and manifest parsing', () => {
    const simulatedPluginFolder = {
      folderName: 'slack-enterprise',
      manifestContent: {
        id: 'slack-enterprise',
        label: 'Slack Enterprise Grid Plugin',
        manifestVersion: 1,
        capabilities: {
          sendMessage: true,
          editMessages: true,
          reactToMessages: true,
          interactiveApprovals: true,
          mediaAttachments: true,
          webhookIngress: true,
          sessionManagement: true,
        },
        credentials: [{ name: 'OAuth Bot Token', envRef: 'SLACK_ENTERPRISE_TOKEN', required: true }],
      },
    };

    const manifest = parseChannelPluginManifest(simulatedPluginFolder.manifestContent);
    expect(manifest.id).toBe(simulatedPluginFolder.folderName);
    expect(manifest.capabilities.interactiveApprovals).toBe(true);
    expect(manifest.credentials[0].name).toBe('OAuth Bot Token');
  });
});
