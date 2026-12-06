import { describe, expect, it } from 'vitest';
import { THEME_SKINS } from '@zavorth/ui';
import {
  activeThemeModStore,
  applyThemeMod,
  clearThemeMod,
  THEME_PRESETS,
  themeReactionBurstStore,
  triggerThemeReaction,
} from '../src/core/theme/CustomThemeBus';
import {
  CURATED_THEME_MOD_EXAMPLES,
  parseThemeModSpec,
} from '../src/core/theme/ThemeModContract';

describe('Wave 1.5 Live Theme Mods & 23+ Skins', () => {
  it('exposes at least 23 built-in skins including noir', () => {
    expect(THEME_SKINS.length).toBeGreaterThanOrEqual(23);
    expect(THEME_SKINS.some((s) => s.id === 'noir')).toBe(true);
    expect(THEME_PRESETS.length).toBeGreaterThanOrEqual(23);
  });

  it('validates declarative Theme Mod specs with Zod and rejects invalid specs', () => {
    expect(parseThemeModSpec({ id: '', name: 'Bad' })).toBeNull();
    const valid = parseThemeModSpec(CURATED_THEME_MOD_EXAMPLES[0]);
    expect(valid?.id).toBe('espresso-cream');
    expect(valid?.backdrop.kind).toBe('particles');
  });

  it('applies, triggers reactions, and clears Theme Mods cleanly', () => {
    clearThemeMod();
    expect(activeThemeModStore.get()).toBeNull();

    const espresso = CURATED_THEME_MOD_EXAMPLES[0]!;
    applyThemeMod(espresso);
    expect(activeThemeModStore.get()?.id).toBe('espresso-cream');

    const fired = triggerThemeReaction('onMerge');
    expect(fired).toBe(true);
    expect(themeReactionBurstStore.get()?.reaction).toBe('confetti');

    clearThemeMod();
    expect(activeThemeModStore.get()).toBeNull();
  });
});
