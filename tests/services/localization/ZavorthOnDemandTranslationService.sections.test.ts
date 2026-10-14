import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  ZavorthOnDemandTranslationService,
  type TranslationProviderBridge,
} from '../../../src/services/localization/ZavorthOnDemandTranslationService.js';
import { ZavorthJsonSchemaRepairService } from '../../../src/domain/providers/infrastructure/llm/repair/ZavorthJsonSchemaRepairService.js';

const SOURCE_MARKER = 'SOURCE JSON:\n';

function parsePromptSource(prompt: string): Record<string, string> {
  return JSON.parse(prompt.slice(prompt.indexOf(SOURCE_MARKER) + SOURCE_MARKER.length)) as Record<string, string>;
}

function echoBridge(
  prompts: string[],
  transform: (key: string, value: string) => string,
): TranslationProviderBridge {
  return {
    async completePrompt(prompt: string) {
      prompts.push(prompt);
      const source = parsePromptSource(prompt);
      const translated: Record<string, string> = {};
      for (const [key, value] of Object.entries(source)) {
        translated[key] = transform(key, value);
      }
      return JSON.stringify(translated);
    },
  };
}

describe('ZavorthOnDemandTranslationService per-key section engine', () => {
  let storageDir: string;

  beforeEach(() => {
    storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-sections-'));
  });

  afterEach(() => {
    fs.rmSync(storageDir, { recursive: true, force: true });
  });

  it('degrades a single invalid leaf to English while keeping the rest of the section translated', async () => {
    const prompts: string[] = [];
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: echoBridge(prompts, (key, value) =>
        key === 'bad' ? 'Lost placeholder' : `ko:${value}`,
      ),
    });

    const section = await service.getOrTranslateSection('ko', 'test', {
      good: 'Keep {count}',
      bad: 'Keep {count}',
    });

    expect(section).not.toBeNull();
    expect(section!.good).toBe('ko:Keep {count}');
    expect(section!.bad).toBe('Keep {count}');
    expect(prompts.length).toBe(2);
  });

  it('recovers a violated leaf through the targeted retry prompt', async () => {
    const prompts: string[] = [];
    let attempt = 0;
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: {
        async completePrompt(prompt: string) {
          prompts.push(prompt);
          const source = parsePromptSource(prompt);
          const translated: Record<string, string> = {};
          for (const [key, value] of Object.entries(source)) {
            translated[key] = key === 'flaky' && attempt === 0 ? 'missing placeholder' : `ko:${value}`;
          }
          attempt += 1;
          return JSON.stringify(translated);
        },
      },
    });

    const section = await service.getOrTranslateSection('ko', 'retry', {
      flaky: 'Keep {count}',
    });

    expect(section).not.toBeNull();
    expect(section!.flaky).toBe('ko:Keep {count}');
    expect(prompts.length).toBe(2);
    expect(prompts[1]).toContain('failed validation');
  });

  it('translates only the pending delta when the source gains or edits keys', async () => {
    const prompts: string[] = [];
    const authoring = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: echoBridge([], (_key, value) => `hi:${value}`),
    });
    await authoring.getOrTranslateSection('hi', 'delta', {
      stable: 'Stable',
      edited: 'Original copy',
    });

    const updater = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: echoBridge(prompts, (_key, value) => `hi2:${value}`),
    });
    const section = await updater.getOrTranslateSection('hi', 'delta', {
      stable: 'Stable',
      edited: 'New English copy',
      added: 'Brand new',
    });

    expect(section).not.toBeNull();
    expect(section!.stable).toBe('hi:Stable');
    expect(section!.edited).toBe('hi2:New English copy');
    expect(section!.added).toBe('hi2:Brand new');
    expect(prompts).toHaveLength(1);
    expect(Object.keys(parsePromptSource(prompts[0])).sort()).toEqual(['added', 'edited']);
  });

  it('migrates a legacy raw section cache per leaf and upgrades it to the envelope format', async () => {
    fs.writeFileSync(
      path.join(storageDir, 'zh-hant.legacy.json'),
      JSON.stringify({ good: 'Retain {count}', bad: 'Without placeholder' }),
      'utf8',
    );
    const prompts: string[] = [];
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: echoBridge(prompts, (_key, value) => `zh-hant:${value}`),
    });

    const section = await service.getOrTranslateSection('zh-hant', 'legacy', {
      good: 'Keep {count}',
      bad: 'Keep {count}',
    });

    expect(section).not.toBeNull();
    expect(section!.good).toBe('Retain {count}');
    expect(section!.bad).toBe('zh-hant:Keep {count}');
    expect(Object.keys(parsePromptSource(prompts[0]))).toEqual(['bad']);

    const persisted = JSON.parse(
      fs.readFileSync(path.join(storageDir, 'zh-hant.legacy.json'), 'utf8'),
    ) as { schema?: number };
    expect(persisted.schema).toBe(2);
  });

  it('serves persisted sections offline without a provider and degrades pending keys to English', async () => {
    const authoring = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: echoBridge([], (_key, value) => `no:${value}`),
    });
    await authoring.getOrTranslateSection('no', 'offline', {
      known: 'Known copy',
    });

    const offline = new ZavorthOnDemandTranslationService({ storageDir });
    const section = await offline.getOrTranslateSection('no', 'offline', {
      known: 'Known copy',
      fresh: 'Fresh copy',
    });

    expect(section).not.toBeNull();
    expect(section!.known).toBe('no:Known copy');
    expect(section!.fresh).toBe('Fresh copy');
  });

  it('returns null when the provider throws for a section that has nothing reusable', async () => {
    let calls = 0;
    const service = new ZavorthOnDemandTranslationService({
      storageDir,
      jsonRepairService: new ZavorthJsonSchemaRepairService(),
      providerBridge: {
        async completePrompt() {
          calls += 1;
          throw new Error('provider unavailable');
        },
      },
    });

    const section = await service.getOrTranslateSection('ko', 'throwing', {
      welcome: 'Welcome',
    });
    expect(section).toBeNull();
    expect(calls).toBe(1);
    expect(fs.existsSync(path.join(storageDir, 'ko.throwing.json'))).toBe(false);
  });
});
