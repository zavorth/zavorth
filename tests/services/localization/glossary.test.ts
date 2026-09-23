import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  GLOSSARY,
  getNeverTranslateTerms,
  formatGlossaryInvariant,
  diffGlossaryTerms,
  collectGlossaryViolations,
} from '../../../src/services/localization/glossary.js';
import {
  ZavorthOnDemandTranslationService,
  type TranslationProviderBridge,
} from '../../../src/services/localization/ZavorthOnDemandTranslationService.js';
import { ZavorthJsonSchemaRepairService } from '../../../src/services/llm/repair/ZavorthJsonSchemaRepairService.js';
import { en } from '../../../src/services/localization/catalogs/en.js';

function makeStorageDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-glossary-'));
}

function countingBridge(calls: { count: number }, response: unknown): TranslationProviderBridge {
  return {
    async completePrompt() {
      calls.count += 1;
      return typeof response === 'string' ? response : JSON.stringify(response);
    },
  };
}

function isRecordNode(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stripFirstGlossaryTerm(node: Record<string, unknown>): boolean {
  for (const [key, value] of Object.entries(node)) {
    if (typeof value === 'string') {
      const term = getNeverTranslateTerms().find((candidate) => value.includes(candidate));
      if (term) {
        node[key] = value.replace(term, '');
        return true;
      }
    } else if (isRecordNode(value)) {
      if (stripFirstGlossaryTerm(value)) return true;
    }
  }
  return false;
}

/** Deep-clone `en` with its first sacred term removed. */
function corruptFirstGlossaryTerm(catalog: unknown): Record<string, unknown> {
  const clone = structuredClone(catalog) as unknown as Record<string, unknown>;
  if (!stripFirstGlossaryTerm(clone)) {
    throw new Error('test fixture: no glossary term found in the en catalog');
  }
  return clone;
}

describe('glossary data', () => {
  it('keeps entries well-formed, unique, and non-overlapping', () => {
    const terms = GLOSSARY.map((entry) => entry.term);
    for (const term of terms) {
      expect(term.length).toBeGreaterThan(0);
      expect(term).toBe(term.trim());
    }
    expect(new Set(terms).size).toBe(terms.length);
    for (const term of terms) {
      for (const other of terms) {
        if (term === other) continue;
        expect(other.includes(term)).toBe(false);
      }
    }
  });

  it('lists every sacred term in the prompt invariant', () => {
    const invariant = formatGlossaryInvariant();
    for (const term of getNeverTranslateTerms()) {
      expect(invariant).toContain(term);
    }
  });
});

describe('diffGlossaryTerms', () => {
  it('accepts translations that preserve sacred terms', () => {
    const diff = diffGlossaryTerms('Zavorth is locked', 'O Zavorth está trancado');
    expect(diff.ok).toBe(true);
    expect(diff.missingTerms).toEqual([]);
  });

  it('flags translations that lost a sacred term', () => {
    const diff = diffGlossaryTerms('Zavorth is locked', 'Está trancado');
    expect(diff.ok).toBe(false);
    expect(diff.missingTerms).toContain('Zavorth');
  });

  it('detects count drift for repeated terms', () => {
    const diff = diffGlossaryTerms('Zavorth and Zavorth', 'O Zavorth');
    expect(diff.ok).toBe(false);
    expect(diff.missingTerms).toContain('Zavorth');
  });

  it('matches case-sensitively', () => {
    const diff = diffGlossaryTerms('Zavorth is locked', 'zavorth está trancado');
    expect(diff.ok).toBe(false);
    expect(diff.missingTerms).toContain('Zavorth');
  });
});

describe('collectGlossaryViolations', () => {
  it('walks nested trees and reports shared keys only', () => {
    const source = { security: { locked: 'Zavorth locked' }, extra: 'MCP servers' };
    const translated = { security: { locked: 'Trancado' }, other: 'ignored' };
    const violations = collectGlossaryViolations(source, translated);
    expect(violations).toHaveLength(1);
    expect(violations[0].key).toBe('security.locked');
    expect(violations[0].missingTerms).toContain('Zavorth');
  });

  it('ignores keys missing on the translated side (structural parity is owned by i18n:check)', () => {
    expect(collectGlossaryViolations({ a: 'Zavorth' }, {})).toEqual([]);
  });
});

describe('ZavorthOnDemandTranslationService glossary enforcement', () => {
  let storageDir: string;

  beforeEach(() => {
    storageDir = makeStorageDir();
  });

  afterEach(() => {
    fs.rmSync(storageDir, { recursive: true, force: true });
  });

  it('rejects a synthesized catalog that translates a sacred term and falls back to English', async () => {
    const calls = { count: 0 };
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: countingBridge(calls, corruptFirstGlossaryTerm(en)),
    });

    const catalog = await service.getOrSynthesizeCatalog('es');
    expect(catalog).toBe(en);
    expect(calls.count).toBe(1);
    expect(fs.existsSync(path.join(storageDir, 'es.json'))).toBe(false);
  });

  it('self-heals a cached disk catalog that translates a sacred term', async () => {
    const calls = { count: 0 };
    fs.writeFileSync(
      path.join(storageDir, 'sv.json'),
      JSON.stringify(corruptFirstGlossaryTerm(en)),
      'utf8',
    );

    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: countingBridge(calls, {
        ...en,
        common: { ...en.common, save: 'Spara' },
      }),
    });

    const catalog = await service.getOrSynthesizeCatalog('sv');
    expect(catalog.common.save).toBe('Spara');
    expect(calls.count).toBe(1);

    const persisted = JSON.parse(
      fs.readFileSync(path.join(storageDir, 'sv.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect(persisted).toMatchObject({ common: { save: 'Spara' } });
  });

  it('rejects a section translation that loses a sacred term and carries the glossary invariant in the prompt', async () => {
    const calls = { count: 0 };
    const prompts: string[] = [];
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: {
        async completePrompt(prompt: string) {
          calls.count += 1;
          prompts.push(prompt);
          return JSON.stringify({ security: { locked: 'Trancado' } });
        },
      },
    });

    const result = await service.getOrTranslateSection('es', 'gateway', {
      security: { locked: 'Zavorth locked' },
    });
    expect(result).toBeNull();
    expect(calls.count).toBe(1);
    expect(prompts[0]).toContain('Never translate these terms');
    expect(prompts[0]).toContain('Zavorth');
    expect(fs.existsSync(path.join(storageDir, 'es.gateway.json'))).toBe(false);
  });

  it('serves section translations that preserve sacred terms', async () => {
    const calls = { count: 0 };
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: countingBridge(calls, { security: { locked: 'Zavorth trancado' } }),
    });

    const result = await service.getOrTranslateSection('es', 'gateway', {
      security: { locked: 'Zavorth locked' },
    });
    expect(result).toEqual({ security: { locked: 'Zavorth trancado' } });
    expect(calls.count).toBe(1);
    expect(fs.existsSync(path.join(storageDir, 'es.gateway.json'))).toBe(true);
  });

  it('drops batch entries that lose a sacred term and keeps the faithful ones', async () => {
    const calls = { count: 0 };
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: countingBridge(calls, {
        'a.one': 'Memória limpa',
        'a.two': 'Configurações salvas',
      }),
    });

    const result = await service.getOrTranslateStrings('fr', {
      'a.one': 'Zavorth memory cleared',
      'a.two': 'Settings saved',
    });
    expect(result).toEqual({ 'a.two': 'Configurações salvas' });
    expect(calls.count).toBe(1);

    const persisted = JSON.parse(
      fs.readFileSync(path.join(storageDir, 'fr.strings.json'), 'utf8'),
    ) as Record<string, string>;
    expect(persisted).toEqual({ 'a.two': 'Configurações salvas' });
  });

  it('returns the original text when a dynamic translation loses a sacred term', async () => {
    const calls = { count: 0 };
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      providerBridge: countingBridge(calls, 'Está trancado'),
    });

    const first = await service.translateDynamicText('Zavorth is locked', 'pt');
    expect(first).toBe('Zavorth is locked');
    expect(calls.count).toBe(1);
  });

  it('accepts dynamic translations that preserve sacred terms', async () => {
    const calls = { count: 0 };
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      providerBridge: countingBridge(calls, 'O Zavorth está trancado'),
    });

    const first = await service.translateDynamicText('Zavorth is locked', 'pt');
    expect(first).toBe('O Zavorth está trancado');
    await service.translateDynamicText('Zavorth is locked', 'pt');
    expect(calls.count).toBe(1);
  });
});
