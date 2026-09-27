import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  TranslationCoverageCollector,
  type CoverageThresholds,
} from '../../../src/services/localization/coverage-metrics.js';
import {
  ZavorthOnDemandTranslationService,
} from '../../../src/services/localization/ZavorthOnDemandTranslationService.js';
import { ZavorthJsonSchemaRepairService } from '../../../src/services/llm/repair/ZavorthJsonSchemaRepairService.js';
import { TranslationMemory } from '../../../src/services/localization/translation-memory.js';
import { en } from '../../../src/services/localization/catalogs/en.js';

const THRESHOLDS: CoverageThresholds = {
  minEventsPerLocale: 50,
  curatedLocales: { minCuratedPlusTmPercent: 80 },
  registryLocales: { minCuratedPlusTmPercent: 0 },
};

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('TranslationCoverageCollector', () => {
  let coverageDir: string;

  beforeEach(() => {
    coverageDir = makeTempDir('zavorth-coverage-unit-');
  });

  afterEach(() => {
    fs.rmSync(coverageDir, { recursive: true, force: true });
  });

  function storagePath(name: string): string {
    return path.join(coverageDir, name);
  }

  it('computes per-source percentages over the catalog bucket', () => {
    const collector = new TranslationCoverageCollector({ storagePath: storagePath('a.json') });
    for (let i = 0; i < 90; i += 1) collector.record('pt', 'curated-served');
    for (let i = 0; i < 10; i += 1) collector.record('pt', 'ai-validated');

    const snap = collector.getSnapshot().pt;
    expect(snap?.catalogEvents).toBe(100);
    expect(snap?.curatedPercent).toBe(90);
    expect(snap?.aiPercent).toBe(10);
    expect(snap?.curatedPlusTmPercent).toBe(90);
    expect(snap?.curatedLocale).toBe(true);
    expect(snap?.byKind['curated-served']).toBe(90);
  });

  it('keeps the dynamic bucket out of catalog percentages', () => {
    const collector = new TranslationCoverageCollector({ storagePath: storagePath('b.json') });
    collector.record('pt', 'curated-served');
    for (let i = 0; i < 25; i += 1) collector.record('pt', 'ai-validated', 'dynamic');

    const snap = collector.getSnapshot().pt;
    expect(snap?.catalogEvents).toBe(1);
    expect(snap?.dynamicEvents).toBe(25);
    expect(snap?.curatedPlusTmPercent).toBe(100);
    expect(snap?.dynamicByKind['ai-validated']).toBe(25);
  });

  it('enforces product thresholds and blocks violations', () => {
    const healthy = new TranslationCoverageCollector({ storagePath: storagePath('c.json') });
    for (let i = 0; i < 90; i += 1) healthy.record('pt', 'curated-served');
    for (let i = 0; i < 10; i += 1) healthy.record('pt', 'ai-validated');
    const healthyEvaluation = healthy.evaluate(THRESHOLDS).find((item) => item.locale === 'pt');
    expect(healthyEvaluation?.applies).toBe(true);
    expect(healthyEvaluation?.ok).toBe(true);

    const violating = new TranslationCoverageCollector({ storagePath: storagePath('d.json') });
    for (let i = 0; i < 30; i += 1) violating.record('pt', 'curated-served');
    for (let i = 0; i < 70; i += 1) violating.record('pt', 'ai-validated');
    const violatingEvaluation = violating.evaluate(THRESHOLDS).find((item) => item.locale === 'pt');
    expect(violatingEvaluation?.applies).toBe(true);
    expect(violatingEvaluation?.curatedPlusTmPercent).toBe(30);
    expect(violatingEvaluation?.ok).toBe(false);
  });

  it('skips enforcement below the minimum event count and for empty data', () => {
    const sparse = new TranslationCoverageCollector({ storagePath: storagePath('e.json') });
    for (let i = 0; i < 10; i += 1) sparse.record('pt', 'curated-served');
    const sparseEvaluation = sparse.evaluate(THRESHOLDS).find((item) => item.locale === 'pt');
    expect(sparseEvaluation?.applies).toBe(false);
    expect(sparseEvaluation?.ok).toBe(true);

    const empty = new TranslationCoverageCollector({ storagePath: storagePath('f.json') });
    expect(Object.keys(empty.getSnapshot())).toHaveLength(0);
    expect(empty.evaluate(THRESHOLDS)).toHaveLength(0);
  });

  it('applies registry thresholds to declared non-product locales', () => {
    const collector = new TranslationCoverageCollector({ storagePath: storagePath('g.json') });
    for (let i = 0; i < 50; i += 1) collector.record('es', 'ai-validated');
    const evaluation = collector.evaluate(THRESHOLDS).find((item) => item.locale === 'es');
    expect(evaluation?.applies).toBe(true);
    expect(evaluation?.curatedLocale).toBe(false);
    expect(evaluation?.ok).toBe(true);
  });

  it('accumulates counters across restarts and resets explicitly', () => {
    const filePath = storagePath('h.json');
    const first = new TranslationCoverageCollector({ storagePath: filePath });
    first.record('sv', 'tm-served');
    first.record('sv', 'ai-validated');

    const reloaded = new TranslationCoverageCollector({ storagePath: filePath });
    expect(reloaded.getSnapshot().sv?.byKind['tm-served']).toBe(1);
    expect(reloaded.getSnapshot().sv?.byKind['ai-validated']).toBe(1);

    reloaded.reset();
    expect(Object.keys(reloaded.getSnapshot())).toHaveLength(0);
    const afterReset = new TranslationCoverageCollector({ storagePath: filePath });
    expect(Object.keys(afterReset.getSnapshot())).toHaveLength(0);
  });

  it('starts empty on unreadable coverage files', () => {
    const filePath = storagePath('corrupt.json');
    fs.writeFileSync(filePath, 'not json at all', 'utf8');
    const collector = new TranslationCoverageCollector({ storagePath: filePath });
    expect(Object.keys(collector.getSnapshot())).toHaveLength(0);
    collector.record('es', 'ai-validated');
    expect(collector.getSnapshot().es?.catalogEvents).toBe(1);
  });
});

describe('ZavorthOnDemandTranslationService coverage collection', () => {
  let storageDir: string;
  let coveragePath: string;

  beforeEach(() => {
    storageDir = makeTempDir('zavorth-coverage-svc-');
    coveragePath = path.join(makeTempDir('zavorth-coverage-sink-'), 'coverage.json');
  });

  afterEach(() => {
    fs.rmSync(storageDir, { recursive: true, force: true });
    fs.rmSync(path.dirname(coveragePath), { recursive: true, force: true });
  });

  function makeService(
    collector: TranslationCoverageCollector | undefined,
    storageDirectory: string,
  ): ZavorthOnDemandTranslationService {
    return new ZavorthOnDemandTranslationService({
      storageDir: storageDirectory,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: {
        async completePrompt(prompt: string) {
          if (prompt.includes('following user interface text')) {
            return 'O Zavorth está trancado';
          }
          const source = JSON.parse(prompt.slice(prompt.indexOf('SOURCE JSON:\n') + 'SOURCE JSON:\n'.length)) as Record<string, string>;
          const translated: Record<string, string> = {};
          for (const [key, value] of Object.entries(source)) {
            translated[key] = key === 'save' ? 'Guardar' : `es:${value}`;
          }
          return JSON.stringify(translated);
        },
      },
      translationMemory: new TranslationMemory({
        storageDir: path.join(storageDirectory, 'tm'),
      }),
      coverageCollector: collector,
    });
  }

  it('records the source of catalog, strings, and dynamic events', async () => {
    const collector = new TranslationCoverageCollector({ storagePath: coveragePath });
    const service = makeService(collector, path.join(storageDir, 'a'));

    // Tier 1 catalog serve: human-served in the catalog bucket.
    await service.getOrSynthesizeCatalog('pt');
    // Tier 1 strings path refusal: catalog bucket.
    await service.getOrTranslateStrings('pt', { 'a.b': 'Hello' });
    // Registry locale synthesis: ai-validated in the catalog bucket.
    await service.getOrSynthesizeCatalog('es');
    // Dynamic text for a product locale: dynamic bucket.
    await service.translateDynamicText('Zavorth is locked', 'pt');

    const snapshot = collector.getSnapshot();
    expect(snapshot.pt?.byKind['curated-served']).toBe(1);
    expect(snapshot.pt?.byKind.refused).toBe(1);
    expect(snapshot.pt?.dynamicByKind['ai-validated']).toBe(1);
    expect(snapshot.pt?.dynamicEvents).toBe(1);
    expect(snapshot.pt?.catalogEvents).toBe(2);
    expect(snapshot.es?.byKind['ai-validated']).toBe(1);
  });

  it('accumulates coverage across service instances sharing the collector path', async () => {
    const collector = new TranslationCoverageCollector({ storagePath: coveragePath });
    await makeService(collector, path.join(storageDir, 'b1')).getOrSynthesizeCatalog('es');
    await makeService(
      new TranslationCoverageCollector({ storagePath: coveragePath }),
      path.join(storageDir, 'b2'),
    ).getOrSynthesizeCatalog('es');

    const snapshot = new TranslationCoverageCollector({ storagePath: coveragePath }).getSnapshot();
    expect(snapshot.es?.byKind['ai-validated']).toBe(2);
  });

  it('records nothing when no collector is provided', async () => {
    const service = makeService(undefined, path.join(storageDir, 'c'));
    const catalog = await service.getOrSynthesizeCatalog('es');
    expect(catalog.common.save).toBe('Guardar');
    expect(fs.existsSync(coveragePath)).toBe(false);
  });
});
