import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  TranslationMemory,
} from '../../../src/i18n/localization/translation-memory.js';
import { ZavorthOnDemandTranslationService } from '../../../src/i18n/localization/ZavorthOnDemandTranslationService.js';
import { SafetyTierManager } from '../../../src/i18n/localization/safety-tier-manager.js';
import { ZavorthJsonSchemaRepairService } from '../../../src/domain/providers/infrastructure/llm/repair/ZavorthJsonSchemaRepairService.js';

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeService(options: {
  storageDir: string;
  tmDir?: string;
  translationMemory?: TranslationMemory;
  safetyTierManager?: SafetyTierManager;
  calls: { count: number };
  response: unknown;
  prompts?: string[];
}): ZavorthOnDemandTranslationService {
  return new ZavorthOnDemandTranslationService({
    storageDir: options.storageDir,
    translationMemory:
      options.translationMemory ??
      (options.tmDir ? new TranslationMemory({ storageDir: options.tmDir }) : undefined),
    safetyTierManager: options.safetyTierManager,
    jsonRepairService: new ZavorthJsonSchemaRepairService(),
    providerBridge: {
      async completePrompt(prompt: string) {
        options.calls.count += 1;
        options.prompts?.push(prompt);
        return typeof options.response === 'string'
          ? options.response
          : JSON.stringify(options.response);
      },
    },
  });
}

describe('TranslationMemory', () => {
  let tmDir: string;
  let clock: { value: number };

  beforeEach(() => {
    tmDir = makeTempDir('zavorth-tm-unit-');
    clock = { value: 1_000_000 };
  });

  afterEach(() => {
    fs.rmSync(tmDir, { recursive: true, force: true });
  });

  function makeTm(): TranslationMemory {
    return new TranslationMemory({ storageDir: tmDir, now: () => clock.value });
  }

  it('resolves exact, normalized, and fuzzy matches and reports misses', () => {
    const tm = makeTm();
    tm.store('es', 'Load {count} items', 'Cargar {count} elementos');
    tm.store('es', 'Zavorth is locked', 'O Zavorth está trancado');

    const exact = tm.lookup('es', 'Load {count} items');
    expect(exact?.matchType).toBe('exact');
    expect(exact?.translated).toBe('Cargar {count} elementos');
    expect(exact?.similarity).toBe(1);

    const normalized = tm.lookup('es', 'load {count}   items.');
    expect(normalized?.matchType).toBe('normalized');
    expect(normalized?.translated).toBe('Cargar {count} elementos');

    const fuzzy = tm.lookup('es', 'Zavorth is lockedd');
    expect(fuzzy?.matchType).toBe('fuzzy');
    expect(fuzzy?.similarity).toBeGreaterThanOrEqual(0.92);

    expect(tm.lookup('es', 'Something entirely new')).toBeNull();
  });

  it('keeps fuzzy matches below the threshold out', () => {
    const tm = makeTm();
    tm.store('es', 'Zavorth is locked', 'O Zavorth está trancado');
    expect(tm.lookup('es', 'Zavorth is totally locked here')).toBeNull();
  });

  it('tracks usage and runtime stats including avoided provider calls', () => {
    const tm = makeTm();
    tm.store('es', 'Load {count} items', 'Cargar {count} elementos');
    tm.lookup('es', 'Load {count} items');
    tm.lookup('es', 'Load {count} items');
    const stats = tm.getRuntimeStats();
    expect(stats.stored).toBe(1);
    expect(stats.lookups).toBe(2);
    expect(stats.exactHits).toBe(2);
    expect(stats.aiCallsAvoided).toBe(2);
    expect(tm.lookup('es', 'Load {count} items')?.useCount).toBe(3);
  });

  it('persists entries across instances and survives reloads', () => {
    makeTm().store('fr', 'Hello there', 'Bonjour');
    const reloaded = new TranslationMemory({ storageDir: tmDir });
    expect(reloaded.hasEntries('fr')).toBe(true);
    expect(reloaded.entryCount('fr')).toBe(1);
    expect(reloaded.lookup('fr', 'Hello there')?.translated).toBe('Bonjour');
    expect(reloaded.hasEntries('de')).toBe(false);
  });

  it('prunes only entries unused within the age window (explicit maintenance)', () => {
    const tm = makeTm();
    tm.store('es', 'Old entry', 'Entrada antiga');
    clock.value += 10 * 24 * 60 * 60 * 1000;
    tm.store('es', 'Fresh entry', 'Entrada nova');

    const pruned = tm.pruneOldEntries(24 * 60 * 60 * 1000);
    expect(pruned).toBe(1);
    expect(tm.entryCount('es')).toBe(1);
    expect(tm.lookup('es', 'Fresh entry')?.translated).toBe('Entrada nova');
  });

  it('invalidates entries that lost a neverTranslate glossary term', () => {
    const tm = makeTm();
    tm.store('fr', 'Zavorth is locked', 'Está verrouillé');
    tm.store('fr', 'Hello there', 'Bonjour');

    const removed = tm.revalidateAgainstGlossary();
    expect(removed).toBe(1);
    expect(tm.entryCount('fr')).toBe(1);
    expect(tm.lookup('fr', 'Hello there')?.translated).toBe('Bonjour');
  });

  it('reports stored state per locale', () => {
    const tm = makeTm();
    tm.store('es', 'Alpha', 'Alfa');
    tm.store('es', 'Beta', 'Beta pt');
    tm.store('fr', 'Gamma', 'Gamma fr');
    const report = tm.getStorageReport();
    expect(report.es?.entries).toBe(2);
    expect(report.fr?.entries).toBe(1);
  });
});

describe('ZavorthOnDemandTranslationService translation memory', () => {
  let storageDir: string;
  let tmDir: string;

  beforeEach(() => {
    storageDir = makeTempDir('zavorth-tm-svc-');
    tmDir = makeTempDir('zavorth-tm-store-');
  });

  afterEach(() => {
    fs.rmSync(storageDir, { recursive: true, force: true });
    fs.rmSync(tmDir, { recursive: true, force: true });
  });

  it('translates a repeated phrase once and reuses it from the persistent memory', async () => {
    const firstCalls = { count: 0 };
    const first = makeService({ storageDir, tmDir, calls: firstCalls, response: 'O Zavorth está trancado' });
    const translated = await first.translateDynamicText('Zavorth is locked', 'pt');
    expect(translated).toBe('O Zavorth está trancado');
    expect(firstCalls.count).toBe(1);

    // A fresh service instance (fresh caches, same persistent memory) never calls the provider.
    const secondCalls = { count: 0 };
    const second = makeService({ storageDir, tmDir, calls: secondCalls, response: 'should not be used' });
    const reused = await second.translateDynamicText('Zavorth is locked', 'pt');
    expect(reused).toBe('O Zavorth está trancado');
    expect(secondCalls.count).toBe(0);
    expect(second.getTranslationConfidenceStats().pt?.tmServed).toBe(1);
  });

  it('reuses remembered translations for case and punctuation variants', async () => {
    const firstCalls = { count: 0 };
    const first = makeService({ storageDir, tmDir, calls: firstCalls, response: 'O Zavorth está trancado' });
    await first.translateDynamicText('Zavorth is locked', 'pt');

    const secondCalls = { count: 0 };
    const second = makeService({ storageDir, tmDir, calls: secondCalls, response: 'should not be used' });
    const variant = await second.translateDynamicText('Zavorth is locked.', 'pt');
    expect(variant).toBe('O Zavorth está trancado');
    expect(secondCalls.count).toBe(0);
  });

  it('sends only memory-missing entries to the provider in string batches', async () => {
    const seedCalls = { count: 0 };
    const seed = makeService({
      storageDir,
      tmDir,
      calls: seedCalls,
      response: { 'a.one': 'Alfa {count}', 'a.two': 'Configurações salvas' },
    });
    await seed.getOrTranslateStrings('fr', {
      'a.one': 'Alpha {count}',
      'a.two': 'Settings saved',
    });
    expect(seedCalls.count).toBe(1);

    // Fresh locale cache, same memory: the remembered entry never reaches the provider.
    const freshStorage = makeTempDir('zavorth-tm-svc-b-');
    try {
      const batchCalls = { count: 0 };
      const prompts: string[] = [];
      // Every registry locale now ships a builtin catalog, so Tier 2 is
      // exercised with an injected manager that treats fr as catalog-less.
      const memory = new TranslationMemory({ storageDir: tmDir });
      const tierManager = new SafetyTierManager({
        catalogBackedLocales: new Set(),
        translationMemoryAvailable: (locale) => memory.hasEntries(locale),
      });
      const batch = makeService({
        storageDir: freshStorage,
        translationMemory: memory,
        safetyTierManager: tierManager,
        calls: batchCalls,
        response: { 'a.three': 'Nova sequência' },
        prompts,
      });
      const result = await batch.getOrTranslateStrings('fr', {
        'a.one': 'Alpha {count}',
        'a.three': 'New string',
      });
      expect(result['a.one']).toBe('Alfa {count}');
      expect(result['a.three']).toBe('Nova sequência');
      expect(batchCalls.count).toBe(1);
      expect(prompts[0]).toContain('New string');
      expect(prompts[0]).not.toContain('Alpha {count}');

      // A declared locale without a catalog, covered by memory, classifies as Tier 2.
      const stats = batch.getTranslationConfidenceStats();
      expect(stats.fr?.tier).toBe(2);
      expect(stats.fr?.tmServed).toBe(1);
      expect(stats.fr?.aiValidated).toBe(1);
    } finally {
      fs.rmSync(freshStorage, { recursive: true, force: true });
    }
  });

  it('rejects stale memory hits on validation and self-heals through the provider', async () => {
    const memory = new TranslationMemory({ storageDir: tmDir });
    memory.store('es', 'Load {count} items', 'Cargar elementos');

    const firstCalls = { count: 0 };
    const first = makeService({
      storageDir,
      translationMemory: memory,
      calls: firstCalls,
      response: 'Cargar {count} elementos',
    });
    const healed = await first.translateDynamicText('Load {count} items', 'es');
    expect(healed).toBe('Cargar {count} elementos');
    expect(firstCalls.count).toBe(1);

    // The clean translation replaced the stale entry in the memory.
    const secondCalls = { count: 0 };
    const second = makeService({
      storageDir,
      translationMemory: memory,
      calls: secondCalls,
      response: 'should not be used',
    });
    const reused = await second.translateDynamicText('Load {count} items', 'es');
    expect(reused).toBe('Cargar {count} elementos');
    expect(secondCalls.count).toBe(0);
  });

  it('shows a significant provider-call reduction for repeated runtime text', async () => {
    const memory = new TranslationMemory({ storageDir: tmDir });
    const firstCalls = { count: 0 };
    const first = makeService({
      storageDir,
      translationMemory: memory,
      calls: firstCalls,
      response: 'Mensagem repetida traduzida',
    });
    const secondCalls = { count: 0 };
    const second = makeService({
      storageDir,
      translationMemory: memory,
      calls: secondCalls,
      response: 'should not be used',
    });

    await first.translateDynamicText('Repeated runtime message', 'pt');
    for (let i = 0; i < 9; i += 1) {
      const translated = await second.translateDynamicText('Repeated runtime message', 'pt');
      expect(translated).toBe('Mensagem repetida traduzida');
    }

    expect(firstCalls.count).toBe(1);
    expect(secondCalls.count).toBe(0);
    // The service-level memory cache absorbs repeats within one instance, so
    // the translation memory is consulted exactly once by the second service;
    // the provider was called once total across ten requests.
    expect(memory.getRuntimeStats().aiCallsAvoided).toBe(1);
  });
});
