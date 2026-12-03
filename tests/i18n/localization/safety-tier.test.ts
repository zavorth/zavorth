import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  SafetyTierManager,
  type SafetyPolicyConfig,
} from '../../../src/i18n/localization/safety-tier-manager.js';
import {
  ZavorthOnDemandTranslationService,
  type TranslationProviderBridge,
} from '../../../src/i18n/localization/ZavorthOnDemandTranslationService.js';
import { ZavorthJsonSchemaRepairService } from '../../../src/domain/providers/infrastructure/llm/repair/ZavorthJsonSchemaRepairService.js';
import { en } from '../../../src/i18n/catalogs/en.js';
import { pt } from '../../../src/i18n/catalogs/pt.js';

function makeStorageDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-safety-'));
}

function countingBridge(calls: { count: number }, response: unknown): TranslationProviderBridge {
  return {
    async completePrompt() {
      calls.count += 1;
      return typeof response === 'string' ? response : JSON.stringify(response);
    },
  };
}

const refusingPolicy: SafetyPolicyConfig = {
  undeclaredLocalePolicy: 'refuse',
  tiers: {
    tier1: { allowedSources: ['catalog'] },
    tier2: { allowedSources: ['translation-memory', 'ai-validated'] },
    tier3: { allowedSources: ['ai-validated'] },
  },
};

describe('SafetyTierManager classification', () => {
  it('classifies catalog-backed locales and their aliases as Tier 1 with validated AI allowed', () => {
    const manager = new SafetyTierManager();
    for (const tag of ['en', 'en-US', 'en-GB', 'pt', 'pt-BR', 'pt-PT', 'es-MX']) {
      const policy = manager.resolveSafetyTier(tag);
      expect(policy.tier).toBe(1);
      expect(policy.catalogBackedLocale).toBe(true);
      expect(policy.allowsAiSynthesis).toBe(true);
      expect(policy.lowConfidence).toBe(false);
    }
  });

  it('classifies declared locales without a builtin catalog as Tier 3 best-effort', () => {
    const manager = new SafetyTierManager({ catalogBackedLocales: new Set() });
    for (const tag of ['es', 'es-MX', 'es-AR']) {
      const policy = manager.resolveSafetyTier(tag);
      expect(policy.tier).toBe(3);
      expect(policy.declared).toBe(true);
      expect(policy.catalogBackedLocale).toBe(false);
      expect(policy.allowsAiSynthesis).toBe(true);
      expect(policy.lowConfidence).toBe(true);
    }
  });

  it('classifies declared locales without a catalog but with translation memory as Tier 2', () => {
    const manager = new SafetyTierManager({
      catalogBackedLocales: new Set(),
      translationMemoryAvailable: () => true,
    });
    const policy = manager.resolveSafetyTier('es');
    expect(policy.tier).toBe(2);
    expect(policy.catalogBackedLocale).toBe(false);
    expect(policy.allowsAiSynthesis).toBe(true);
    expect(policy.lowConfidence).toBe(false);
  });

  it('classifies undeclared locales as Tier 3 and honors the refuse policy', () => {
    const bestEffort = new SafetyTierManager();
    const undeclared = bestEffort.resolveSafetyTier('xx');
    expect(undeclared.tier).toBe(3);
    expect(undeclared.declared).toBe(false);
    expect(undeclared.allowsAiSynthesis).toBe(true);

    const refusing = new SafetyTierManager({ safetyPolicy: refusingPolicy });
    expect(refusing.resolveSafetyTier('xx').allowsAiSynthesis).toBe(false);
  });

  it('tracks confidence counters per canonical locale', () => {
    const manager = new SafetyTierManager();
    manager.recordTranslationOutcome('en-US', 'catalog-served');
    manager.recordTranslationOutcome('es', 'ai-validated');
    manager.recordTranslationOutcome('es', 'fallback-english');
    manager.recordTranslationOutcome('xx', 'refused');
    const stats = manager.getConfidenceStats();
    expect(stats.en?.tier).toBe(1);
    expect(stats.en?.catalogServed).toBe(1);
    expect(stats.es?.tier).toBe(1);
    expect(stats.es?.aiValidated).toBe(1);
    expect(stats.es?.fallbackEnglish).toBe(1);
    expect(stats.xx?.refused).toBe(1);
  });
});

describe('ZavorthOnDemandTranslationService safety tiers', () => {
  let storageDir: string;

  beforeEach(() => {
    storageDir = makeStorageDir();
  });

  afterEach(() => {
    fs.rmSync(storageDir, { recursive: true, force: true });
  });

  it('serves product locales from the human catalog and never calls the provider', async () => {
    const calls = { count: 0 };
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: countingBridge(calls, { ...en }),
    });

    const catalog = await service.getOrSynthesizeCatalog('en');
    expect(catalog).toBe(en);

    const aliased = await service.getOrSynthesizeCatalog('en-US');
    expect(aliased).toBe(en);

    const english = await service.getOrSynthesizeCatalog('en');
    expect(english).toBe(en);

    expect(calls.count).toBe(0);
    expect(fs.existsSync(path.join(storageDir, 'en.json'))).toBe(false);

    const stats = service.getTranslationConfidenceStats();
    expect(stats.en?.catalogServed).toBe(3);

  });

  it('serves the human section for product locales and refuses AI when no human section exists', async () => {
    const calls = { count: 0 };
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: countingBridge(calls, { status: { ready: 'Pronto' } }),
    });

    const human = await service.getOrTranslateSection('en', 'common', { save: 'Save' });
    expect(human).toEqual({ save: 'Save' });
    expect(calls.count).toBe(0);

    const aliased = await service.getOrTranslateSection('en-US', 'gateway', { status: { ready: 'Ready' } });
    expect(aliased).toEqual({ status: { ready: 'Ready' } });
    expect(calls.count).toBe(0);

    const identity = await service.getOrTranslateSection('en', 'gateway', { status: { ready: 'Ready' } });
    expect(identity).toEqual({ status: { ready: 'Ready' } });
    expect(calls.count).toBe(0);
  });

  it('refuses AI on the strings path for the English source', async () => {
    const calls = { count: 0 };
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: countingBridge(calls, { 'a.b': 'Alô' }),
    });

    const result = await service.getOrTranslateStrings('en', { 'a.b': 'Hello' });
    expect(result).toEqual({});
    expect(calls.count).toBe(0);
    expect(fs.existsSync(path.join(storageDir, 'en.strings.json'))).toBe(false);
    expect(service.getTranslationConfidenceStats().en?.refused).toBe(1);
  });

  it('still translates ephemeral dynamic text for catalog-backed locales', async () => {
    const calls = { count: 0 };
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      providerBridge: countingBridge(calls, 'Carregar {count} itens'),
    });

    const translated = await service.translateDynamicText('Load {count} items', 'pt');
    expect(translated).toBe('Carregar {count} itens');
    expect(calls.count).toBe(1);
    expect(service.getTranslationConfidenceStats().pt?.aiValidated).toBe(1);
  });

  it('translates undeclared locales through the validated AI path and records confidence', async () => {
    const prompts: string[] = [];
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: {
        async completePrompt(prompt: string) {
          prompts.push(prompt);
          const source = JSON.parse(prompt.slice(prompt.indexOf('SOURCE JSON:\n') + 'SOURCE JSON:\n'.length)) as Record<string, string>;
          const translated: Record<string, string> = {};
          for (const [key, value] of Object.entries(source)) {
            translated[key] = key === 'save' ? 'Guardar' : `xx:${value}`;
          }
          return JSON.stringify(translated);
        },
      },
    });

    const catalog = await service.getOrSynthesizeCatalog('xx');
    expect(catalog.common.save).toBe('Guardar');
    expect(prompts.length).toBeGreaterThan(0);

    const stats = service.getTranslationConfidenceStats();
    expect(stats.xx?.tier).toBe(3);
    expect(stats.xx?.aiValidated).toBe(1);
  });

  it('records fallback-english when undeclared synthesis corrupts placeholders', async () => {
    const calls = { count: 0 };
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: countingBridge(calls, {
        ...en,
        common: { ...en.common, save: 'Guardar {bogus}' },
      }),
    });

    const catalog = await service.getOrSynthesizeCatalog('xx');
    expect(catalog).toEqual(en);
    expect(calls.count).toBeGreaterThan(0);

    const stats = service.getTranslationConfidenceStats();

    expect(stats.xx?.fallbackEnglish).toBe(1);
    expect(stats.xx?.aiValidated).toBe(0);
  });

  it('honors the refuse policy for undeclared locales', async () => {
    const calls = { count: 0 };
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: countingBridge(calls, { ...en }),
      safetyTierManager: new SafetyTierManager({ safetyPolicy: refusingPolicy }),
    });

    const catalog = await service.getOrSynthesizeCatalog('is');
    expect(catalog).toBe(en);
    expect(calls.count).toBe(0);

    const stats = service.getTranslationConfidenceStats();
    expect(stats.is?.refused).toBe(1);
  });
});
