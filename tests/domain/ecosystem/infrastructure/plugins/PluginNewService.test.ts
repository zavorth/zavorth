import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const dynamicRequire = createRequire(__filename);

import { PluginNewService } from "../../../../../src/domain/ecosystem/infrastructure/plugins/PluginNewService.js";
import { PluginStateBridgeService } from "../../../../../src/domain/ecosystem/infrastructure/plugins/PluginStateBridgeService.js";
import { PluginRegistryService } from "../../../../../src/domain/ecosystem/infrastructure/plugins/PluginRegistryService.js";
import { ZAVORTH_PLUGIN_OS_API_VERSION } from '../../../../../src/contracts/PluginManifestContract.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('PluginNewService', () => {
  const tempRoots: string[] = [];

  afterEach(() => {
    for (const root of tempRoots.splice(0)) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('scaffolds minimal ping package and enables bridge on run=true', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-plugin-new-'));
    tempRoots.push(root);
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'tmp', version: '0.0.0' }), 'utf8');

    const bridge = new PluginStateBridgeService({ projectRoot: root });
    const service = new PluginNewService({
      stateBridge: bridge,
      devService: asPartial({
        run: async () => ({
          generatedAt: new Date().toISOString(),
          pluginPath: path.join(root, 'plugins', 'hello'),
          pluginId: 'hello',
          steps: [{ id: 'runtime-bootstrap', ok: true, summary: 'mock ok' }],
          nextCommands: [],
          formatText: () => 'mock',
        }),
      }),
    });

    const result = await service.run({
      root,
      id: 'hello',
      run: true,
    });

    expect(result.ok).toBe(true);
    expect(result.id).toBe('hello');
    const targetDir = path.join(root, 'plugins', 'hello');
    expect(fs.existsSync(path.join(targetDir, 'manifest.json'))).toBe(true);
    expect(fs.existsSync(path.join(targetDir, 'index.js'))).toBe(true);
    expect(fs.existsSync(path.join(targetDir, 'README.md'))).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(path.join(targetDir, 'manifest.json'), 'utf8'));
    expect(manifest.schemaVersion).toBe(ZAVORTH_PLUGIN_OS_API_VERSION);
    expect(manifest.capabilities.some((cap: { id: string }) => cap.id === 'main.ping')).toBe(true);
    expect(new PluginRegistryService().validateManifest(manifest)).toEqual([]);

    const indexSource = fs.readFileSync(path.join(targetDir, 'index.js'), 'utf8');
    expect(indexSource).toContain('main.ping');
    expect(indexSource).toContain('module.exports');

    const state = bridge.resolve('hello');
    expect(state.installed).toBe(true);
    expect(state.enabled).toBe(true);
    expect(state.trust).toBe('trusted');

    expect(result.nextUtterance).toMatch(/run plugin hello ping/i);
    expect(result.steps.some((step) => step.id === 'scaffold' && step.ok)).toBe(true);
    expect(result.steps.some((step) => step.id === 'install-enable' && step.ok)).toBe(true);
  });

  it('scaffolds without install when run=false', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-plugin-new-norun-'));
    tempRoots.push(root);
    const bridge = new PluginStateBridgeService({ projectRoot: root });
    const result = await new PluginNewService({ stateBridge: bridge }).run({
      root,
      id: 'solo',
      run: false,
    });
    expect(result.ok).toBe(true);
    expect(fs.existsSync(path.join(root, 'plugins', 'solo', 'index.js'))).toBe(true);
    expect(bridge.resolve('solo').installed).toBe(false);
  });

  it('scaffolds generic bridge that soft-fails without endpoint', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-plugin-new-bridge-'));
    tempRoots.push(root);
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'tmp', version: '0.0.0' }), 'utf8');

    const service = new PluginNewService({
      stateBridge: new PluginStateBridgeService({ projectRoot: root }),
      devService: asPartial({
        run: async () => ({
          generatedAt: new Date().toISOString(),
          pluginPath: path.join(root, 'plugins', 'my-bridge'),
          pluginId: 'my-bridge',
          steps: [{ id: 'runtime-bootstrap', ok: true, summary: 'mock ok' }],
          nextCommands: [],
          formatText: () => 'mock',
        }),
      }),
      testHarness: asPartial({
        run: async () => ({
          ok: true,
          pluginId: 'my-bridge',
          pluginPath: 'plugins/my-bridge',
          results: [
            { name: 'manifest-validates', ok: true, detail: 'ok' },
            { name: 'register-loads', ok: true, detail: 'ok' },
          ],
        }),
      }),
    });

    const result = await service.run({
      root,
      id: 'my-bridge',
      kind: 'bridge',
      enable: true,
      smoke: true,
    });

    expect(result.ok).toBe(true);
    expect(result.moduleKind).toBe('bridge');
    expect(result.enabled).toBe(true);
    expect(result.smoked).toBe(true);
    expect(result.steps.some((s) => s.id === 'smoke' && s.ok)).toBe(true);

    const targetDir = path.join(root, 'plugins', 'my-bridge');
    const manifest = JSON.parse(fs.readFileSync(path.join(targetDir, 'manifest.json'), 'utf8'));
    expect(manifest.moduleKind).toBe('bridge');
    expect(manifest.schemaVersion).toBe(ZAVORTH_PLUGIN_OS_API_VERSION);
    expect(manifest.capabilities.some((c: { id: string }) => c.id === 'bridge.invoke')).toBe(true);
    expect(new PluginRegistryService().validateManifest(manifest)).toEqual([]);

    const mod = dynamicRequire(path.join(targetDir, 'index.js')) as {
      register: (ctx: { bindCapability: (id: string, fn: () => void) => void; getLogger?: () => unknown }) => void;
    };
    const handlers = new Map<string, () => void>();
    mod.register({
      bindCapability: (capId, fn) => {
        handlers.set(capId, fn);
      },
    });
    expect(handlers.has('bridge.invoke')).toBe(true);
    const missing = await handlers.get('bridge.invoke')!({ input: {} });
    expect(missing.output.ok).toBe(false);
    expect(missing.output.softFail).toBe(true);
    expect(missing.output.reason).toBe('endpoint_missing');

    const planned = await handlers.get('bridge.invoke')!({
      input: { mode: 'http', url: 'https://example.com/hook' },
    });
    expect(planned.output.ok).toBe(true);
    expect(planned.output.softFail).toBe(true);
    expect(planned.output.forwarded).toBe(false);

    const cliMiss = await handlers.get('bridge.invoke')!({ input: { mode: 'cli' } });
    expect(cliMiss.output.reason).toBe('cli_missing');
  });
});
