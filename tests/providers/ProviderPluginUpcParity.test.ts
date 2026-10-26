/**
 * Every provider plugin that ships in the tree must survive the UPC
 * roundtrip losslessly: canonical plugin metadata -> ZavorthPackageManifest
 * -> back. The unified registry can switch its source of truth to UPC only
 * because this proof holds for all shipped plugins, not for a fixture subset.
 */

import fs from 'node:fs';
import path from 'node:path';
import { PackageManifestAdapterService } from '../../src/domain/ecosystem/package-manifests/PackageManifestAdapterService.js';
import { ZavorthPackageManifestValidator } from '../../src/contracts/package/ZavorthPackageManifestValidator.js';
import type { ProviderPlugin } from '../../src/domain/providers/infrastructure/plugin/ProviderPluginSeam.js';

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
      'metadata' in (candidate as Record<string, unknown>) &&
      'createProvider' in (candidate as Record<string, unknown>)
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

    const declaration = PackageManifestAdapterService.providerPluginMetadataToDeclaration(plugin.metadata);
    const upc = PackageManifestAdapterService.fromProviderPluginMetadata(plugin.metadata);
    const validation = ZavorthPackageManifestValidator.validate(upc);
    expect(validation.valid).toBe(true);
    expect(validation.manifest?.kind).toBe('provider');

    const back = PackageManifestAdapterService.asProviderPlugin(upc);
    expect(back.name).toBe(declaration.name);
    expect(back.aliases ?? []).toEqual(declaration.aliases ?? []);
    expect(back.description).toBe(declaration.description ?? `${declaration.name} provider plugin`);
    expect(back.envVars ?? []).toEqual(declaration.envVars ?? []);
    expect(back.baseUrl ?? null).toBe(declaration.baseUrl ?? null);
    expect(back.authType ?? 'none').toBe(declaration.authType ?? 'none');
    expect(back.defaultModel ?? null).toBe(declaration.defaultModel ?? null);
  });
});
