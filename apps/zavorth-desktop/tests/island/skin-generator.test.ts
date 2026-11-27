import { beforeEach, describe, expect, it } from 'vitest';
import {
  AegisOrbBot,
  ZAVORTH_ORB_SKINS,
  type OrbSkin,
} from '../../../../packages/mascot-engine/src/index';
import {
  DockStore,
  INITIAL_DOCK_SETTINGS,
  readStoredSkinDeck,
  SKIN_DECK_STORAGE_KEY,
} from '../../src/app/island/domain/DockStateStore';
import {
  contrastRatio,
  generateSkinFromColor,
  parseColorLiteral,
  relativeLuminance,
} from '../../src/app/island/domain/skin-generator';

const HEX_COLOR_PATTERN = /^#[0-9A-F]{6}$/;

function resetSkinFixture(): void {
  DockStore.settings.skinDeck = INITIAL_DOCK_SETTINGS.skinDeck;
  window.localStorage.removeItem(SKIN_DECK_STORAGE_KEY);
}

describe('Zavorth Skin Generator - Fail-Closed Color Parser', () => {
  it('parses short and long hex literals, with and without the leading #', () => {
    expect(parseColorLiteral('#F0A')).toEqual([255, 0, 170]);
    expect(parseColorLiteral('#0db7ed')).toEqual([13, 183, 237]);
    expect(parseColorLiteral('0db7ed')).toEqual([13, 183, 237]);
    expect(parseColorLiteral('#0DB7ED')).toEqual([13, 183, 237]);
  });

  it('rejects malformed hex: wrong digit counts, non-hex digits, fragments', () => {
    expect(parseColorLiteral('#12')).toBeNull();
    expect(parseColorLiteral('#12345')).toBeNull();
    expect(parseColorLiteral('#1234567')).toBeNull();
    expect(parseColorLiteral('#GGG')).toBeNull();
    expect(parseColorLiteral('#0db7e')).toBeNull();
  });

  it('resolves canonical CSS named colors case-insensitively', () => {
    expect(parseColorLiteral('darkblue')).toEqual([0, 0, 139]);
    expect(parseColorLiteral('DARKBLUE')).toEqual([0, 0, 139]);
    expect(parseColorLiteral('crimson')).toEqual([220, 20, 60]);
    expect(parseColorLiteral('orange')).toEqual([255, 165, 0]);
    expect(parseColorLiteral('navy')).toEqual([0, 0, 128]);
    expect(parseColorLiteral('teal')).toEqual([0, 128, 128]);
    expect(parseColorLiteral('rebeccapurple')).toEqual([102, 51, 153]);
  });

  it('normalizes the grey spelling family onto the gray entries', () => {
    expect(parseColorLiteral('grey')).toEqual([128, 128, 128]);
    expect(parseColorLiteral('slategrey')).toEqual([112, 128, 144]);
    expect(parseColorLiteral('dimgrey')).toEqual([105, 105, 105]);
  });

  it('parses rgb() and rgba() with clamped channels and ignored alpha', () => {
    expect(parseColorLiteral('rgb(13, 183, 237)')).toEqual([13, 183, 237]);
    expect(parseColorLiteral('rgba(13, 183, 237, 0.5)')).toEqual([13, 183, 237]);
    expect(parseColorLiteral('rgb(300, 999, 12)')).toEqual([255, 255, 12]);
    expect(parseColorLiteral('RGB(13, 183, 237)')).toEqual([13, 183, 237]);
    // Only the comma syntax with unsigned channels is accepted (documented).
    expect(parseColorLiteral('rgb(13 183 237)')).toBeNull();
    expect(parseColorLiteral('rgb(-5, 0, 0)')).toBeNull();
  });

  it('silently rejects hostile and malformed input without ever throwing', () => {
    const hostile: string[] = [
      'javascript:alert(1)',
      'rgb(13); drop table users',
      'red; background:url(x)',
      '{}',
      '{color:red}',
      'not-a-color',
      '',
      '   ',
      'vermelhoção',
      '\u0000\u001b[31mred',
      'rgb(',
      'rgb(13, 183',
      'rgb(13, 183, 237))',
      'x'.repeat(64),
      '#',
      'light goldenrod yellow',
    ];
    for (const input of hostile) {
      expect(parseColorLiteral(input), `input: ${JSON.stringify(input)}`).toBeNull();
    }
  });

  it('accepts non-string runtime input defensively', () => {
    expect(parseColorLiteral(undefined as unknown as string)).toBeNull();
    expect(parseColorLiteral(null as unknown as string)).toBeNull();
    expect(parseColorLiteral(123 as unknown as string)).toBeNull();
    expect(parseColorLiteral({} as unknown as string)).toBeNull();
  });

  it('falls back to the neutral system accent when generating from unusable input', () => {
    const neutral = generateSkinFromColor('#10B981');
    for (const hostile of ['javascript:alert(1)', '', '#12', 'not-a-color']) {
      const skin = generateSkinFromColor(hostile);
      expect(skin).toEqual(neutral);
    }
  });
});

describe('Zavorth Skin Generator - OKLCH Determinism', () => {
  it('generates identical skins for identical accents on repeated calls', () => {
    expect(generateSkinFromColor('#FF6B35')).toEqual(generateSkinFromColor('#FF6B35'));
    expect(generateSkinFromColor('#FDE047', 'Sun')).toEqual(generateSkinFromColor('#FDE047', 'Sun'));
  });

  it('derives the same seven fields for the same named color across spellings', () => {
    const byName = generateSkinFromColor('darkblue');
    const byHex = generateSkinFromColor('#00008B');
    const byRgb = generateSkinFromColor('rgb(0, 0, 139)');
    for (const equivalent of [byHex, byRgb]) {
      expect(equivalent.base).toEqual(byName.base);
      expect(equivalent.rimLight).toBe(byName.rimLight);
      expect(equivalent.slotBg).toBe(byName.slotBg);
      expect(equivalent.innerShadow).toBe(byName.innerShadow);
      expect(equivalent.innerRim).toBe(byName.innerRim);
      expect(equivalent.glow).toBe(byName.glow);
      expect(equivalent.coreIris).toBe(byName.coreIris);
    }
    // Short hex expands digit-wise: '#0DB' ≡ '#00DDBB'.
    const byShort = generateSkinFromColor('#0DB');
    const byLong = generateSkinFromColor('#00DDBB');
    expect(byShort).toEqual(byLong);
  });
});

describe('Zavorth Skin Generator - Perceptual Validation', () => {
  it('keeps the slot cavity dark for pale yellow accents and guarantees iris contrast', () => {
    const skin = generateSkinFromColor('#FDE047');
    expect(relativeLuminance(skin.slotBg)).toBeLessThan(0.12);
    expect(contrastRatio(skin.coreIris, skin.slotBg)).toBeGreaterThanOrEqual(3);
  });

  it('lifts the iris for near-black accents so it never vanishes into the slot', () => {
    const skin = generateSkinFromColor('#0F172A');
    expect(contrastRatio(skin.coreIris, skin.slotBg)).toBeGreaterThanOrEqual(3);
  });

  it('guarantees iris contrast ≥ 4:1 across the context telemetry deck colors', () => {
    const deckColors = [
      '#FF5A00', // browser / web
      '#22C55E', // terminal / exec
      '#0284C7', // filesystem / code
      '#A855F7', // gui takeover
      '#10B981', // neutral rest accent
      '#00008B', // darkblue
      '#DC143C', // crimson
    ];
    for (const accent of deckColors) {
      const skin = generateSkinFromColor(accent);
      expect(
        contrastRatio(skin.coreIris, skin.slotBg),
        `accent ${accent} → iris ${skin.coreIris} on slot ${skin.slotBg}`,
      ).toBeGreaterThanOrEqual(4);
    }
  });

  it('keeps every generated hex field inside the sRGB gamut', () => {
    for (const accent of ['#FF00FF', '#00FF00', '#FFFFFF', '#123456']) {
      const skin = generateSkinFromColor(accent);
      for (const field of [skin.rimLight, skin.slotBg, skin.base[0], skin.base[1], skin.base[2], skin.base[3]]) {
        expect(field).toMatch(HEX_COLOR_PATTERN);
      }
      expect(skin.glow).toMatch(HEX_COLOR_PATTERN);
    }
  });

  it('computes WCAG contrast over named colors through the shared parser', () => {
    expect(contrastRatio('darkblue', '#FFFFFF')).toBeGreaterThan(4);
    expect(contrastRatio('garbage-input', '#FFFFFF')).toBe(1);
  });
});

describe('Zavorth Skin Deck - Store Persistence', () => {
  beforeEach(() => {
    resetSkinFixture();
  });

  it('persists applied decks and reloads them from storage', () => {
    const deck = generateSkinFromColor('#0EA5E9', 'Oceano');
    DockStore.applySkinDeck(deck);

    expect(window.localStorage.getItem(SKIN_DECK_STORAGE_KEY)).toBe(JSON.stringify(deck));
    expect(readStoredSkinDeck()).toEqual(deck);
  });

  it('falls back to the emerald preset on corrupted storage', () => {
    window.localStorage.setItem(SKIN_DECK_STORAGE_KEY, '{not json');
    expect(readStoredSkinDeck()).toBe(ZAVORTH_ORB_SKINS.emerald);
  });

  it('ignores structurally invalid stored decks', () => {
    window.localStorage.setItem(SKIN_DECK_STORAGE_KEY, JSON.stringify({ name: 'broken' }));
    expect(readStoredSkinDeck()).toBe(ZAVORTH_ORB_SKINS.emerald);
  });

  it('rejects incomplete decks at the store boundary', () => {
    const before = DockStore.settings.skinDeck;
    DockStore.applySkinDeck({ name: 'hollow', base: ['#000000'] } as unknown as OrbSkin);
    expect(DockStore.settings.skinDeck).toBe(before);
  });
});

describe('Zavorth Skin Deck - Engine Application', () => {
  it('applies a full skin definition across the seven palette fields', () => {
    const engine = new AegisOrbBot();
    const custom = generateSkinFromColor('#FF6B35', 'Brasa');
    engine.setSkinDefinition(custom);

    expect(engine.palette).toBe(custom);
    expect(engine.palette.name).toBe('Brasa');
    expect(engine.palette.base).toEqual(custom.base);
    expect(engine.palette.rimLight).toBe(custom.rimLight);
    expect(engine.palette.slotBg).toBe(custom.slotBg);
    expect(engine.palette.innerShadow).toBe(custom.innerShadow);
    expect(engine.palette.innerRim).toBe(custom.innerRim);
    expect(engine.palette.glow).toBe(custom.glow);
    expect(engine.palette.coreIris).toBe(custom.coreIris);
  });

  it('rejects incomplete definitions and keeps the current palette', () => {
    const engine = new AegisOrbBot();
    engine.setSkin('emerald');
    const before = engine.palette;

    const hollow = { ...generateSkinFromColor('#0EA5E9'), coreIris: '' };
    engine.setSkinDefinition(hollow);
    expect(engine.palette).toBe(before);
  });

  it('still resolves preset keys through setSkin', () => {
    const engine = new AegisOrbBot();
    engine.setSkinDefinition(generateSkinFromColor('#FF6B35'));
    engine.setSkin('studioWhite');
    expect(engine.palette.name).toBe(ZAVORTH_ORB_SKINS.studioWhite.name);
    // Legacy alias also works
    engine.setSkin('grok');
    expect(engine.palette.name).toBe(ZAVORTH_ORB_SKINS.studioWhite.name);
  });
});
