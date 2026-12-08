import { describe, expect, it } from 'vitest';
import {
  createDefaultDesktopPluginProfile,
  DESKTOP_PLUGIN_PROFILE_SCHEMA_VERSION,
  parseDesktopPluginProfile,
  togglePluginInProfile,
} from '../../../src/domain/ecosystem/plugins/DesktopPluginProfileContract.ts';

describe('Pillar A — DesktopPluginProfileContract (DDD Domain)', () => {
  it('parses valid profiles, falls back safely on malformed input, and toggles plugins idempotently', () => {
    const def = createDefaultDesktopPluginProfile();
    expect(def.schemaVersion).toBe(DESKTOP_PLUGIN_PROFILE_SCHEMA_VERSION);
    expect(def.disabledPluginIds).toEqual([]);

    expect(parseDesktopPluginProfile(null).disabledPluginIds).toEqual([]);
    expect(parseDesktopPluginProfile({ disabledPluginIds: ['a', 'b'] }).disabledPluginIds).toEqual(['a', 'b']);

    const disabled = togglePluginInProfile(def, 'zavorth.surface.kanban', false);
    expect(disabled.disabledPluginIds).toEqual(['zavorth.surface.kanban']);

    const disabledTwo = togglePluginInProfile(disabled, 'acme.radar', false);
    expect(disabledTwo.disabledPluginIds).toEqual(['acme.radar', 'zavorth.surface.kanban']);

    const reEnabled = togglePluginInProfile(disabledTwo, 'acme.radar', true);
    expect(reEnabled.disabledPluginIds).toEqual(['zavorth.surface.kanban']);
  });
});
