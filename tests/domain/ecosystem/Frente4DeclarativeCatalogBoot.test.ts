import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ZavorthPluginKernel } from '../../../src/domain/ecosystem/plugins/ZavorthPluginKernel.js';
import {
  bootDeclarativePluginKernel,
  parseZavorthPluginCatalog,
} from '../../../src/domain/ecosystem/plugins/DeclarativePluginCatalog.js';
import { CORE_SUBSYSTEM_PLUGIN_IDS } from '../../../src/domain/ecosystem/plugins/CoreSubsystemKernelPlugins.js';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-frente4-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Frente 4: Declarative Plugin Catalog Bootstrap', () => {
  it('parses declarative catalog with defaults and rejects invalid shapes gracefully', () => {
    const fallback = parseZavorthPluginCatalog('invalid');
    expect(fallback.corePlugins.length).toBe(Object.keys(CORE_SUBSYSTEM_PLUGIN_IDS).length);
    expect(fallback.diskPluginRoots).toEqual(['plugins']);
  });

  it('boots kernel from config/zavorth-plugin-catalog.json, honors enabled=false, and mounts custom disk roots', () => {
    const root = createTempDir();
    const customPluginsDir = path.join(root, 'custom-plugins');
    const widgetDir = path.join(customPluginsDir, 'catalog-widget');
    fs.mkdirSync(widgetDir, { recursive: true });
    fs.writeFileSync(
      path.join(widgetDir, 'zavorth.plugin.json'),
      JSON.stringify({
        schemaVersion: 'zavorth.plugin/1',
        id: 'catalog-widget',
        name: 'Catalog Widget',
        version: '1.0.0',
        kind: 'desktop-ui',
      }),
      'utf8',
    );

    const catalogPath = path.join(root, 'config', 'zavorth-plugin-catalog.json');
    fs.mkdirSync(path.dirname(catalogPath), { recursive: true });
    fs.writeFileSync(
      catalogPath,
      JSON.stringify({
        schemaVersion: 'zavorth.plugin-catalog/1',
        corePlugins: [
          { id: CORE_SUBSYSTEM_PLUGIN_IDS.providers, enabled: true },
          { id: CORE_SUBSYSTEM_PLUGIN_IDS.orchestration, enabled: false },
        ],
        diskPluginRoots: ['custom-plugins'],
        includeUserPluginsDir: false,
      }),
      'utf8',
    );

    const profilePath = path.join(root, 'backend-plugin-profile.json');
    const kernel = new ZavorthPluginKernel();
    const boot = bootDeclarativePluginKernel({
      kernel,
      projectRoot: root,
      catalogPath,
      profilePath,
    });

    expect(kernel.getPluginState(CORE_SUBSYSTEM_PLUGIN_IDS.providers)).toBe('active');
    expect(kernel.getPluginState(CORE_SUBSYSTEM_PLUGIN_IDS.orchestration)).toBe('disabled');
    expect(kernel.getService('orchestration.swarm')).toBeUndefined();
    expect(kernel.getPluginState('zavorth.plugin.catalog-widget')).toBe('active');

    boot.dispose();
  });
});
