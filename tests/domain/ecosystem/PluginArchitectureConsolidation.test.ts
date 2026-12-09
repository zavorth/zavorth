import { describe, expect, it } from 'vitest';
import {
  CORE_SUBSYSTEM_PLUGIN_IDS,
  ZAVORTH_CREATOR_PRESET_ID,
  ZAVORTH_PLUGIN_CATALOG_SCHEMA_VERSION,
  ZAVORTH_PLUGIN_SCHEMA_VERSION,
  ZavorthPluginKernel,
  bootDeclarativePluginKernel,
  createDefaultPluginCatalog,
  getCreatorPresetDescriptor,
} from '../../../src/domain/ecosystem/plugins/index.js';

describe('Onda 4: Canonical Plugin Architecture Barrel & Contract Consolidation', () => {
  it('exports all unified plugin architecture primitives from ecosystem/plugins/index.ts', () => {
    expect(ZAVORTH_PLUGIN_SCHEMA_VERSION).toBe('zavorth.plugin/1');
    expect(ZAVORTH_PLUGIN_CATALOG_SCHEMA_VERSION).toBe('zavorth.plugin-catalog/1');
    expect(getCreatorPresetDescriptor().presetId).toBe(ZAVORTH_CREATOR_PRESET_ID);

    const defaultCatalog = createDefaultPluginCatalog();
    expect(defaultCatalog.corePlugins.map((p) => p.id)).toEqual(
      Object.values(CORE_SUBSYSTEM_PLUGIN_IDS),
    );

    const kernel = new ZavorthPluginKernel();
    const boot = bootDeclarativePluginKernel({ kernel, watch: false });
    expect(boot.snapshot.activeCount).toBeGreaterThanOrEqual(6);
    boot.dispose();
  });
});
