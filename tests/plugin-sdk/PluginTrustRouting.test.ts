import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { ZavorthPluginManifest } from '../../src/contracts/core/PluginManifestContract.js';
import { ZAVORTH_PLUGIN_OS_API_VERSION } from '../../src/contracts/core/PluginManifestContract.js';
import type {
  ZavorthDiscoveredPlugin,
  ZavorthPluginCapabilityHandler,
} from '../../src/contracts/core/PluginRuntimeContract.js';
import {
  PluginSandboxBrokerService,
  type BrokerActivateOptions,
  type BrokerActivationResult,
} from '../../src/domain/ecosystem/plugin-sdk/sandboxBroker.js';
import { PluginLoadService } from '../../src/domain/ecosystem/application/PluginLoadService.js';

jest.setTimeout(30000);

const FIXTURES = path.join(__dirname, '..', 'domain', 'ecosystem', 'plugin-sdk', 'fixtures', 'broker');

const echoHandler: ZavorthPluginCapabilityHandler = async (request) => ({ output: request.input });

function routeManifest(id: string, overrides: Partial<ZavorthPluginManifest> = {}): ZavorthPluginManifest {
  return {
    schemaVersion: ZAVORTH_PLUGIN_OS_API_VERSION,
    id,
    label: 'Trust Route Fixture',
    version: '1.0.0',
    moduleKind: 'tool',
    summary: 'Fixture plugin for trust routing.',
    description: 'Binds demo capabilities through the plugin load path.',
    tags: ['tool'],
    source: {
      kind: 'local',
      locator: `local://${id}`,
      digest: null,
      trusted: true,
    },
    compatibility: {
      zavorthVersion: '>=1.1.0',
      pluginApiVersion: ZAVORTH_PLUGIN_OS_API_VERSION,
    },
    capabilities: [
      {
        id: 'demo.echo',
        intent: 'echo',
        label: 'Echo',
        summary: 'Echoes input text.',
        artifactKinds: [],
        command: { name: 'echo', aliases: [], usage: '<text>' },
      },
      {
        id: 'demo.read',
        intent: 'read',
        label: 'Read',
        summary: 'Reads a file from disk.',
        artifactKinds: [],
        command: { name: 'read', aliases: [], usage: '<path>' },
      },
    ],
    permissions: [],
    entrypoint: {
      module: './index.js',
      exportName: 'register',
      runtime: 'node',
    },
    lifecycle: {
      actions: ['install', 'enable', 'disable', 'uninstall', 'invoke', 'doctor', 'upgrade'],
      defaultAction: 'invoke',
    },
    policy: {
      defaultTrust: 'trusted',
      requiresApproval: false,
      allowNetworkByDefault: false,
      allowFilesystemWriteByDefault: false,
      allowProcessSpawnByDefault: false,
      sandboxProfile: 'restricted',
    },
    artifactKinds: [],
    receiptKinds: [],
    ...overrides,
  };
}

function discovered(manifest: ZavorthPluginManifest, packageDir: string): ZavorthDiscoveredPlugin {
  return {
    pluginId: manifest.id,
    sourceKind: 'bundled',
    sourceRoot: packageDir,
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
      sourceLocator: `bundled://${manifest.id}`,
    },
    loadEligible: true,
    selected: true,
    findings: [],
  };
}

function fakeBroker(
  activateImpl?: (options: BrokerActivateOptions) => Promise<BrokerActivationResult>,
) {
  const start = jest.fn(async (_options: unknown) => undefined);
  const activate = jest.fn(async (options: BrokerActivateOptions): Promise<BrokerActivationResult> => {
    if (activateImpl) {
      return activateImpl(options);
    }
    return { exportName: 'register', kind: 'registered', handlerRef: null };
  });
  const isRunning = jest.fn(() => false);
  const stop = jest.fn(async () => undefined);
  const invoke = jest.fn(async () => null);
  const dispose = jest.fn(async () => undefined);
  const service = {
    start,
    activate,
    isRunning,
    stop,
    invoke,
    dispose,
  } as unknown as PluginSandboxBrokerService;
  return { service, start, activate, isRunning, stop, invoke, dispose };
}

function bindEchoFromFakeActivate(options: BrokerActivateOptions): Promise<BrokerActivationResult> {
  const ctx = options.ctx as unknown as {
    bindCapability: (id: string, handler: ZavorthPluginCapabilityHandler) => void;
  };
  ctx.bindCapability('demo.echo', echoHandler);
  ctx.bindCapability('demo.read', echoHandler);
  return Promise.resolve({ exportName: 'register', kind: 'registered', handlerRef: null });
}

function tmpStateDir(label: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), `zv-trust-${label}-`));
}

describe('plugin trust routing', () => {
  it('loads first_party manifests in-process through the import seam', async () => {
    const broker = fakeBroker();
    const importModule = jest.fn(async () => ({
      register: (ctx: {
        bindCapability: (id: string, handler: ZavorthPluginCapabilityHandler) => void;
      }) => {
        ctx.bindCapability('demo.echo', echoHandler);
        ctx.bindCapability('demo.read', echoHandler);
      },
    }));
    const service = new PluginLoadService({
      importModule,
      broker: broker.service,
      existsSync: () => true,
    });

    const result = await service.loadOne(
      discovered(
        routeManifest('first-party-plugin', { trust: 'first_party' }),
        '/tmp/plugins/first-party-plugin',
      ),
      { approved: true },
    );

    expect(result.status).toBe('loaded');
    expect(result.exportName).toBe('register');
    expect(importModule).toHaveBeenCalledTimes(1);
    expect(broker.start).not.toHaveBeenCalled();
    expect(broker.activate).not.toHaveBeenCalled();
    expect(service.getCapabilityHandler('first-party-plugin', 'demo.echo')).not.toBeNull();
    service.dispose();
  });

  it('routes manifests without trust through the broker and never imports in-process', async () => {
    const broker = fakeBroker(bindEchoFromFakeActivate);
    const importModule = jest.fn(async () => ({ register: () => undefined }));
    const service = new PluginLoadService({
      importModule,
      broker: broker.service,
      existsSync: () => true,
    });

    const result = await service.loadOne(
      discovered(routeManifest('third-party-plugin'), '/tmp/plugins/third-party-plugin'),
      { approved: true },
    );

    expect(result.status).toBe('loaded');
    expect(result.exportName).toBe('register');
    expect(importModule).not.toHaveBeenCalled();
    expect(broker.start).toHaveBeenCalledTimes(1);
    expect(broker.start).toHaveBeenCalledWith(
      expect.objectContaining({
        pluginId: 'third-party-plugin',
        entryPath: expect.stringContaining('index.js'),
        rootDir: '/tmp/plugins/third-party-plugin',
      }),
    );
    expect(broker.activate).toHaveBeenCalledTimes(1);
    const activateOptions = broker.activate.mock.calls[0][0] as BrokerActivateOptions;
    expect(activateOptions.exportCandidates).toEqual([
      'register',
      'createZavorthModule',
      'default',
    ]);
    expect(activateOptions.workspacePath).toEqual(expect.any(String));
    expect(service.getCapabilityHandler('third-party-plugin', 'demo.echo')).not.toBeNull();
    service.dispose();
  });

  it('routes explicit third_party manifests through the broker as well', async () => {
    const broker = fakeBroker(bindEchoFromFakeActivate);
    const importModule = jest.fn(async () => ({ register: () => undefined }));
    const service = new PluginLoadService({
      importModule,
      broker: broker.service,
      existsSync: () => true,
    });

    const result = await service.loadOne(
      discovered(
        routeManifest('explicit-third-plugin', { trust: 'third_party' }),
        '/tmp/plugins/explicit-third-plugin',
      ),
      { approved: true },
    );

    expect(result.status).toBe('loaded');
    expect(importModule).not.toHaveBeenCalled();
    expect(broker.start).toHaveBeenCalledTimes(1);
    expect(broker.activate).toHaveBeenCalledTimes(1);
    service.dispose();
  });

  it('round-trips capability invocations across the sandbox worker', async () => {
    const broker = new PluginSandboxBrokerService({
      stateDir: tmpStateDir('state'),
      quarantineThreshold: 10,
    });
    const service = new PluginLoadService({ broker });
    const manifest = routeManifest('trust-echo', {
      entrypoint: { module: './trust-route.mjs', exportName: 'register', runtime: 'node' },
    });

    const result = await service.loadOne(discovered(manifest, FIXTURES), { approved: true });
    expect(result.status).toBe('loaded');
    expect(result.capabilities).toEqual(expect.arrayContaining(['demo.echo', 'demo.read']));

    const handler = service.getCapabilityHandler('trust-echo', 'demo.echo');
    expect(handler).toEqual(expect.any(Function));
    const output = handler
      ? await handler({
        pluginId: 'trust-echo',
        capabilityId: 'demo.echo',
        input: { text: 'round-trip' },
        requestedBy: null,
      })
      : null;
    expect(output).toEqual({ output: { echoed: 'round-trip' } });

    service.dispose();
    await broker.dispose();
  });

  it('denies raw filesystem access from a brokered plugin and records a receipt', async () => {
    const broker = new PluginSandboxBrokerService({
      stateDir: tmpStateDir('state'),
      quarantineThreshold: 10,
    });
    const service = new PluginLoadService({ broker });
    const manifest = routeManifest('trust-read', {
      entrypoint: { module: './trust-route.mjs', exportName: 'register', runtime: 'node' },
    });

    const result = await service.loadOne(discovered(manifest, FIXTURES), { approved: true });
    expect(result.status).toBe('loaded');

    const handler = service.getCapabilityHandler('trust-read', 'demo.read');
    expect(handler).toEqual(expect.any(Function));
    const output = handler
      ? await handler({
        pluginId: 'trust-read',
        capabilityId: 'demo.read',
        input: {},
        requestedBy: null,
      })
      : null;
    expect(String(output?.output)).toMatch(/^denied:/);

    const receipts = broker.getReceipts('trust-read');
    expect(receipts.map((receipt) => receipt.op)).toContain('fs.read');
    expect(receipts.every((receipt) => receipt.decision === 'deny')).toBe(true);

    service.dispose();
    await broker.dispose();
  });
});
