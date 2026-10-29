import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { join } from 'node:path';
import {
  ChannelPluginAutoDiscoveryService,
  resetChannelPluginAutoDiscoveryService,
} from '../../../../src/domain/channels/application/plugins/ChannelPluginAutoDiscoveryService.js';
import {
  getChannelPluginRegistry,
  resetChannelPluginRegistry,
} from '../../../../src/domain/channels/infrastructure/gateway/ChannelPluginRegistry.js';
import {
  isPlatformKey,
  normalizePlatformKey,
  registerDynamicPlatformKey,
  unregisterDynamicPlatformKey,
  type PlatformKey,
} from '../../../../src/contracts/core/PlatformContract.js';
import {
  getChannelFeatureProfile,
  listChannelFeatureProfiles,
  getSupportedFeatureChannels,
  deriveChannelFeatureProfile,
  registerChannelFeatureProfile,
  unregisterChannelFeatureProfile,
  clearDynamicChannelFeatureProfiles,
} from '../../../../src/domain/channels/domain/ChannelFeatureProfile.js';
import {
  parseChannelPluginManifest,
  type ChannelPluginManifest,
} from '../../../../src/domain/channels/application/plugins/ChannelPluginManifest.js';
import { defineChannelPlugin } from '../../../../src/domain/channels/application/plugins/defineChannelPlugin.js';

describe('Evolution 1: Channel as a Folder Plugin System', () => {
  beforeEach(() => {
    resetChannelPluginRegistry();
    resetChannelPluginAutoDiscoveryService();
    clearDynamicChannelFeatureProfiles();
  });

  afterEach(() => {
    resetChannelPluginRegistry();
    resetChannelPluginAutoDiscoveryService();
    clearDynamicChannelFeatureProfiles();
  });

  describe('Decoupled PlatformContract (Open Union & Dynamic Keys)', () => {
    it('recognizes built-in platform keys', () => {
      expect(isPlatformKey('telegram')).toBe(true);
      expect(isPlatformKey('discord')).toBe(true);
      expect(isPlatformKey('slack')).toBe(true);
      expect(normalizePlatformKey('  DISCORD  ')).toBe('discord');
    });

    it('rejects un-registered dynamic keys by default', () => {
      expect(isPlatformKey('unregistered-custom-channel')).toBe(false);
      expect(normalizePlatformKey('unregistered-custom-channel')).toBeNull();
    });

    it('dynamically registers and unregisters platform keys', () => {
      registerDynamicPlatformKey('mattermost-custom');
      expect(isPlatformKey('mattermost-custom')).toBe(true);
      expect(normalizePlatformKey('MATTERMOST-CUSTOM')).toBe('mattermost-custom');

      unregisterDynamicPlatformKey('mattermost-custom');
      expect(isPlatformKey('mattermost-custom')).toBe(false);
    });

    it('allows open union strings in PlatformKey type without compiler errors', () => {
      const dynamicKey: PlatformKey = 'arbitrary-channel-key';
      expect(typeof dynamicKey).toBe('string');
    });
  });

  describe('Decoupled ChannelFeatureProfile (Dynamic Overlays & Derivation)', () => {
    it('returns default profile for unmapped channel', () => {
      const profile = getChannelFeatureProfile('nonexistent-channel');
      expect(profile.attachments).toBe(false);
      expect(profile.transport).toBe('polling');
    });

    it('registers and unregisters dynamic feature profile overlays', () => {
      const customProfile = {
        attachments: true,
        threads: true,
        groupPolicy: false,
        approvals: true,
        rateLimit: true,
        localBridge: false,
        interactiveControls: true,
        slashCommands: true,
        richReplies: true,
        transport: 'webhook' as const,
        outboundMarkdown: 'asterisk-bold-headings' as const,
      };

      registerChannelFeatureProfile('custom-webhook', customProfile);

      const resolved = getChannelFeatureProfile('custom-webhook');
      expect(resolved.attachments).toBe(true);
      expect(resolved.threads).toBe(true);
      expect(resolved.transport).toBe('webhook');
      expect(resolved.outboundMarkdown).toBe('asterisk-bold-headings');

      const allProfiles = listChannelFeatureProfiles();
      expect(allProfiles['custom-webhook']).toBeDefined();

      const supported = getSupportedFeatureChannels();
      expect(supported).toContain('custom-webhook');

      unregisterChannelFeatureProfile('custom-webhook');
      expect(getChannelFeatureProfile('custom-webhook').attachments).toBe(false);
    });

    it('auto-derives feature profile from manifest capabilities', () => {
      const derived = deriveChannelFeatureProfile({
        sendMessage: true,
        mediaAttachments: true,
        sessionManagement: true,
        interactiveApprovals: true,
        webhookIngress: true,
      });

      expect(derived.attachments).toBe(true);
      expect(derived.threads).toBe(true);
      expect(derived.approvals).toBe(true);
      expect(derived.richReplies).toBe(true);
      expect(derived.transport).toBe('webhook');
    });

    it('honors explicit feature overrides over derived capability defaults', () => {
      const derived = deriveChannelFeatureProfile(
        {
          sendMessage: true,
          webhookIngress: true,
        },
        {
          transport: 'bridge',
          outboundMarkdown: 'html-inline-tags',
          localBridge: true,
        },
      );

      expect(derived.transport).toBe('bridge');
      expect(derived.outboundMarkdown).toBe('html-inline-tags');
      expect(derived.localBridge).toBe(true);
    });
  });

  describe('Enhanced ChannelPluginManifest (Features & Surface Declarations)', () => {
    it('validates a complete manifest with features and surface declarations', () => {
      const raw = {
        id: 'rocketchat',
        label: 'Rocket.Chat',
        manifestVersion: 1,
        summary: 'Rocket.Chat enterprise channel',
        readinessLevel: 'live',
        capabilities: {
          sendMessage: true,
          editMessages: true,
          reactToMessages: true,
          interactiveApprovals: true,
          mediaAttachments: true,
          webhookIngress: true,
          sessionManagement: true,
        },
        credentials: [
          {
            name: 'authToken',
            envRef: 'ROCKETCHAT_AUTH_TOKEN',
            required: true,
          },
        ],
        features: {
          attachments: true,
          threads: true,
          transport: 'webhook',
          outboundMarkdown: 'asterisk-bold-headings',
        },
        surface: {
          preset: 'chat-interactive',
          renderTarget: 'rocketchat-chat',
          affordances: {
            threads: true,
            reactions: true,
          },
          limits: {
            maxMessageLength: 5000,
          },
        },
      };

      const manifest = parseChannelPluginManifest(raw);
      expect(manifest.id).toBe('rocketchat');
      expect(manifest.features?.transport).toBe('webhook');
      expect(manifest.surface?.preset).toBe('chat-interactive');
      expect(manifest.surface?.limits?.maxMessageLength).toBe(5000);
    });

    it('fails closed on invalid manifest identifier slug', () => {
      const raw = {
        id: 'Invalid_Slug!',
        label: 'Bad',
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

      expect(() => parseChannelPluginManifest(raw)).toThrow(/must be a lowercase slug/);
    });

    it('fails closed on unknown properties due to strict schema', () => {
      const raw = {
        id: 'test-slug',
        label: 'Test',
        manifestVersion: 1,
        unexpectedProperty: true,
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
    });
  });

  describe('Folder Plugin Auto-Discovery (Zulip Reference Plugin)', () => {
    it('discovers and loads Zulip folder plugin from src/domain/channels/plugins/zulip/', async () => {
      const service = new ChannelPluginAutoDiscoveryService();
      const pluginsDir = join(process.cwd(), 'src', 'domain', 'channels', 'plugins');
      const zulipDir = join(pluginsDir, 'zulip');

      const plugin = await service.loadFolderPlugin(zulipDir);
      expect(plugin).not.toBeNull();
      if (!plugin) return;

      expect(plugin.manifest.id).toBe('zulip');
      expect(plugin.manifest.label).toBe('Zulip');
      expect(plugin.manifest.readinessLevel).toBe('live');
      expect(plugin.manifest.capabilities.sendMessage).toBe(true);

      // Verify dynamic PlatformKey registration
      expect(isPlatformKey('zulip')).toBe(true);
      expect(normalizePlatformKey('ZULIP')).toBe('zulip');

      // Verify dynamic feature profile derivation and registration
      const featureProfile = getChannelFeatureProfile('zulip');
      expect(featureProfile.attachments).toBe(true);
      expect(featureProfile.threads).toBe(true);
      expect(featureProfile.transport).toBe('webhook');
      expect(featureProfile.outboundMarkdown).toBe('asterisk-bold-headings');

      // Verify plugin registration in ChannelPluginRegistry
      const registry = getChannelPluginRegistry();
      const registration = registry.resolveChannelPlugin('zulip');
      expect(registration).not.toBeNull();
      expect(registration?.id).toBe('zulip');
      expect(registration?.tier).toBe('plugin');
      expect(registration?.hasSurfaceGateway).toBe(true);

      // Verify repair policy diagnosis
      const repairPolicy = registry.resolveChannelRepairPolicy('zulip');
      expect(repairPolicy).toBeDefined();
      const diagnosis = repairPolicy?.inspect();
      expect(diagnosis?.status).toBe('attention'); // Unconfigured env vars in test environment
      expect(diagnosis?.recommendedActions.length).toBeGreaterThan(0);
    }, 30000);

    it('isolates malformed folder plugins without halting scan', async () => {
      const service = new ChannelPluginAutoDiscoveryService();
      const result = await service.discoverAll({ force: true });

      expect(result.scanned).toBeGreaterThan(0);
      expect(result.discoveredChannels).toContain('zulip');
      // Discovery should complete successfully without unhandled rejection
      expect(typeof result.loaded).toBe('number');
    }, 30000);

    it('supports hot-reload of folder plugin', async () => {
      const service = new ChannelPluginAutoDiscoveryService();
      const pluginsDir = join(process.cwd(), 'src', 'domain', 'channels', 'plugins');
      const zulipDir = join(pluginsDir, 'zulip');

      await service.loadFolderPlugin(zulipDir);
      const reloaded = await service.reloadPlugin('zulip');
      expect(reloaded).not.toBeNull();
      expect(reloaded?.manifest.id).toBe('zulip');
    }, 30000);
  });

  describe('defineChannelPlugin with manifest surface adoption', () => {
    it('adopts surface declared in manifest if not explicitly provided in options', () => {
      const manifest: ChannelPluginManifest = {
        id: 'surface-channel',
        label: 'Surface Channel',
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
        surface: {
          preset: 'chat-interactive',
          renderTarget: 'custom-ui',
          limits: {
            maxMessageLength: 2000,
          },
        },
      };

      const plugin = defineChannelPlugin({
        manifest,
        module: {
          createGateway: () => ({}),
          isConfigured: () => true,
        },
      });

      expect(plugin.surface).toBeDefined();
      expect(plugin.surface?.preset).toBe('chat-interactive');
      expect(plugin.surface?.renderTarget).toBe('custom-ui');
    });
  });
});
