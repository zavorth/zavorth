import { describe, it, expect, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  ZavorthOnDemandTranslationService,
  type TranslationProviderBridge,
} from '../../../src/services/localization/ZavorthOnDemandTranslationService.js';
import { ZavorthJsonSchemaRepairService } from '../../../src/domain/providers/infrastructure/llm/repair/ZavorthJsonSchemaRepairService.js';
import { en } from '../../../src/services/localization/catalogs/en.js';

function makeStorageDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-on-demand-'));
}

function countingBridge(
  calls: { count: number },
  response: unknown,
): TranslationProviderBridge {
  return {
    async completePrompt() {
      calls.count += 1;
      return typeof response === 'string' ? response : JSON.stringify(response);
    },
  };
}

describe('ZavorthOnDemandTranslationService synthesis and persistence', () => {
  let storageDir: string;

  beforeEach(() => {
    storageDir = makeStorageDir();
  });

  afterEach(() => {
    fs.rmSync(storageDir, { recursive: true, force: true });
  });

  it('returns the base English catalog when no provider bridge is present and nothing is persisted', async () => {
    const service = new ZavorthOnDemandTranslationService({ storageDir });
    const catalog = await service.getOrSynthesizeCatalog('is');
    expect(catalog).toBe(en);
    expect(fs.existsSync(path.join(storageDir, 'is.json'))).toBe(false);
  });

  it('synthesizes a missing catalog section by section with chunked prompts and persists each section', async () => {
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
            translated[key] = `is:${value}`;
          }
          return JSON.stringify(translated);
        },
      },
    });

    const catalog = await service.getOrSynthesizeCatalog('is');
    expect(catalog).not.toBe(en);
    expect(catalog.common.save).toBe(`is:${en.common.save}`);
    expect(fs.existsSync(path.join(storageDir, 'is.common.json'))).toBe(true);
    expect(prompts.length).toBeGreaterThan(1);

    for (const prompt of prompts) {
      const source = JSON.parse(prompt.slice(prompt.indexOf('SOURCE JSON:\n') + 'SOURCE JSON:\n'.length)) as Record<string, string>;
      expect(Object.keys(source).length).toBeLessThanOrEqual(30);
    }

    const callsBefore = prompts.length;
    const secondCall = await service.getOrSynthesizeCatalog('is');
    expect(secondCall.common.save).toBe(`is:${en.common.save}`);
    expect(prompts.length).toBe(callsBefore);
  });

  it('resolves previously synthesized catalogs offline from disk alone', async () => {
    const authoringService = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: {
        async completePrompt(prompt: string) {
          const source = JSON.parse(prompt.slice(prompt.indexOf('SOURCE JSON:\n') + 'SOURCE JSON:\n'.length)) as Record<string, string>;
          const translated: Record<string, string> = {};
          for (const [key, value] of Object.entries(source)) {
            translated[key] = `sv:${value}`;
          }
          return JSON.stringify(translated);
        },
      },
    });
    await authoringService.getOrSynthesizeCatalog('sv');

    const offlineService = new ZavorthOnDemandTranslationService({ storageDir });
    const catalog = await offlineService.getOrSynthesizeCatalog('sv');
    expect(catalog.common.save).toBe(`sv:${en.common.save}`);
  });

  it('caches dynamic text translations in memory per locale pair', async () => {
    const calls = { count: 0 };
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      providerBridge: countingBridge(calls, 'Modo de depuração avançado'),
    });

    const first = await service.translateDynamicText('Advanced Debug Mode', 'pt');
    expect(first).toBe('Modo de depuração avançado');
    expect(calls.count).toBe(1);

    const second = await service.translateDynamicText('Advanced Debug Mode', 'pt');
    expect(second).toBe('Modo de depuração avançado');
    expect(calls.count).toBe(1);
  });

  it('synthesizes missing strings once and serves repeat requests from the persisted map', async () => {
    const calls = { count: 0 };
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: countingBridge(calls, { 'greeting.title': 'Bonjour' }),
    });

    const first = await service.getOrTranslateStrings('fr', { 'greeting.title': 'Hello' });
    expect(first['greeting.title']).toBe('Bonjour');
    expect(calls.count).toBe(1);
    expect(fs.existsSync(path.join(storageDir, 'fr.strings.json'))).toBe(true);

    // Regression guard: repeat requests resolve from the persisted map and
    // must not re-invoke the translation backend.
    const second = await service.getOrTranslateStrings('fr', { 'greeting.title': 'Hello' });
    expect(second['greeting.title']).toBe('Bonjour');
    expect(calls.count).toBe(1);
  });

  it('translates only entries missing from the persisted map and merges the result', async () => {
    const calls = { count: 0 };
    const persistedPath = path.join(storageDir, 'fr.strings.json');
    fs.writeFileSync(persistedPath, JSON.stringify({ 'greeting.title': 'Bonjour' }), 'utf8');

    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: countingBridge(calls, { 'farewell.title': 'Au revoir' }),
    });

    const merged = await service.getOrTranslateStrings('fr', {
      'greeting.title': 'Hello',
      'farewell.title': 'Goodbye',
    });
    expect(merged['greeting.title']).toBe('Bonjour');
    expect(merged['farewell.title']).toBe('Au revoir');
    expect(JSON.parse(fs.readFileSync(persistedPath, 'utf8'))).toMatchObject({
      'greeting.title': 'Bonjour',
      'farewell.title': 'Au revoir',
    });
    expect(calls.count).toBe(1);
  });

  it('never calls a provider when no bridge is configured (offline-safe default)', async () => {
    const service = new ZavorthOnDemandTranslationService({ storageDir });
    const result = await service.getOrTranslateStrings('de', { 'a.b': 'Hello' });
    expect(result).toEqual({});
  });

  it('falls back to null (English at the caller) when the provider throws, without persisting', async () => {
    const calls = { count: 0 };
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: {
        async completePrompt() {
          calls.count += 1;
          throw new Error('provider unavailable');
        },
      },
    });

    const result = await service.getOrTranslateSection('es', 'gateway', {
      welcome: 'Welcome',
      status: { ready: 'Ready' },
    });
    expect(result).toBeNull();
    expect(calls.count).toBe(1);
    expect(fs.existsSync(path.join(storageDir, 'es.gateway.json'))).toBe(false);
  });

  it('falls back to null when provider output fails message-tree validation', async () => {
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: countingBridge({ count: 0 }, { nested: { invalid: 42 } }),
    });

    const result = await service.getOrTranslateSection('it', 'gateway', { welcome: 'Welcome' });
    expect(result).toBeNull();
    expect(fs.existsSync(path.join(storageDir, 'it.gateway.json'))).toBe(false);
  });
});
