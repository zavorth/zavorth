import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  extractPlaceholders,
  diffPlaceholders,
  collectPlaceholderViolations,
} from '../../../src/services/localization/placeholder-validator.js';
import {
  ZavorthOnDemandTranslationService,
  type TranslationProviderBridge,
} from '../../../src/services/localization/ZavorthOnDemandTranslationService.js';
import { ZavorthJsonSchemaRepairService } from '../../../src/services/llm/repair/ZavorthJsonSchemaRepairService.js';
import { en } from '../../../src/services/localization/catalogs/en.js';

function makeStorageDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-placeholder-'));
}

function firstPlaceholderLeafPath(node: unknown, prefix = ''): string | null {
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    const leafPath = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      const token = extractPlaceholders(value).find((candidate) => candidate.startsWith('{'));
      if (token) {
        return leafPath;
      }
    } else if (isRecordNode(value)) {
      const found = firstPlaceholderLeafPath(value, leafPath);
      if (found) {
        return found;
      }
    }
  }
  return null;
}

function getLeafAtPath(node: unknown, dottedPath: string): unknown {
  return dottedPath.split('.').reduce<unknown>((acc, segment) => (acc as Record<string, unknown>)?.[segment], node);
}

function firstTreeSection(catalog: unknown): { name: string; node: Record<string, unknown> } {
  for (const [name, node] of Object.entries(catalog as Record<string, unknown>)) {
    if (isRecordNode(node)) {
      return { name, node };
    }
  }
  throw new Error('test fixture: no tree section found in the catalog');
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

function stripFirstPlaceholder(node: Record<string, unknown>): boolean {
  for (const [key, value] of Object.entries(node)) {
    if (typeof value === 'string') {
      const token = extractPlaceholders(value).find((candidate) => candidate.startsWith('{'));
      if (token) {
        node[key] = value.replace(token, '');
        return true;
      }
    } else if (isRecordNode(value)) {
      if (stripFirstPlaceholder(value)) return true;
    }
  }
  return false;
}

/** Deep-clone `en` with its first single-brace placeholder removed. */
function corruptFirstPlaceholder(catalog: unknown): Record<string, unknown> {
  const clone = structuredClone(catalog) as unknown as Record<string, unknown>;
  if (!stripFirstPlaceholder(clone)) {
    throw new Error('test fixture: no single-brace placeholder found in the en catalog');
  }
  return clone;
}

describe('extractPlaceholders', () => {
  it('extracts single-brace tokens in order', () => {
    expect(extractPlaceholders('Approved {ref} ({choice}).')).toEqual(['{ref}', '{choice}']);
  });

  it('keeps duplicates so multiset drift stays detectable', () => {
    expect(extractPlaceholders('{count} of {count} tasks')).toEqual(['{count}', '{count}']);
  });

  it('extracts markup tags including closing tags', () => {
    expect(extractPlaceholders('<endpoint>Endpoint</endpoint>')).toEqual(['<endpoint>', '</endpoint>']);
  });

  it('extracts doubled mustache tokens as distinct tokens', () => {
    expect(extractPlaceholders('opencode config set baseUrl {{baseUrl}}')).toEqual(['{{baseUrl}}']);
  });

  it('extracts printf tokens', () => {
    expect(extractPlaceholders('%s of %d')).toEqual(['%s', '%d']);
  });

  it('ignores plain text and malformed placeholders', () => {
    expect(extractPlaceholders('No tokens here. { unclosed { 1 } {100}')).toEqual([]);
  });
});

describe('diffPlaceholders', () => {
  it('accepts translations that preserve every token', () => {
    const diff = diffPlaceholders('Approved {ref} ({choice}).', 'Aprovado {ref} ({choice}).');
    expect(diff.ok).toBe(true);
    expect(diff.missing).toEqual([]);
    expect(diff.added).toEqual([]);
  });

  it('reports lost tokens as missing', () => {
    const diff = diffPlaceholders('Load {count} items', 'Carregar itens');
    expect(diff.ok).toBe(false);
    expect(diff.missing).toEqual(['{count}']);
    expect(diff.added).toEqual([]);
  });

  it('reports invented tokens as added', () => {
    const diff = diffPlaceholders('Load items', 'Carregar {count} itens');
    expect(diff.ok).toBe(false);
    expect(diff.missing).toEqual([]);
    expect(diff.added).toEqual(['{count}']);
  });

  it('detects count drift between repeated tokens', () => {
    const diff = diffPlaceholders('{count} of {count}', 'de {count}');
    expect(diff.ok).toBe(false);
    expect(diff.missing).toEqual(['{count}']);
  });

  it('treats doubled and single-brace forms as different tokens', () => {
    const diff = diffPlaceholders('set {{baseUrl}}', 'set {baseUrl}');
    expect(diff.ok).toBe(false);
    expect(diff.missing).toEqual(['{{baseUrl}}']);
    expect(diff.added).toEqual(['{baseUrl}']);
  });

  it('flags tag drift', () => {
    const diff = diffPlaceholders('Go to <endpoint>Keys</endpoint>', 'Vá para <ponto>Chaves</ponto>');
    expect(diff.ok).toBe(false);
    expect(diff.missing).toEqual(['<endpoint>', '</endpoint>']);
    expect(diff.added).toEqual(['<ponto>', '</ponto>']);
  });
});

describe('collectPlaceholderViolations', () => {
  it('walks nested trees and reports shared keys only', () => {
    const source = { status: { ready: 'Ready {count}', done: 'Done' }, extra: 'Side {name}' };
    const translated = { status: { ready: 'Pronto', done: 'Feito' }, other: 'ignored' };
    const violations = collectPlaceholderViolations(source, translated);
    expect(violations).toHaveLength(1);
    expect(violations[0].key).toBe('status.ready');
    expect(violations[0].missing).toEqual(['{count}']);
  });

  it('ignores keys missing on the translated side (structural parity is owned by i18n:check)', () => {
    const source = { a: 'One {count}' };
    expect(collectPlaceholderViolations(source, {})).toEqual([]);
  });

  it('ignores leaves whose translated counterpart is not a string', () => {
    const source = { a: 'One {count}', b: { c: 'Two {n}' } };
    const translated = { a: 42, b: 'not a record' };
    expect(collectPlaceholderViolations(source, translated)).toEqual([]);
  });

  it('returns no violations for a faithful translation', () => {
    const source = { a: 'Alpha {x}', b: { c: 'Beta <tag>' } };
    const translated = { a: 'Alfa {x}', b: { c: 'Beta <tag>' } };
    expect(collectPlaceholderViolations(source, translated)).toEqual([]);
  });
});

describe('ZavorthOnDemandTranslationService placeholder gate', () => {
  let storageDir: string;

  beforeEach(() => {
    storageDir = makeStorageDir();
  });

  afterEach(() => {
    fs.rmSync(storageDir, { recursive: true, force: true });
  });

  it('degrades a placeholder-corrupting catalog leaf to English and keeps the rest translated', async () => {
    const prompts: string[] = [];
    let poisonedKey: string | null = null;
    let firstChunkKeys: readonly string[] = [];
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: {
        async completePrompt(prompt: string) {
          prompts.push(prompt);
          const source = JSON.parse(prompt.slice(prompt.indexOf('SOURCE JSON:\n') + 'SOURCE JSON:\n'.length)) as Record<string, string>;
          if (poisonedKey === null) {
            firstChunkKeys = Object.keys(source);
            poisonedKey = firstChunkKeys[firstChunkKeys.length - 1];
          }
          const translated: Record<string, string> = {};
          for (const [key, value] of Object.entries(source)) {
            if (key === poisonedKey) {
              continue;
            }
            translated[key] = `is:${value}`;
          }
          return JSON.stringify(translated);
        },
      },
    });

    const catalog = await service.getOrSynthesizeCatalog('is');
    expect(catalog).not.toBe(en);

    const poisonedLeaf = poisonedKey!;
    expect(poisonedLeaf).toBeTruthy();

    const composedRecord = catalog as unknown as Record<string, unknown>;
    const enRecord = en as unknown as Record<string, unknown>;
    const ownerName = Object.keys(composedRecord).find(
      (name) => getLeafAtPath(composedRecord[name], poisonedLeaf) !== undefined,
    );
    expect(ownerName).toBeTruthy();

    expect(getLeafAtPath(composedRecord[ownerName!], poisonedLeaf)).toBe(
      getLeafAtPath(enRecord[ownerName!], poisonedLeaf),
    );
    expect(prompts.length).toBeGreaterThan(1);
    expect(fs.existsSync(path.join(storageDir, 'is.json'))).toBe(false);
  });

  it('degrades a placeholder-corrupting section leaf to English after the retry and keeps faithful leaves', async () => {
    const calls = { count: 0 };
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: countingBridge(calls, { 'status.ready': 'Pronto', 'status.done': 'Feito' }),
    });

    const result = await service.getOrTranslateSection('es', 'gateway', {
      status: { ready: 'Ready {count}', done: 'Done' },
    });
    expect(result).toEqual({ status: { ready: 'Ready {count}', done: 'Feito' } });
    expect(calls.count).toBe(2);
    expect(fs.existsSync(path.join(storageDir, 'es.gateway.json'))).toBe(true);
  });

  it('drops placeholder-corrupting batch entries and keeps the faithful ones', async () => {
    const calls = { count: 0 };
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: countingBridge(calls, {
        'a.one': 'Alfa {count}',
        'a.two': 'Beta {nome}',
      }),
    });

    const result = await service.getOrTranslateStrings('fr', {
      'a.one': 'Alpha {count}',
      'a.two': 'Beta {name}',
    });
    expect(result).toEqual({ 'a.one': 'Alfa {count}' });
    expect(calls.count).toBe(2);

    const persisted = JSON.parse(
      fs.readFileSync(path.join(storageDir, 'fr.strings.json'), 'utf8'),
    ) as Record<string, string>;
    expect(persisted).toEqual({ 'a.one': 'Alfa {count}' });
  });

  it('returns the original text when a dynamic translation corrupts placeholders', async () => {
    const calls = { count: 0 };
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      providerBridge: countingBridge(calls, 'Carregar itens'),
    });

    const first = await service.translateDynamicText('Load {count} items', 'pt');
    expect(first).toBe('Load {count} items');
    expect(calls.count).toBe(1);

    // The corrupted translation must not be cached: the provider is consulted again.
    const second = await service.translateDynamicText('Load {count} items', 'pt');
    expect(second).toBe('Load {count} items');
    expect(calls.count).toBe(2);
  });

  it('caches dynamic translations that preserve placeholders', async () => {
    const calls = { count: 0 };
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      providerBridge: countingBridge(calls, 'Carregar {count} itens'),
    });

    await service.translateDynamicText('Load {count} items', 'pt');
    await service.translateDynamicText('Load {count} items', 'pt');
    expect(calls.count).toBe(1);
  });

  it('rejects a placeholder-corrupting cached section and self-heals via synthesis', async () => {
    const calls = { count: 0 };
    const corruptedPath = firstPlaceholderLeafPath(en);
    expect(corruptedPath).not.toBeNull();
    const sectionName = corruptedPath!.split('.')[0];
    const sectionNode = structuredClone((en as unknown as Record<string, unknown>)[sectionName]) as Record<string, unknown>;
    if (!stripFirstPlaceholder(sectionNode)) {
      throw new Error('test fixture: no placeholder found in the target section');
    }
    fs.writeFileSync(
      path.join(storageDir, `sv.${sectionName}.json`),
      JSON.stringify(sectionNode),
      'utf8',
    );

    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: {
        async completePrompt(prompt: string) {
          calls.count += 1;
          const source = JSON.parse(prompt.slice(prompt.indexOf('SOURCE JSON:\n') + 'SOURCE JSON:\n'.length)) as Record<string, string>;
          const translated: Record<string, string> = {};
          for (const [key, value] of Object.entries(source)) {
            translated[key] = key === 'save' ? 'Spara' : `sv:${value}`;
          }
          return JSON.stringify(translated);
        },
      },
    });

    const catalog = await service.getOrSynthesizeCatalog('sv');
    expect(catalog.common.save).toBe('Spara');
    const relativeCorruptedPath = corruptedPath!.slice(sectionName.length + 1);
    expect(getLeafAtPath((catalog as unknown as Record<string, unknown>)[sectionName], relativeCorruptedPath)).toBe(
      `sv:${getLeafAtPath((en as unknown as Record<string, unknown>)[sectionName], relativeCorruptedPath)}`,
    );
    expect(calls.count).toBeGreaterThan(0);

    const persisted = JSON.parse(
      fs.readFileSync(path.join(storageDir, `sv.${sectionName}.json`), 'utf8'),
    ) as { schema?: number };
    expect(persisted.schema).toBe(2);
  });

  it('falls back to English when a cached disk catalog corrupts placeholders and no bridge is present', async () => {
    fs.writeFileSync(
      path.join(storageDir, 'is.json'),
      JSON.stringify(corruptFirstPlaceholder(en)),
      'utf8',
    );

    const service = new ZavorthOnDemandTranslationService({ storageDir });
    const catalog = await service.getOrSynthesizeCatalog('is');
    expect(catalog).toBe(en);
  });

  it('rejects a placeholder-corrupting section cached on disk and re-synthesizes', async () => {
    const calls = { count: 0 };
    fs.writeFileSync(
      path.join(storageDir, 'es.gateway.json'),
      JSON.stringify({ status: { ready: 'Pronto' } }),
      'utf8',
    );

    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: countingBridge(calls, { 'status.ready': 'Listo {count}' }),
    });

    const result = await service.getOrTranslateSection('es', 'gateway', {
      status: { ready: 'Ready {count}' },
    });
    expect(result).toEqual({ status: { ready: 'Listo {count}' } });
    expect(calls.count).toBe(1);

    const persisted = JSON.parse(
      fs.readFileSync(path.join(storageDir, 'es.gateway.json'), 'utf8'),
    ) as { schema?: number; section?: Record<string, unknown> };
    expect(persisted.schema).toBe(2);
    expect(persisted.section).toMatchObject({ status: { ready: 'Listo {count}' } });
  });

  it('drops provider-invented keys and persists only requested translations', async () => {
    const calls = { count: 0 };
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: countingBridge(calls, {
        'a.one': 'Alfa',
        'a.ghost': 'Assombração',
      }),
    });

    const result = await service.getOrTranslateStrings('fr', { 'a.one': 'Alpha' });
    expect(result).toEqual({ 'a.one': 'Alfa' });

    const persisted = JSON.parse(
      fs.readFileSync(path.join(storageDir, 'fr.strings.json'), 'utf8'),
    ) as Record<string, string>;
    expect(persisted).toEqual({ 'a.one': 'Alfa' });
  });
});
