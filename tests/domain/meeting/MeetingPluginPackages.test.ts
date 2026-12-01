import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, expect, it } from '@jest/globals';
import type { ZavorthPluginManifest } from '../../../src/contracts/core/PluginManifestContract.js';
import type {
  ZavorthDiscoveredPlugin,
  ZavorthPluginSpecializedBinding,
} from '../../../src/contracts/core/PluginRuntimeContract.js';
import { PluginLoadService } from '../../../src/domain/ecosystem/application/PluginLoadService.js';
import { PluginRegistryService } from '../../../src/domain/ecosystem/application/PluginRegistryService.js';
import type {
  MeetingBrowserContext,
  MeetingBrowserDriver,
  MeetingBrowserPage,
  MeetingBrowserProbe,
} from '../../../src/domain/meeting/MeetingBrowserDriver.js';
import { createPluginOsMeetingTransport } from '../../../src/domain/meeting/PluginOsMeetingTransport.js';
import {
  getSharedMeetingRuntime,
  registerMeetingPlugin,
  type MeetingPluginRegistrationContext,
} from '../../../src/domain/meeting/PluginMeetingAdapterHost.js';

const PROJECT_ROOT = path.resolve(__dirname, '../../../');
const PLUGINS_ROOT = path.join(PROJECT_ROOT, 'plugins');
const requireFromTest = createRequire(__filename);
const PROVIDERS = [
  { id: 'google-meet', capabilityId: 'meeting.google-meet.runtime', hosts: ['meet.google.com'] },
  { id: 'zoom-meetings', capabilityId: 'meeting.zoom-meetings.runtime', hosts: ['zoom.us', 'zoom.com'] },
  { id: 'teams-meetings', capabilityId: 'meeting.teams-meetings.runtime', hosts: ['teams.microsoft.com', 'teams.live.com'] },
  { id: 'slack-huddles', capabilityId: 'meeting.slack-huddles.runtime', hosts: ['slack.com'] },
] as const;

function manifestFor(providerId: string): ZavorthPluginManifest {
  return JSON.parse(
    fs.readFileSync(path.join(PLUGINS_ROOT, providerId, 'manifest.json'), 'utf8'),
  ) as ZavorthPluginManifest;
}

let capabilityPageSequence = 0;

class CapabilityBrowserPage implements MeetingBrowserPage {
  readonly targetId = `capability-${++capabilityPageSequence}`;
  private currentUrl = 'about:blank';
  private closed = false;
  private captionSink: ((payload: unknown) => void) | undefined;

  async addInitScript(): Promise<void> {}

  async exposeFunction(name: string, callback: (payload: unknown) => void): Promise<void> {
    if (name === '__zavorthMeetingCaptionSink') this.captionSink = callback;
  }

  async goto(url: string): Promise<void> {
    this.currentUrl = url;
  }

  async evaluate<T>(source: string): Promise<T> {
    if (source.includes('__zavorthMeetingLifecycle')) {
      return {
        url: this.currentUrl,
        title: 'Provider meeting',
        inCall: true,
        meetingEnded: false,
        loginRequired: false,
        lobbyWaiting: false,
        captioning: true,
        joinRequested: true,
        microphonePermission: 'granted',
        notes: [],
      } as T;
    }
    if (source.includes('leaveRequested')) return { leaveRequested: true } as T;
    if (source.includes('__zavorthMeetingCaptions')) return { recent: [], errors: [] } as T;
    throw new Error('Unexpected capability browser evaluation.');
  }

  async grantMicrophone(): Promise<void> {}

  emitCaption(sessionId: string): void {
    this.captionSink?.({ sessionId, lineId: 'capability-caption', text: 'Natural-language caption' });
  }

  url(): string {
    return this.currentUrl;
  }

  isClosed(): boolean {
    return this.closed;
  }

  async close(): Promise<void> {
    this.closed = true;
  }
}

class CapabilityBrowserContext implements MeetingBrowserContext {
  readonly pages: CapabilityBrowserPage[] = [];

  async newPage(): Promise<CapabilityBrowserPage> {
    const page = new CapabilityBrowserPage();
    this.pages.push(page);
    return page;
  }

  async close(): Promise<void> {}
}

class CapabilityBrowserDriver implements MeetingBrowserDriver {
  readonly contexts: CapabilityBrowserContext[] = [];

  async probe(): Promise<MeetingBrowserProbe> {
    return { available: true, engine: 'playwright-chromium', message: 'Capability browser is ready.' };
  }

  async openPersistentContext(): Promise<CapabilityBrowserContext> {
    const context = new CapabilityBrowserContext();
    this.contexts.push(context);
    return context;
  }
}

function discoveredFor(providerId: string): ZavorthDiscoveredPlugin {
  const packageDir = path.join(PLUGINS_ROOT, providerId);
  const manifest = manifestFor(providerId);
  return {
    pluginId: providerId,
    sourceKind: 'bundled',
    sourceRoot: PLUGINS_ROOT,
    packageDir,
    manifestPath: path.join(packageDir, 'manifest.json'),
    manifestFilename: 'manifest.json',
    manifest,
    validation: { ok: true, findings: [] },
    compatibility: { ok: true, findings: [] },
    state: {
      runtimeState: 'enabled',
      trust: 'trusted',
      installed: true,
      enabled: true,
      installedRevision: manifest.version,
      sourceLocator: `bundled://${providerId}`,
    },
    loadEligible: true,
    selected: true,
    findings: [],
  };
}

describe('Meeting Plugin OS packages', () => {
  it('ships valid first-party manifests and curated entries for all four providers', () => {
    const registry = new PluginRegistryService();
    const curated = JSON.parse(
      fs.readFileSync(path.join(PROJECT_ROOT, 'config/plugin-marketplace-curated.json'), 'utf8'),
    ) as Array<Record<string, unknown>>;
    for (const provider of PROVIDERS) {
      const packageDir = path.join(PLUGINS_ROOT, provider.id);
      expect(fs.existsSync(path.join(packageDir, 'index.js'))).toBe(true);
      expect(fs.existsSync(path.join(packageDir, 'README.md'))).toBe(true);
      expect(registry.validateManifest(manifestFor(provider.id))).toEqual([]);
      expect(curated.find((entry) => entry.id === provider.id)).toMatchObject({
        moduleKind: 'voice',
        tier: 'first-party',
        source: `bundled://${provider.id}`,
      });
    }
  });

  it('includes the adapters, bootstrap catalog, and canonical runtime in the normal package', () => {
    const packageJson = JSON.parse(
      fs.readFileSync(path.join(PROJECT_ROOT, 'package.json'), 'utf8'),
    ) as { files: string[] };
    expect(packageJson.files).toEqual(expect.arrayContaining([
      'dist/',
      'plugins/',
      'config/plugin-marketplace-curated.json',
      'config/plugin-os-bootstrap.json',
    ]));
  });

  it('loads executable bindings for production transport and natural-language setup and lifecycle', async () => {
    const browserDriver = new CapabilityBrowserDriver();
    getSharedMeetingRuntime(PROJECT_ROOT, { browserDriver, sleep: async () => {} });
    const loader = new PluginLoadService({
      workspacePath: PROJECT_ROOT,
      importModule: async (modulePath: string) => requireFromTest(modulePath),
    });
    const bindings: Array<ZavorthPluginSpecializedBinding & { pluginId: string }> = [];
    for (const provider of PROVIDERS) {
      const result = await loader.loadOne(discoveredFor(provider.id), { approved: true });
      expect({ id: provider.id, status: result.status, findings: result.findings }).toEqual({
        id: provider.id,
        status: 'loaded',
        findings: [],
      });
      const specialized = loader.getSpecializedBindings(provider.id, 'meeting');
      expect(specialized).toHaveLength(1);
      expect(specialized[0]).toMatchObject({
        id: provider.id,
        capabilityId: provider.capabilityId,
        metadata: { hosts: provider.hosts },
      });
      expect(typeof specialized[0]?.handler).toBe('function');
      bindings.push({ ...specialized[0]!, pluginId: provider.id });
    }

    const transport = createPluginOsMeetingTransport({
      pluginOs: {
        ready: Promise.resolve(null),
        wireAdapters: { snapshot: () => ({ meetingAdapters: bindings }) },
      },
    });
    await expect(transport.isReady()).resolves.toBe(true);
    for (const provider of PROVIDERS) {
      const capability = loader.getCapabilityHandler(provider.id, provider.capabilityId);
      expect(typeof capability).toBe('function');
      const guidedSetup = await capability!({
        pluginId: provider.id,
        capabilityId: provider.capabilityId,
        input: { action: 'setup', setupAction: 'status', mode: 'transcribe' },
        requestedBy: 'natural-language-test',
      });
      expect(guidedSetup.output).toMatchObject({
        providerId: provider.id,
        installed: true,
        installationReady: expect.any(Boolean),
        userReady: false,
        checks: expect.arrayContaining([
          expect.objectContaining({ id: 'runtime', state: 'ready' }),
          expect.objectContaining({ id: 'login', state: 'unknown' }),
        ]),
      });
    }
    const googleCapability = loader.getCapabilityHandler('google-meet', 'meeting.google-meet.runtime')!;
    const invoke = async (input: Record<string, unknown>) => await googleCapability({
      pluginId: 'google-meet',
      capabilityId: 'meeting.google-meet.runtime',
      input,
      requestedBy: 'natural-language-lifecycle-test',
    });
    const joined = await invoke({
      action: 'join',
      url: 'https://meet.google.com/abc-defg-hij',
      transport: 'chrome',
      mode: 'transcribe',
      agentId: 'main',
    });
    const session = (joined.output as { session: { id: string } }).session;
    const page = browserDriver.contexts[0]?.pages[0];
    expect(session.id).toContain('google-meet:');
    page?.emitCaption(session.id);
    const status = await invoke({ action: 'status', sessionId: session.id });
    expect(status.output).toMatchObject({ found: true, session: { id: session.id, state: 'active' } });
    const transcript = await invoke({ action: 'transcript', sessionId: session.id, sinceIndex: 0 });
    expect(transcript.output).toMatchObject({
      found: true,
      lines: [{ text: 'Natural-language caption' }],
    });
    const left = await invoke({ action: 'leave', sessionId: session.id });
    expect(left.output).toMatchObject({ found: true, browserLeft: true, session: { state: 'ended' } });
    await transport.close();
    for (const provider of PROVIDERS) {
      for (const hook of loader.getHookBindings(provider.id)) {
        await hook.callback({ event: hook.event, context: {} });
      }
    }
    loader.dispose();
  });

  it('uses one shared canonical runtime for every provider in a workspace', async () => {
    const workspacePath = path.join(PROJECT_ROOT, 'shared-meeting-runtime-test');
    const contexts: MeetingPluginRegistrationContext[] = PROVIDERS.map((provider) => ({
      getWorkspacePath: () => workspacePath,
      getConfig: () => ({}),
      registerMeetingAdapter: () => {},
      registerHook: () => {},
    }));
    const runtimes = contexts.map((context, index) =>
      registerMeetingPlugin(context, PROVIDERS[index]!.id)
    );
    expect(new Set(runtimes).size).toBe(1);
    expect(getSharedMeetingRuntime(workspacePath)).toBe(runtimes[0]);
    await runtimes[0]!.close();
  });
});
