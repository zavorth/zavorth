import { describe, it, expect } from '@jest/globals';

import {
  ZavorthOnDemandTranslationService,
  type TranslationProviderBridge,
} from '../../../src/services/localization/ZavorthOnDemandTranslationService.js';
import {
  detectMessageLocale,
} from '../../../src/services/localization/messageLocaleDetector.js';
import { resolveLocaleTag } from '../../../src/services/localization/localeContracts.js';

function scriptedBridge(answer: string): TranslationProviderBridge {
  return {
    async completePrompt() {
      return answer;
    },
  };
}

describe('refineTranslation', () => {
  it('refines a translation with the user style note and validates placeholders', async () => {
    const service = new ZavorthOnDemandTranslationService({
      providerBridge: scriptedBridge('Guardar {count} itens con cariño'),
    });
    const result = await service.refineTranslation({
      locale: 'es',
      source: 'Save {count} items',
      current: 'Guardar {count} elementos',
      styleNote: 'soa robótico, mais natural',
    });
    expect(result).not.toBeNull();
    expect(result?.previous).toBe('Guardar {count} elementos');
    expect(result?.refined).toBe('Guardar {count} itens con cariño');
  });

  it('rejects a refinement that drops a placeholder', async () => {
    const service = new ZavorthOnDemandTranslationService({
      providerBridge: scriptedBridge('Guardar elementos'),
    });
    const result = await service.refineTranslation({
      locale: 'es',
      source: 'Save {count} items',
      current: 'Guardar {count} elementos',
    });
    expect(result).toBeNull();
  });

  it('refuses curated locales so machine text never enters them', async () => {
    const calls: string[] = [];
    const service = new ZavorthOnDemandTranslationService({
      providerBridge: {
        async completePrompt(prompt: string) {
          calls.push(prompt);
          return 'qualquer coisa';
        },
      },
    });
    const result = await service.refineTranslation({
      locale: 'pt',
      source: 'Save',
      current: 'Salvar',
    });
    expect(result).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('records the user-improved outcome in confidence stats', async () => {
    const service = new ZavorthOnDemandTranslationService({
      providerBridge: scriptedBridge('Melhor tradução'),
    });
    await service.refineTranslation({
      locale: 'es',
      source: 'Save',
      current: 'Guardar',
    });
    const stats = service.getTranslationConfidenceStats();
    expect(stats.es?.userImproved).toBe(1);
  });

  it('returns null without a bridge (offline-safe default)', async () => {
    const service = new ZavorthOnDemandTranslationService({});
    const result = await service.refineTranslation({
      locale: 'es',
      source: 'Save',
      current: 'Guardar',
    });
    expect(result).toBeNull();
  });
});

describe('detectMessageLocale', () => {
  it('detects unambiguous scripts without calling the provider', async () => {
    const calls: string[] = [];
    const bridge: TranslationProviderBridge = {
      async completePrompt(prompt: string) {
        calls.push(prompt);
        return 'pt';
      },
    };
    await expect(detectMessageLocale('こんにちは、元気ですか？', { bridge })).resolves.toBe('ja');
    await expect(detectMessageLocale('안녕하세요, 잘 지내세요?', { bridge })).resolves.toBe('ko');
    await expect(detectMessageLocale('שלום, מה שלומך?', { bridge })).resolves.toBe('he');
    await expect(detectMessageLocale('สวัสดีครับ', { bridge })).resolves.toBe('th');
    expect(calls).toHaveLength(0);
  });

  it('routes latin-script text through the cached AI identifier', async () => {
    const result = await detectMessageLocale('Olá, tudo bem com você hoje?', {
      bridge: scriptedBridge('pt'),
    });
    expect(result).toBe('pt');
  });

  it('returns null when the AI cannot identify the language', async () => {
    const result = await detectMessageLocale('asdfghjkl qwertyuiop', {
      bridge: scriptedBridge('unknown'),
    });
    expect(result).toBeNull();
  });

  it('returns null without a bridge for latin text', async () => {
    const result = await detectMessageLocale('Bonjour tout le monde');
    expect(result).toBeNull();
  });

  it('detects cyrillic as russian by script default', async () => {
    const result = await detectMessageLocale('Привет, как дела?', {});
    expect(result).toBe('ru');
  });

  it('keeps registry resolution honest: pt stays pt', () => {
    expect(resolveLocaleTag('pt')).toBe('pt');
  });
});
