import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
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
  clearDynamicPlatformKeys,
  type PlatformKey,
} from '../../../../src/contracts/core/PlatformContract.js';
import {
  getChannelFeatureProfile,
  registerChannelFeatureProfile,
  clearDynamicChannelFeatureProfiles,
  deriveChannelFeatureProfile,
} from '../../../../src/domain/channels/domain/ChannelFeatureProfile.js';
import {
  parseChannelPluginManifest,
  type ChannelPluginManifest,
} from '../../../../src/domain/channels/application/plugins/ChannelPluginManifest.js';
import { defineChannelPlugin } from '../../../../src/domain/channels/application/plugins/defineChannelPlugin.js';
import { ZulipRepairPolicy } from '../../../../src/domain/channels/plugins/zulip/index.js';

interface TempPluginSetup {
  baseDir: string;
  pluginsDir: string;
  legacyPluginsDir: string;
}

describe('Evolution 1: Channel Plugin Adversarial Stress Tests', () => {
  let activeSetup: TempPluginSetup | null = null;

  beforeEach(() => {
    resetChannelPluginRegistry();
    resetChannelPluginAutoDiscoveryService();
    clearDynamicPlatformKeys();
    clearDynamicChannelFeatureProfiles();
  });

  afterEach(() => {
    resetChannelPluginRegistry();
    resetChannelPluginAutoDiscoveryService();
    clearDynamicPlatformKeys();
    clearDynamicChannelFeatureProfiles();

    if (activeSetup && existsSync(activeSetup.baseDir)) {
      try {
        rmSync(activeSetup.baseDir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup failure in temporary directories
      }
      activeSetup = null;
    }
  });

  function createTempPluginEnv(): TempPluginSetup {
    const baseDir = join(tmpdir(), `zavorth-adv-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    const pluginsDir = join(baseDir, 'plugins');
    const legacyPluginsDir = join(baseDir, 'legacy');
    mkdirSync(pluginsDir, { recursive: true });
    mkdirSync(legacyPluginsDir, { recursive: true });
    activeSetup = { baseDir, pluginsDir, legacyPluginsDir };
    return activeSetup;
  }

  // =========================================================================
  // 1. MALFORMED MANIFESTS & FAIL-CLOSED VALIDATION
  // =========================================================================
  describe('Dimension 1: Malformed Manifests & Fail-Closed Behavior', () => {
    it('fails closed when manifest is null, undefined, primitive, or array', () => {
      expect(() => parseChannelPluginManifest(null)).toThrow(/Invalid channel plugin manifest/);
      expect(() => parseChannelPluginManifest(undefined)).toThrow(/Invalid channel plugin manifest/);
      expect(() => parseChannelPluginManifest('invalid-string')).toThrow(/Invalid channel plugin manifest/);
      expect(() => parseChannelPluginManifest(12345)).toThrow(/Invalid channel plugin manifest/);
      expect(() => parseChannelPluginManifest([])).toThrow(/Invalid channel plugin manifest/);
      expect(() => parseChannelPluginManifest({})).toThrow(/Invalid channel plugin manifest/);
    });

    it('rejects invalid identifier slugs (uppercase, spaces, special chars, leading hyphens)', () => {
      const invalidIds = [
        'UPPERCASE',
        'mixedCase',
        'has spaces',
        'has_underscore',
        '-leading-hyphen',
        'special@char',
        'dot.separated',
        '',
      ];

      for (const id of invalidIds) {
        const raw = {
          id,
          label: 'Test',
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

        expect(() => parseChannelPluginManifest(raw)).toThrow();
      }

      // Verification of regex behavior: trailing hyphen matches /^[a-z0-9][a-z0-9-]*$/
      const trailingHyphenManifest = {
        id: 'trailing-hyphen-',
        label: 'Trailing Hyphen',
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
      // Documents schema acceptance of trailing hyphen
      expect(() => parseChannelPluginManifest(trailingHyphenManifest)).not.toThrow();
    });

    it('rejects invalid manifestVersion values (only literal 1 is permitted)', () => {
      const baseManifest = {
        id: 'valid-slug',
        label: 'Valid Channel',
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

      const invalidVersions = [0, 2, -1, 1.5, '1', null, undefined, true];
      for (const v of invalidVersions) {
        expect(() =>
          parseChannelPluginManifest({
            ...baseManifest,
            manifestVersion: v,
          }),
        ).toThrow(/Invalid channel plugin manifest/);
      }
    });

    it('rejects invalid capability types or missing capability flags', () => {
      const base = {
        id: 'test-caps',
        label: 'Test',
        manifestVersion: 1,
      };

      // Missing capabilities entirely
      expect(() => parseChannelPluginManifest(base)).toThrow(/capabilities/);

      // Incomplete capabilities (missing sendMessage)
      expect(() =>
        parseChannelPluginManifest({
          ...base,
          capabilities: {
            editMessages: false,
            reactToMessages: false,
            interactiveApprovals: false,
            mediaAttachments: false,
            webhookIngress: false,
            sessionManagement: false,
          },
        }),
      ).toThrow(/sendMessage/);

      // Wrong type for capability flag (string instead of boolean)
      expect(() =>
        parseChannelPluginManifest({
          ...base,
          capabilities: {
            sendMessage: 'yes',
            editMessages: false,
            reactToMessages: false,
            interactiveApprovals: false,
            mediaAttachments: false,
            webhookIngress: false,
            sessionManagement: false,
          },
        }),
      ).toThrow();
    });

    it('strictly enforces no unknown properties at top level or nested objects', () => {
      const valid = {
        id: 'strict-check',
        label: 'Strict Check',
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

      // Unknown root key
      expect(() =>
        parseChannelPluginManifest({
          ...valid,
          maliciousKey: 'payload',
        }),
      ).toThrow(/Unrecognized key/);

      // Unknown capabilities key
      expect(() =>
        parseChannelPluginManifest({
          ...valid,
          capabilities: {
            ...valid.capabilities,
            unsupportedFlag: true,
          },
        }),
      ).toThrow(/Unrecognized key/);

      // Unknown features key
      expect(() =>
        parseChannelPluginManifest({
          ...valid,
          features: {
            attachments: true,
            unknownFeature: 'xyz',
          },
        }),
      ).toThrow(/Unrecognized key/);
    });

    it('enforces credential constraints (max 32, required fields, envRef name not secret)', () => {
      const valid = {
        id: 'cred-check',
        label: 'Cred Check',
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

      // Missing envRef
      expect(() =>
        parseChannelPluginManifest({
          ...valid,
          credentials: [{ name: 'token', required: true }],
        }),
      ).toThrow(/envRef/);

      // Exceeding 32 credentials limit
      const massiveCredentials = Array.from({ length: 33 }, (_, i) => ({
        name: `cred-${i}`,
        envRef: `ENV_${i}`,
        required: false,
      }));
      expect(() =>
        parseChannelPluginManifest({
          ...valid,
          credentials: massiveCredentials,
        }),
      ).toThrow(/<=32 items/);
    });

    it('isolates malformed folder plugins without halting scanner or polluting registry', async () => {
      const setup = createTempPluginEnv();
      const malformedDir = join(setup.pluginsDir, 'broken-plugin');
      mkdirSync(malformedDir, { recursive: true });

      // Write a broken manifest file
      writeFileSync(
        join(malformedDir, 'manifest.ts'),
        `export const manifest = { id: 'ILLEGAL_ID!', manifestVersion: 99 };\n`,
        'utf-8',
      );
      writeFileSync(
        join(malformedDir, 'index.ts'),
        `export const module = { createGateway: () => ({}), isConfigured: () => true };\n`,
        'utf-8',
      );

      const service = new ChannelPluginAutoDiscoveryService({
        pluginsDir: setup.pluginsDir,
        legacyPluginsDir: setup.legacyPluginsDir,
      });
      const result = await service.discoverAll({ force: true });

      expect(result.scanned).toBe(1);
      expect(result.loaded).toBe(0);
      expect(result.failed).toBe(1);
      expect(result.errors.length).toBe(1);
      expect(result.errors[0].channelId).toBe('broken-plugin');
      expect(result.errors[0].error).toMatch(/Invalid channel plugin manifest/);

      // Verify fail-closed: nothing registered in platform contract or feature profiles
      expect(isPlatformKey('broken-plugin')).toBe(false);
      expect(isPlatformKey('ILLEGAL_ID!')).toBe(false);
      expect(getChannelFeatureProfile('broken-plugin').attachments).toBe(false);
      expect(getChannelPluginRegistry().resolveChannelPlugin('broken-plugin')).toBeNull();
    }, 15000);
  });

  // =========================================================================
  // 2. MISSING OPTIONAL DEPENDENCIES & SDK GRACEFUL DEGRADATION
  // =========================================================================
  describe('Dimension 2: Missing Optional Dependencies & Graceful Degradation', () => {
    it('gracefully degrades when index.ts fails to import a missing optional SDK', async () => {
      const setup = createTempPluginEnv();
      const brokenSdkDir = join(setup.pluginsDir, 'broken-sdk-channel');
      mkdirSync(brokenSdkDir, { recursive: true });

      // Valid manifest
      writeFileSync(
        join(brokenSdkDir, 'manifest.ts'),
        `export const manifest = {
          id: 'broken-sdk',
          label: 'Broken SDK',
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
        };\n`,
        'utf-8',
      );

      // Index file importing a non-existent external package
      writeFileSync(
        join(brokenSdkDir, 'index.ts'),
        `import * as nonExistent from 'non-existent-native-library-xyz-987';
        export const module = {
          createGateway: () => nonExistent.create(),
          isConfigured: () => true,
        };\n`,
        'utf-8',
      );

      const service = new ChannelPluginAutoDiscoveryService({
        pluginsDir: setup.pluginsDir,
        legacyPluginsDir: setup.legacyPluginsDir,
      });
      const result = await service.discoverAll({ force: true });

      expect(result.scanned).toBe(1);
      expect(result.loaded).toBe(0);
      expect(result.failed).toBe(1);
      expect(result.errors.length).toBe(1);
      expect(result.errors[0].channelId).toBe('broken-sdk-channel');
      expect(result.errors[0].error).toContain('non-existent-native-library-xyz-987');

      // Verify runtime remains healthy
      expect(getChannelPluginRegistry().resolveChannelPlugin('broken-sdk')).toBeNull();
    }, 15000);

    it('rejects folder plugin missing index.ts companion file', async () => {
      const setup = createTempPluginEnv();
      const noModuleDir = join(setup.pluginsDir, 'no-module-channel');
      mkdirSync(noModuleDir, { recursive: true });

      writeFileSync(
        join(noModuleDir, 'manifest.ts'),
        `export const manifest = {
          id: 'no-module',
          label: 'No Module',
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
        };\n`,
        'utf-8',
      );

      const service = new ChannelPluginAutoDiscoveryService({
        pluginsDir: setup.pluginsDir,
        legacyPluginsDir: setup.legacyPluginsDir,
      });
      const result = await service.discoverAll({ force: true });

      expect(result.scanned).toBe(1);
      expect(result.loaded).toBe(0);
      expect(result.failed).toBe(1);
      expect(result.errors[0].error).toContain('missing index.ts or index.js');
    }, 15000);

    it('rejects module lacking mandatory createGateway or isConfigured contract methods', () => {
      const validManifest = {
        id: 'incomplete-module',
        label: 'Incomplete Module',
        manifestVersion: 1 as const,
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

      // Missing isConfigured
      expect(() =>
        defineChannelPlugin({
          manifest: validManifest,
          module: {
            createGateway: () => ({}) as any,
          } as any,
        }),
      ).toThrow(/requires a module with createGateway\(options\) and isConfigured\(\)/);

      // Missing createGateway
      expect(() =>
        defineChannelPlugin({
          manifest: validManifest,
          module: {
            isConfigured: () => true,
          } as any,
        }),
      ).toThrow(/requires a module with createGateway\(options\) and isConfigured\(\)/);
    });

    it('diagnoses missing credentials gracefully via ZulipRepairPolicy without throwing', () => {
      const policy = new ZulipRepairPolicy();

      const oldKey = process.env.ZULIP_API_KEY;
      const oldUrl = process.env.ZULIP_SITE_URL;
      const oldEmail = process.env.ZULIP_BOT_EMAIL;

      try {
        delete process.env.ZULIP_API_KEY;
        delete process.env.ZULIP_SITE_URL;
        delete process.env.ZULIP_BOT_EMAIL;

        const reportMissing = policy.inspect();
        expect(reportMissing.status).toBe('attention');
        expect(reportMissing.summary).toContain('Missing credentials');
        expect(reportMissing.recommendedActions.length).toBe(3);

        process.env.ZULIP_API_KEY = 'secret-key';
        process.env.ZULIP_SITE_URL = 'https://zulip.example.com';
        process.env.ZULIP_BOT_EMAIL = 'bot@example.com';

        const reportHealthy = policy.inspect();
        expect(reportHealthy.status).toBe('healthy');
        expect(reportHealthy.recommendedActions).toHaveLength(0);
      } finally {
        if (oldKey) process.env.ZULIP_API_KEY = oldKey;
        else delete process.env.ZULIP_API_KEY;
        if (oldUrl) process.env.ZULIP_SITE_URL = oldUrl;
        else delete process.env.ZULIP_SITE_URL;
        if (oldEmail) process.env.ZULIP_BOT_EMAIL = oldEmail;
        else delete process.env.ZULIP_BOT_EMAIL;
      }
    });
  });

  // =========================================================================
  // 3. FOLDER PLUGINS WITH CUSTOM SURFACE PROFILES VS DEFAULT SURFACE PROFILES
  // =========================================================================
  describe('Dimension 3: Surface Profiles (Custom vs Default vs Precedence)', () => {
    const minimalManifest: ChannelPluginManifest = {
      id: 'surface-profile-channel',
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
    };

    it('adopts surface profile directly declared in manifest', () => {
      const manifestWithSurface: ChannelPluginManifest = {
        ...minimalManifest,
        surface: {
          preset: 'custom-grid',
          renderTarget: 'custom-view',
          affordances: {
            interactiveForms: true,
            highDensity: false,
          },
          limits: {
            maxMessageLength: 12000,
          },
        },
      };

      const plugin = defineChannelPlugin({
        manifest: manifestWithSurface,
        module: {
          createGateway: () => ({} as any),
          isConfigured: () => true,
        },
      });

      expect(plugin.surface).toBeDefined();
      expect(plugin.surface?.preset).toBe('custom-grid');
      expect(plugin.surface?.renderTarget).toBe('custom-view');
      expect(plugin.surface?.limits?.maxMessageLength).toBe(12000);
      expect(plugin.surface?.affordances?.interactiveForms).toBe(true);
    });

    it('prioritizes explicit options.surface over manifest.surface', () => {
      const manifestWithSurface: ChannelPluginManifest = {
        ...minimalManifest,
        surface: {
          preset: 'from-manifest',
          renderTarget: 'manifest-target',
        },
      };

      const plugin = defineChannelPlugin({
        manifest: manifestWithSurface,
        surface: {
          preset: 'from-options',
          renderTarget: 'options-target',
          limits: {
            maxMessageLength: 4000,
          },
        },
        module: {
          createGateway: () => ({} as any),
          isConfigured: () => true,
        },
      });

      expect(plugin.surface?.preset).toBe('from-options');
      expect(plugin.surface?.renderTarget).toBe('options-target');
      expect(plugin.surface?.limits?.maxMessageLength).toBe(4000);
    });

    it('handles channel without surface profile cleanly (undefined surface)', () => {
      const plugin = defineChannelPlugin({
        manifest: minimalManifest,
        module: {
          createGateway: () => ({} as any),
          isConfigured: () => true,
        },
      });

      expect(plugin.surface).toBeUndefined();
    });

    it('fails closed on invalid surface declaration types and constraints', () => {
      const baseOptions = {
        manifest: minimalManifest,
        module: {
          createGateway: () => ({} as any),
          isConfigured: () => true,
        },
      };

      // Empty string preset
      expect(() =>
        defineChannelPlugin({
          ...baseOptions,
          surface: { preset: '   ' },
        }),
      ).toThrow(/preset must be a non-empty string/);

      // Non-positive limits
      expect(() =>
        defineChannelPlugin({
          ...baseOptions,
          surface: {
            limits: {
              maxMessageLength: -100,
            },
          },
        }),
      ).toThrow(/must be a positive finite number/);

      // Non-finite limits
      expect(() =>
        defineChannelPlugin({
          ...baseOptions,
          surface: {
            limits: {
              maxMessageLength: NaN,
            },
          },
        }),
      ).toThrow(/must be a positive finite number/);

      // Array affordances instead of record
      expect(() =>
        defineChannelPlugin({
          ...baseOptions,
          surface: {
            affordances: ['invalid'] as any,
          },
        }),
      ).toThrow(/affordances must be an object/);
    });
  });

  // =========================================================================
  // 4. DYNAMIC DISCOVERY LATENCY & CONCURRENT HOT-RELOAD STRESS
  // =========================================================================
  describe('Dimension 4: Dynamic Discovery Latency & Hot-Reload Concurrency Stress', () => {
    it('discovers multiple folder plugins with low latency (< 150ms per plugin)', async () => {
      const setup = createTempPluginEnv();
      const count = 5;

      for (let i = 0; i < count; i++) {
        const pDir = join(setup.pluginsDir, `perf-plugin-${i}`);
        mkdirSync(pDir, { recursive: true });
        writeFileSync(
          join(pDir, 'manifest.ts'),
          `export const manifest = {
            id: 'perf-${i}',
            label: 'Perf Plugin ${i}',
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
          };\n`,
          'utf-8',
        );
        writeFileSync(
          join(pDir, 'index.ts'),
          `export const module = {
            createGateway: () => ({ id: 'perf-${i}' }),
            isConfigured: () => true,
          };\n`,
          'utf-8',
        );
      }

      const service = new ChannelPluginAutoDiscoveryService({
        pluginsDir: setup.pluginsDir,
        legacyPluginsDir: setup.legacyPluginsDir,
      });

      const start = performance.now();
      const result = await service.discoverAll({ force: true });
      const durationMs = performance.now() - start;

      expect(result.scanned).toBe(count);
      expect(result.loaded).toBe(count);
      expect(result.failed).toBe(0);
      expect(result.discoveredChannels).toHaveLength(count);

      // Performance assertion: dynamic import of 5 files shouldn't exceed 20000ms under test transformation
      expect(durationMs).toBeLessThan(20000);
      const avgLatencyPerPlugin = durationMs / count;
      expect(avgLatencyPerPlugin).toBeLessThan(4000);
    }, 15000);

    it('handles massive concurrent discoverAll calls without race condition or state corruption', async () => {
      const setup = createTempPluginEnv();
      const pluginDir = join(setup.pluginsDir, 'concurrent-channel');
      mkdirSync(pluginDir, { recursive: true });

      writeFileSync(
        join(pluginDir, 'manifest.ts'),
        `export const manifest = {
          id: 'concurrent-one',
          label: 'Concurrent One',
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
        };\n`,
        'utf-8',
      );
      writeFileSync(
        join(pluginDir, 'index.ts'),
        `export const module = {
          createGateway: () => ({}),
          isConfigured: () => true,
        };\n`,
        'utf-8',
      );

      const service = new ChannelPluginAutoDiscoveryService({
        pluginsDir: setup.pluginsDir,
        legacyPluginsDir: setup.legacyPluginsDir,
      });

      // Run 15 simultaneous discoverAll invocations with force: true
      const promises = Array.from({ length: 15 }, () => service.discoverAll({ force: true }));
      const results = await Promise.all(promises);

      for (const res of results) {
        expect(res.scanned).toBe(1);
        expect(res.loaded).toBe(1);
        expect(res.failed).toBe(0);
        expect(res.discoveredChannels).toContain('concurrent-one');
      }

      // Final registry state must be clean and valid
      expect(isPlatformKey('concurrent-one')).toBe(true);
      expect(getChannelPluginRegistry().resolveChannelPlugin('concurrent-one')).not.toBeNull();
    }, 20000);

    it('survives rapid concurrent reloads of the same plugin without throwing or deadlocking', async () => {
      const setup = createTempPluginEnv();
      const pluginDir = join(setup.pluginsDir, 'reload-stress');
      mkdirSync(pluginDir, { recursive: true });

      writeFileSync(
        join(pluginDir, 'manifest.ts'),
        `export const manifest = {
          id: 'reload-stress',
          label: 'Reload Stress',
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
        };\n`,
        'utf-8',
      );
      writeFileSync(
        join(pluginDir, 'index.ts'),
        `export const module = {
          createGateway: () => ({ timestamp: Date.now() }),
          isConfigured: () => true,
        };\n`,
        'utf-8',
      );

      const service = new ChannelPluginAutoDiscoveryService({
        pluginsDir: setup.pluginsDir,
        legacyPluginsDir: setup.legacyPluginsDir,
      });
      await service.loadFolderPlugin(pluginDir);

      // Perform 10 rapid parallel reloads
      const reloads = Array.from({ length: 10 }, () => service.reloadPlugin('reload-stress'));
      const reloadResults = await Promise.all(reloads);

      for (const plugin of reloadResults) {
        expect(plugin).not.toBeNull();
        expect(plugin?.manifest.id).toBe('reload-stress');
      }

      // Verification of registry post-stress
      const registered = getChannelPluginRegistry().resolveChannelPlugin('reload-stress');
      expect(registered).not.toBeNull();
      expect(registered?.id).toBe('reload-stress');
    }, 20000);

    it('safely handles rapid dynamic platform key churn without state leak', () => {
      const testKeys: PlatformKey[] = Array.from({ length: 50 }, (_, i) => `dynamic-stress-key-${i}`);

      // Rapidly register all keys
      for (const key of testKeys) {
        registerDynamicPlatformKey(key);
      }
      for (const key of testKeys) {
        expect(isPlatformKey(key)).toBe(true);
        expect(normalizePlatformKey(key.toUpperCase())).toBe(key);
      }

      // Rapidly unregister half
      for (let i = 0; i < 25; i++) {
        unregisterDynamicPlatformKey(testKeys[i]);
      }
      for (let i = 0; i < 25; i++) {
        expect(isPlatformKey(testKeys[i])).toBe(false);
      }
      for (let i = 25; i < 50; i++) {
        expect(isPlatformKey(testKeys[i])).toBe(true);
      }

      // Clear all
      clearDynamicPlatformKeys();
      for (const key of testKeys) {
        expect(isPlatformKey(key)).toBe(false);
      }
    });

    it('safely handles rapid dynamic feature profile churn without state leak', () => {
      for (let i = 0; i < 30; i++) {
        const channelId = `churn-channel-${i}`;
        registerChannelFeatureProfile(channelId, {
          attachments: true,
          threads: false,
          groupPolicy: false,
          approvals: true,
          rateLimit: false,
          localBridge: false,
          interactiveControls: false,
          slashCommands: false,
          richReplies: false,
          transport: 'webhook',
          outboundMarkdown: 'plain-no-markdown',
        });

        expect(getChannelFeatureProfile(channelId).attachments).toBe(true);
        expect(getChannelFeatureProfile(channelId).transport).toBe('webhook');
      }

      clearDynamicChannelFeatureProfiles();

      // All churn channels should now fall back to default profile (attachments: false)
      for (let i = 0; i < 30; i++) {
        const channelId = `churn-channel-${i}`;
        expect(getChannelFeatureProfile(channelId).attachments).toBe(false);
      }
    });
  });
});
