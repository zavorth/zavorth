import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  identifyLocaleTag,
  looksLikeRawLocaleTag,
  type LocaleIdentification,
} from '../../../src/services/localization/aiLocaleIdentifier.js';
import type { TranslationProviderBridge } from '../../../src/services/localization/ZavorthOnDemandTranslationService.js';

function scriptedBridge(answers: string[], calls: { count: number }): TranslationProviderBridge {
  let index = 0;
  return {
    async completePrompt() {
      calls.count += 1;
      const answer = answers[Math.min(index, answers.length - 1)];
      index += 1;
      return answer;
    },
  };
}

function expectIdentification(
  result: LocaleIdentification | null,
  expected: { tag: string; supported: boolean; canonical: string | null },
): void {
  expect(result).not.toBeNull();
  expect(result?.tag).toBe(expected.tag);
  expect(result?.supported).toBe(expected.supported);
  expect(result?.canonical).toBe(expected.canonical);
}

describe('aiLocaleIdentifier', () => {
  let cacheDir: string;

  beforeEach(() => {
    cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-ai-locale-'));
  });

  afterEach(() => {
    fs.rmSync(cacheDir, { recursive: true, force: true });
  });

  it('detects raw tag-shaped input without calling the provider', () => {
    expect(looksLikeRawLocaleTag('pt')).toBe(true);
    expect(looksLikeRawLocaleTag('pt-BR')).toBe(true);
    expect(looksLikeRawLocaleTag('en-US')).toBe(true);
    expect(looksLikeRawLocaleTag('suáli')).toBe(false);
    expect(looksLikeRawLocaleTag('portugues do brasil')).toBe(false);
    expect(looksLikeRawLocaleTag('')).toBe(false);
  });

  it('identifies an unsupported real language from free-form text', async () => {
    const calls = { count: 0 };
    const result = await identifyLocaleTag('suáli', {
      cacheDir,
      bridge: scriptedBridge(['sw'], calls),
    });
    expectIdentification(result, { tag: 'sw', supported: false, canonical: null });
    expect(calls.count).toBe(1);
  });

  it('maps a free-form supported language onto its canonical registry locale', async () => {
    const calls = { count: 0 };
    const result = await identifyLocaleTag('portugues do brasil', {
      cacheDir,
      bridge: scriptedBridge(['pt'], calls),
    });
    expectIdentification(result, { tag: 'pt', supported: true, canonical: 'pt' });
    expect(calls.count).toBe(1);
  });

  it('never accepts an invented language code', async () => {
    const calls = { count: 0 };
    const result = await identifyLocaleTag('abracadabra idioma', {
      cacheDir,
      bridge: scriptedBridge(['zz'], calls),
    });
    expect(result).toBeNull();
  });

  it('extracts the tag from a chatty provider answer', async () => {
    const calls = { count: 0 };
    const result = await identifyLocaleTag('tiếng việt nome', {
      cacheDir,
      bridge: scriptedBridge(['The language is Vietnamese, code: vi'], calls),
    });
    expectIdentification(result, { tag: 'vi', supported: true, canonical: 'vi' });
  });

  it('serves repeat identifications from the disk cache without provider calls', async () => {
    const calls = { count: 0 };
    const bridge = scriptedBridge(['sw'], calls);
    const options = { cacheDir, bridge };

    await identifyLocaleTag('suáli', options);
    await identifyLocaleTag('suáli', options);

    expect(calls.count).toBe(1);
  });

  it('returns null when the provider explicitly does not know', async () => {
    const calls = { count: 0 };
    const result = await identifyLocaleTag('zzz xzy', {
      cacheDir,
      bridge: scriptedBridge(['unknown'], calls),
    });
    expect(result).toBeNull();
  });

  it('isolates provider failures and returns null', async () => {
    const calls = { count: 0 };
    const result = await identifyLocaleTag('qualquer coisa', {
      cacheDir,
      bridge: {
        async completePrompt() {
          calls.count += 1;
          throw new Error('provider unavailable');
        },
      },
    });
    expect(result).toBeNull();
    expect(calls.count).toBe(1);
  });

  it('returns null without a bridge (offline-safe default)', async () => {
    const result = await identifyLocaleTag('suáli', { cacheDir });
    expect(result).toBeNull();
  });
});
