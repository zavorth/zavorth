import { describe, it, expect } from '@jest/globals';

import {
  collectIcuViolations,
  diffIcuSkeleton,
  hasIcuMessage,
} from '../../../src/services/localization/placeholder-validator.js';

const EN_MODEL_COUNT = '{count, plural, one {# model} other {# models}}';
const EN_SENTENCE = 'Successfully imported {count, plural, one {# model} other {# models}}!';

describe('diffIcuSkeleton', () => {
  it('accepts a translation that keeps ASCII keywords', () => {
    const translated = '{count, plural, one {# модель} other {# модели}}';
    expect(diffIcuSkeleton(EN_MODEL_COUNT, translated)).toEqual({ ok: true });
  });

  it('accepts locales that legitimately declare more plural categories', () => {
    const russian = '{count, plural, one {# модель} few {# модели} many {# моделей} other {# модели}}';
    const czech = '{count, plural, one {# model} few {# modely} many {# modelů} other {# modelů}}';
    expect(diffIcuSkeleton(EN_MODEL_COUNT, russian).ok).toBe(true);
    expect(diffIcuSkeleton(EN_MODEL_COUNT, czech).ok).toBe(true);
  });

  it('rejects a translated keyword skeleton', () => {
    const arabic = '{عد، جمع، واحد {# نموذج} آخر {# نماذج}}';
    const diff = diffIcuSkeleton(EN_MODEL_COUNT, arabic);
    expect(diff.ok).toBe(false);
    expect(diff.reason).toBe('missing-skeleton');
  });

  it('rejects a half-translated keyword skeleton', () => {
    const thai = '{count, พหูพจน์, หนึ่ง {# model} other {# models}}';
    expect(diffIcuSkeleton(EN_MODEL_COUNT, thai).ok).toBe(false);
  });

  it('rejects a missing other fallback branch', () => {
    const noOther = '{count, plural, one {# model}}';
    expect(diffIcuSkeleton(EN_MODEL_COUNT, noOther).ok).toBe(false);
  });

  it('rejects unbalanced braces', () => {
    const broken = '{count, plural, one {# account}} other';
    expect(diffIcuSkeleton('{count, plural, one {# account} other {# accounts}}', broken).ok).toBe(false);
  });

  it('rejects a changed argument name or message type', () => {
    expect(diffIcuSkeleton(EN_MODEL_COUNT, '{total, plural, one {# model} other {# models}}').ok).toBe(false);
    expect(diffIcuSkeleton(EN_MODEL_COUNT, '{count, select, one {# model} other {# models}}').ok).toBe(false);
  });

  it('ignores prose that precedes the ICU expression', () => {
    const italian = 'Importazione di {count, plural, one {# modello} other {# modelli}} riuscita!';
    expect(diffIcuSkeleton(EN_SENTENCE, italian).ok).toBe(true);
  });

  it('is a no-op when the source has no ICU expression', () => {
    expect(diffIcuSkeleton('{count} models', '{count} Modelle')).toEqual({ ok: true });
  });
});

describe('hasIcuMessage', () => {
  it('detects plural, select and selectordinal heads', () => {
    expect(hasIcuMessage(EN_MODEL_COUNT)).toBe(true);
    expect(hasIcuMessage('{gender, select, male {He} other {They}}')).toBe(true);
    expect(hasIcuMessage('{n, selectordinal, one {#st} other {#th}}')).toBe(true);
  });

  it('ignores plain placeholders and markup', () => {
    expect(hasIcuMessage('{count}')).toBe(false);
    expect(hasIcuMessage('{{baseUrl}}')).toBe(false);
    expect(hasIcuMessage('<endpoint>ready</endpoint>')).toBe(false);
  });
});

describe('collectIcuViolations', () => {
  const source = { usage: { modelsCount: EN_MODEL_COUNT, greeting: 'Hello {name}' } };

  it('reports only the broken ICU entry', () => {
    const translated = {
      usage: { modelsCount: '{عدد، جمع، واحد {# نموذج} آخر {# نماذج}}', greeting: 'Hallo {name}' },
    };
    const violations = collectIcuViolations(source, translated);
    expect(violations).toHaveLength(1);
    expect(violations[0]?.key).toBe('usage.modelsCount');
    expect(violations[0]?.reason).toBe('missing-skeleton');
  });

  it('returns nothing for a fully valid catalog', () => {
    const translated = {
      usage: { modelsCount: '{count, plural, one {# модель} other {# модели}}', greeting: 'Hallo {name}' },
    };
    expect(collectIcuViolations(source, translated)).toEqual([]);
  });

  it('skips keys absent from the translation', () => {
    expect(collectIcuViolations(source, { usage: { greeting: 'Hallo {name}' } })).toEqual([]);
  });
});
