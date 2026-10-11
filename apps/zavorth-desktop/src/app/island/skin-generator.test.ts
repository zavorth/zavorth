import { beforeEach, describe, expect, it } from 'vitest';
import {
  AegisOrbBot,
  ZAVORTH_ORB_SKINS,
  type OrbSkin,
} from '../../../../../packages/mascot-engine/src/index';
import {
  DockStore,
  INITIAL_DOCK_SETTINGS,
  readStoredSkinDeck,
  SKIN_DECK_STORAGE_KEY,
} from './domain/DockStateStore';
import {
  contrastRatio,
  generateSkinFromColor,
  relativeLuminance,
  resolveSkinByName,
} from './domain/skin-generator';

const HEX_COLOR_PATTERN = /^#[0-9A-F]{6}$/;

function resetSkinFixture(): void {
  DockStore.settings.skinDeck = INITIAL_DOCK_SETTINGS.skinDeck;
  window.localStorage.removeItem(SKIN_DECK_STORAGE_KEY);
}

describe('Zavorth Skin Generator - OKLCH Determinism', () => {
  it('generates identical skins for identical accents on repeated calls', () => {
    expect(generateSkinFromColor('#FF6B35')).toEqual(generateSkinFromColor('#FF6B35'));
    expect(generateSkinFromColor('#FDE047', 'Sun')).toEqual(generateSkinFromColor('#FDE047', 'Sun'));
  });

  it('derives the same fallback skin for the same unknown name', () => {
    const first = resolveSkinByName('nomedescconhecido');
    const second = resolveSkinByName('nomedescconhecido');
    expect(first).toEqual(second);
    expect(first.name).toBe('nomedescconhecido');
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

  it('keeps every generated hex field inside the sRGB gamut', () => {
    for (const accent of ['#FF00FF', '#00FF00', '#FFFFFF', '#123456']) {
      const skin = generateSkinFromColor(accent);
      for (const field of [skin.rimLight, skin.slotBg, skin.base[0], skin.base[1], skin.base[2], skin.base[3]]) {
        expect(field).toMatch(HEX_COLOR_PATTERN);
      }
      expect(skin.glow).toMatch(HEX_COLOR_PATTERN);
    }
  });
});

describe('Zavorth Skin Generator - Name Resolution', () => {
  it('anchors the briefing names to their semantic colors', () => {
    expect(resolveSkinByName('brasa').glow).toBe('#FF6B35');
    expect(resolveSkinByName('neblina').glow).toBe('#94A3B8');
    expect(resolveSkinByName('aurora').glow).toBe('#7C3AED');
  });

  it('resolves names case- and accent-insensitively', () => {
    expect(resolveSkinByName('BRASA').glow).toBe('#FF6B35');
    expect(resolveSkinByName('Vulcão').glow).toBe('#F97316');
    expect(resolveSkinByName('  Jade ').name).toBe('Jade');
  });

  it('derives a valid deterministic skin for unknown names', () => {
    const skin = resolveSkinByName('NomeDescConhecido');
    expect(skin.glow).toMatch(HEX_COLOR_PATTERN);
    expect(contrastRatio(skin.coreIris, skin.slotBg)).toBeGreaterThanOrEqual(3);
    expect(skin.base).toHaveLength(4);
  });
});

describe('Zavorth Skin Deck - Store Persistence', () => {
  beforeEach(() => {
    resetSkinFixture();
  });

  it('persists applied decks and reloads them from storage', () => {
    const deck = resolveSkinByName('oceano');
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
    engine.setSkin('grok');
    expect(engine.palette.name).toBe(ZAVORTH_ORB_SKINS.grok.name);
  });
});
