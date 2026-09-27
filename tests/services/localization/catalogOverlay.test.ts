import { describe, it, expect } from '@jest/globals';

import {
  collectOverlayLeaves,
  overlayOnEnglish,
} from '../../../src/services/localization/catalogs/catalogOverlay.js';
import { en } from '../../../src/services/localization/catalogs/en.js';

describe('catalog overlay helpers', () => {
  it('overlays translated strings over English while inheriting untouched leaves', () => {
    const catalog = overlayOnEnglish({
      common: { save: 'Guardar' },
    }) as typeof en;

    expect(catalog.common.save).toBe('Guardar');
    expect(catalog.common.cancel).toBe(en.common.cancel);
    expect(Object.keys(catalog)).toEqual(Object.keys(en));
  });

  it('collects only the leaves that differ from the English source', () => {
    const overlay = collectOverlayLeaves({
      ...en,
      common: { ...en.common, save: 'Guardar' },
    } as typeof en);

    expect(overlay).toEqual({ common: { save: 'Guardar' } });
  });

  it('round-trips a catalog through collect and overlay with English parity', () => {
    const translated = overlayOnEnglish({ common: { save: 'Salvar' } }) as typeof en;
    const collected = collectOverlayLeaves(translated);
    const rebuilt = overlayOnEnglish(collected) as typeof en;
    expect(rebuilt).toEqual(translated);
  });
});
