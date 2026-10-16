/**
 * Every provider plugin that ships in the tree must survive the UPC
 * roundtrip losslessly: manifest -> ZavorthPackageManifest -> back. The
 * unified registry can switch its source of truth to UPC only because this
 * proof holds for all shipped plugins, not for a fixture subset.
 */

import fs from 'node:fs';
import path from 'node:path';
import { PackageManifestAdapterService } from '../../src/services/package-manifests/PackageManifestAdapterService.js';
import { ZavorthPackageManifestValidator } from '../../src/contracts/package/ZavorthPackageManifestValidator.js';
import type { ProviderPlugin } from '../../src/domain/providers/infrastructure/plugins/ProviderPlugin.js';

const PLUGINS_DIR = path.resolve(__dirname, '..', '..', 'src', 'domain', 'providers', 'infrastructure', 'plugins');

function listProviderPluginFiles(): string[] {
  return fs
    .readdirSync(PLUGINS_DIR)
    .filter((file) => file.endsWith('.plugin.ts'))
    .sort();
}

function unwrapProviderPlugin(mod: Record<string, unknown>): ProviderPlugin {
  let candidate: unknown = mod;
  for (let depth = 0; depth < 3; depth += 1) {
    if (
      candidate &&
      typeof candidate === 'object' &&
      'manifest' in (candidate as Record<string, unknown>)
    ) {
      return candidate as ProviderPlugin;
    }
    candidate = (candidate as Record<string, unknown>).default;
  }
  throw new Error('Module does not export a provider plugin');
}

describe('Provider plugins UPC parity', () => {
  const files = listProviderPluginFiles();

  it('covers the full shipped plugin tree', () => {
    expect(files.length).toBeGreaterThanOrEqual(30);
  });

  it.each(files)('%s roundtrips losslessly and validates as a UPC package', async (file) => {
    const specifier = `../../src/domain/providers/infrastructure/plugins/${file.replace(/\.ts$/, '.js')}`;
    const imported = (await import(specifier)) as Record<string, unknown>;
    const plugin = unwrapProviderPlugin(imported);

    const upc = PackageManifestAdapterService.fromProviderPluginDeclaration(plugin.manifest);
    const validation = ZavorthPackageManifestValidator.validate(upc);
    expect(validation.valid).toBe(true);
    expect(validation.manifest?.kind).toBe('provider');

    const back = PackageManifestAdapterService.asProviderPlugin(upc);
    expect(back.name).toBe(plugin.manifest.name);
    expect(back.aliases ?? []).toEqual(plugin.manifest.aliases ?? []);
    expect(back.description).toBe(plugin.manifest.description ?? `${plugin.manifest.name} provider plugin`);
    expect(back.envVars ?? []).toEqual(plugin.manifest.envVars ?? []);
    expect(back.baseUrl ?? null).toBe(plugin.manifest.baseUrl ?? null);
    expect(back.authType ?? 'none').toBe(plugin.manifest.authType ?? 'none');
    expect(back.defaultModel ?? null).toBe(plugin.manifest.defaultModel ?? null);
  });
});
