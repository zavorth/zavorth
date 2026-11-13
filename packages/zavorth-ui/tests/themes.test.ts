import { describe, expect, it } from 'vitest';

import { EN_MESSAGES } from '../src/i18n/catalog';
import { pt } from '../src/i18n/dictionaries/pt';
import { contrastRatio, hexToOklch, oklchToHex, parseColor, toHex } from '../src/themes/color';
import { deriveThemePalette, synthesizeLightSeed } from '../src/themes/derive';
import { isDefaultSkin, resolveThemeSkin, THEME_SKINS } from '../src/themes/registry';
import { applyThemeSkin, clearThemeSkin } from '../src/themes/apply';
import type { ThemeTarget } from '../src/themes/apply';
import { resolveThemeMode } from '../src/themes/provider';
import {
  paletteStorageKey,
  readStoredMode,
  readStoredSkinId,
  ZAVORTH_THEME_BOOT_SCRIPT,
  ZAVORTH_THEME_MODE_KEY,
  ZAVORTH_THEME_SKIN_KEY,
} from '../src/themes/storage';
import {
  DEFAULT_SKIN_ID,
  THEME_PALETTE_ROLES,
  ZAVORTH_MODE_ATTRIBUTE,
  ZAVORTH_SKIN_ATTRIBUTE,
} from '../src/themes/types';
import type { ThemeSeed } from '../src/themes/types';

/**
 * The theme engine is the one piece of the design system that a surface
 * never wires. It works because the tier graph is honest: a skin fills the
 * palette, the alias tier names the roles, and every component asks for a
 * role. These suites prove that graph from both ends — the palette that
 * reaches a component, and the palette that reaches the screen.
 */

const SEED: ThemeSeed = {
  canvas: '#ffffff',
  foreground: '#111111',
  raised: '#ffffff',
  sunken: '#f4f4f5',
  overlay: '#ffffff',
  mutedForeground: '#555555',
  accent: '#3355cc',
  stroke: '#3355cc',
  wash: '#eef2ff',
  border: '#d4d4d8',
  danger: '#b91c1c',
};

/** A document root that records what was written to it. */
function createTarget(): ThemeTarget & {
  readonly attributes: Map<string, string>;
  readonly properties: Map<string, string>;
} {
  const attributes = new Map<string, string>();
  const properties = new Map<string, string>();

  return {
    attributes,
    properties,
    setAttribute: (name, value) => {
      attributes.set(name, value);
    },
    removeAttribute: (name) => {
      attributes.delete(name);
    },
    style: {
      setProperty: (name, value) => {
        properties.set(name, value);
      },
      removeProperty: (name) => {
        properties.delete(name);
      },
    },
  };
}

describe('colour measurement', () => {
  it('parses the colour forms the palette table uses', () => {
    expect(parseColor('#ffffff')).toEqual([255, 255, 255]);
    expect(parseColor('#fff')).toEqual([255, 255, 255]);
    expect(parseColor('rgb(10, 20, 30)')).toEqual([10, 20, 30]);
    expect(parseColor('not-a-colour')).toBeNull();
  });

  it('renders a colour back as hex', () => {
    expect(toHex([255, 0, 128])).toBe('#ff0080');
  });

  it('measures the contrast of the two ends of the scale', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
  });

  it('refuses to measure a colour it cannot read', () => {
    expect(contrastRatio('#ffffff', 'rebeccapurple')).toBeNull();
  });

  it('keeps a colour recognisable through an OKLCH round trip', () => {
    const original = hexToOklch('#3355cc');
    expect(original).not.toBeNull();

    const restored = oklchToHex(original as NonNullable<typeof original>);
    const [beforeRed, beforeGreen, beforeBlue] = parseColor('#3355cc') as [number, number, number];
    const [afterRed, afterGreen, afterBlue] = parseColor(restored) as [number, number, number];

    expect(Math.abs(beforeRed - afterRed)).toBeLessThanOrEqual(2);
    expect(Math.abs(beforeGreen - afterGreen)).toBeLessThanOrEqual(2);
    expect(Math.abs(beforeBlue - afterBlue)).toBeLessThanOrEqual(2);
  });
});

describe('the skin registry', () => {
  it('carries the design system default and every legacy skin', () => {
    expect(THEME_SKINS).toHaveLength(23);
    expect(THEME_SKINS.map((skin) => skin.id)).toContain(DEFAULT_SKIN_ID);
    expect(THEME_SKINS.map((skin) => skin.id)).toContain('obsidian');
    expect(THEME_SKINS.map((skin) => skin.id)).toContain('monokai-pro');
  });

  it('gives every skin a unique identifier', () => {
    const ids = THEME_SKINS.map((skin) => skin.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('publishes a name and a description the catalogues carry', () => {
    const missingEnglish: string[] = [];
    const missingPortuguese: string[] = [];

    for (const skin of THEME_SKINS) {
      if (!(skin.labelKey in EN_MESSAGES)) missingEnglish.push(skin.labelKey);
      if (!(skin.descriptionKey in EN_MESSAGES)) missingEnglish.push(skin.descriptionKey);
      if (!(skin.labelKey in pt)) missingPortuguese.push(skin.labelKey);
      if (!(skin.descriptionKey in pt)) missingPortuguese.push(skin.descriptionKey);
    }

    expect(missingEnglish).toEqual([]);
    expect(missingPortuguese).toEqual([]);
  });

  it('falls back to the default when the stored skin is unknown', () => {
    expect(resolveThemeSkin(null).id).toBe(DEFAULT_SKIN_ID);
    expect(resolveThemeSkin('a-skin-that-was-removed').id).toBe(DEFAULT_SKIN_ID);
  });

  it('knows which skin the token stylesheet declares itself', () => {
    expect(isDefaultSkin(resolveThemeSkin(DEFAULT_SKIN_ID))).toBe(true);
    expect(isDefaultSkin(resolveThemeSkin('nord'))).toBe(false);
  });
});

describe('palette derivation', () => {
  it('fills every role the alias tier names', () => {
    const palette = deriveThemePalette(SEED, 'light');

    for (const role of THEME_PALETTE_ROLES) {
      expect(palette[role], role).toBeTruthy();
    }
  });

  it('reads body copy at the contrast floor, whatever the skin', () => {
    for (const skin of THEME_SKINS) {
      for (const mode of ['light', 'dark'] as const) {
        const palette = deriveThemePalette(mode === 'dark' ? skin.dark : skin.light, mode);

        expect(
          contrastRatio(palette['text-primary'], palette['surface-canvas']),
          `${skin.id}/${mode} primary`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrastRatio(palette['text-secondary'], palette['surface-canvas']),
          `${skin.id}/${mode} secondary`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrastRatio(palette['text-muted'], palette['surface-canvas']),
          `${skin.id}/${mode} muted`,
        ).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('reads the status colours at the contrast floor, whatever the skin', () => {
    for (const skin of THEME_SKINS) {
      for (const mode of ['light', 'dark'] as const) {
        const palette = deriveThemePalette(mode === 'dark' ? skin.dark : skin.light, mode);

        for (const role of ['text-success', 'text-warning', 'text-danger', 'text-info', 'text-violet'] as const) {
          expect(
            contrastRatio(palette[role], palette['surface-canvas']),
            `${skin.id}/${mode} ${role}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it('reads the ink on a brand fill, whatever the skin', () => {
    for (const skin of THEME_SKINS) {
      for (const mode of ['light', 'dark'] as const) {
        const palette = deriveThemePalette(mode === 'dark' ? skin.dark : skin.light, mode);

        for (const role of [
          'accent-solid',
          'danger-solid',
          'success-solid',
          'warning-solid',
          'info-solid',
          'violet-solid',
        ] as const) {
          expect(
            contrastRatio(palette['text-on-brand'], palette[role]),
            `${skin.id}/${mode} ${role}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it('synthesises a readable light palette for a skin that only painted the night', () => {
    const light = synthesizeLightSeed(SEED);

    expect(light.canvas).not.toBe(SEED.canvas);
    expect(
      contrastRatio(light.foreground, light.canvas),
    ).toBeGreaterThanOrEqual(4.5);
  });
});

describe('applying a theme', () => {
  it('names the skin and the mode on the document root', () => {
    const target = createTarget();
    applyThemeSkin(resolveThemeSkin('nord'), 'dark', target);

    expect(target.attributes.get(ZAVORTH_MODE_ATTRIBUTE)).toBe('dark');
    expect(target.attributes.get(ZAVORTH_SKIN_ATTRIBUTE)).toBe('nord');
  });

  it('fills the skin tier for a skin the stylesheet does not declare', () => {
    const target = createTarget();
    applyThemeSkin(resolveThemeSkin('nord'), 'dark', target);

    expect(target.properties.size).toBe(THEME_PALETTE_ROLES.length);
    expect(target.properties.get('--zv-skin-surface-canvas')).toBeTruthy();
  });

  it('lets the stylesheet answer for the default skin', () => {
    const target = createTarget();
    applyThemeSkin(resolveThemeSkin('nord'), 'dark', target);
    applyThemeSkin(resolveThemeSkin(DEFAULT_SKIN_ID), 'dark', target);

    expect(target.attributes.get(ZAVORTH_SKIN_ATTRIBUTE)).toBe(DEFAULT_SKIN_ID);
    expect(target.properties.size).toBe(0);
  });

  it('removes every override when the theme is cleared', () => {
    const target = createTarget();
    applyThemeSkin(resolveThemeSkin('nord'), 'light', target);
    clearThemeSkin(target);

    expect(target.properties.size).toBe(0);
  });
});

describe('theme storage', () => {
  it('keeps one storage key per decision', () => {
    expect(ZAVORTH_THEME_MODE_KEY).toBe('zavorth.theme.mode');
    expect(ZAVORTH_THEME_SKIN_KEY).toBe('zavorth.theme.skin');
    expect(paletteStorageKey('dark')).toBe('zavorth.theme.palette.dark');
  });

  it('falls back to the operating system when nothing was chosen', () => {
    expect(readStoredMode()).toBe('system');
    expect(readStoredSkinId()).toBeNull();
  });
});

describe('the boot script', () => {
  interface BootResult {
    readonly attributes: Map<string, string>;
    readonly properties: Map<string, string>;
  }

  function runBootScript(storage: Record<string, string>, prefersDark: boolean): BootResult {
    const attributes = new Map<string, string>();
    const properties = new Map<string, string>();

    const root = {
      setAttribute: (name: string, value: string) => {
        attributes.set(name, value);
      },
      style: {
        setProperty: (name: string, value: string) => {
          properties.set(name, value);
        },
      },
    };

    const run = new Function('localStorage', 'window', 'document', ZAVORTH_THEME_BOOT_SCRIPT);
    run(
      { getItem: (key: string) => storage[key] ?? null },
      { matchMedia: () => ({ matches: prefersDark }) },
      { documentElement: root },
    );

    return { attributes, properties };
  }

  it('follows the operating system when the operator made no choice', () => {
    expect(runBootScript({}, true).attributes.get(ZAVORTH_MODE_ATTRIBUTE)).toBe('dark');
    expect(runBootScript({}, false).attributes.get(ZAVORTH_MODE_ATTRIBUTE)).toBe('light');
  });

  it('honours an explicit choice over the operating system', () => {
    const storage = { [ZAVORTH_THEME_MODE_KEY]: 'light' };
    expect(runBootScript(storage, true).attributes.get(ZAVORTH_MODE_ATTRIBUTE)).toBe('light');
  });

  it('paints the palette the operator last saw', () => {
    const storage = {
      [ZAVORTH_THEME_MODE_KEY]: 'dark',
      [ZAVORTH_THEME_SKIN_KEY]: 'nord',
      [paletteStorageKey('dark')]: JSON.stringify({ 'surface-canvas': '#2e3440' }),
    };

    const result = runBootScript(storage, false);

    expect(result.attributes.get(ZAVORTH_SKIN_ATTRIBUTE)).toBe('nord');
    expect(result.properties.get('--zv-skin-surface-canvas')).toBe('#2e3440');
  });

  it('leaves the default skin to the stylesheet', () => {
    const storage = {
      [ZAVORTH_THEME_MODE_KEY]: 'dark',
      [ZAVORTH_THEME_SKIN_KEY]: DEFAULT_SKIN_ID,
      [paletteStorageKey('dark')]: JSON.stringify({ 'surface-canvas': '#282a36' }),
    };

    const result = runBootScript(storage, false);

    expect(result.attributes.get(ZAVORTH_SKIN_ATTRIBUTE)).toBe(DEFAULT_SKIN_ID);
    expect(result.properties.size).toBe(0);
  });

  it('leaves the stylesheet alone when nothing was chosen', () => {
    const result = runBootScript({}, false);

    expect(result.attributes.has(ZAVORTH_SKIN_ATTRIBUTE)).toBe(false);
    expect(result.properties.size).toBe(0);
  });

  it('survives a storage that cannot be read', () => {
    const attributes = new Map<string, string>();
    const run = new Function('localStorage', 'window', 'document', ZAVORTH_THEME_BOOT_SCRIPT);

    expect(() =>
      run(
        {
          getItem: () => {
            throw new Error('storage is unavailable');
          },
        },
        { matchMedia: () => ({ matches: false }) },
        {
          documentElement: {
            setAttribute: (name: string, value: string) => {
              attributes.set(name, value);
            },
            style: { setProperty: () => undefined },
          },
        },
      ),
    ).not.toThrow();
  });
});

describe('mode resolution', () => {
  it('keeps an explicit mode', () => {
    expect(resolveThemeMode('light', 'dark')).toBe('light');
    expect(resolveThemeMode('dark', 'light')).toBe('dark');
    expect(resolveThemeMode('system', 'dark')).toBe('dark');
  });
});
