import { describe, it, expect } from '@jest/globals';

import {
  classifyCatalogGenerationOutcome,
  countCatalogLeafComparison,
} from '../../src/presentation/cli/LocaleCli.js';
import { ZavorthLlmTranslationBridge } from '../../src/i18n/localization/ZavorthLlmTranslationBridge.js';
import {
  ZavorthLlmRuntimeService,
  type ZavorthLlmSynthesisResult,
} from '../../src/domain/providers/application/services/ZavorthLlmRuntimeService.js';

/**
 * Deterministic runtime stand-in for the injectable runtime seam the bridge
 * documents: routing facts come from the synthesis result it returns.
 */
class ScriptedLlmRuntime extends ZavorthLlmRuntimeService {
  public constructor(private readonly scriptedResult: ZavorthLlmSynthesisResult) {
    super();
  }

  public override async synthesize(): Promise<ZavorthLlmSynthesisResult> {
    return this.scriptedResult;
  }
}

function scriptedResult(overrides: Partial<ZavorthLlmSynthesisResult> = {}): ZavorthLlmSynthesisResult {
  return {
    content: 'ok',
    providerName: 'stub-provider',
    modelName: 'stub-model',
    inputTokens: 1,
    outputTokens: 1,
    ...overrides,
  };
}

describe('locale add evidence-based outcome classification', () => {
  it('counts catalog leaves recursively and reports identical vs translated', () => {
    const baseline = { a: { one: 'Save', two: 'Cancel' }, b: 'Hello' };
    const candidate = { a: { one: 'Salvar', two: 'Cancel' }, b: 'Hello' };
    expect(countCatalogLeafComparison(baseline, candidate)).toEqual({ totalLeaves: 3, identicalLeaves: 2 });
  });

  it('treats missing candidate leaves as untranslated', () => {
    expect(countCatalogLeafComparison({ a: 'Save' }, {})).toEqual({ totalLeaves: 1, identicalLeaves: 0 });
  });

  it('flags an all-English result with zero cache change as an untranslated fallback', () => {
    expect(
      classifyCatalogGenerationOutcome({
        totalLeaves: 10,
        identicalLeaves: 10,
        changedCacheFiles: 0,
        preExistingCacheFiles: 0,
        providerCalls: 0,
        catalogBackedLocale: false,
      }),
    ).toEqual({ kind: 'untranslated-fallback' });
  });

  it('classifies a catalog-backed locale served without AI as catalog-served', () => {
    expect(
      classifyCatalogGenerationOutcome({
        totalLeaves: 10,
        identicalLeaves: 2,
        changedCacheFiles: 0,
        preExistingCacheFiles: 0,
        providerCalls: 0,
        catalogBackedLocale: true,
      }),
    ).toEqual({ kind: 'catalog-served', translatedLeaves: 8, totalLeaves: 10 });
  });

  it('classifies a zero-provider-call run over pre-existing cache as cache-served', () => {
    expect(
      classifyCatalogGenerationOutcome({
        totalLeaves: 10,
        identicalLeaves: 2,
        changedCacheFiles: 0,
        preExistingCacheFiles: 15,
        providerCalls: 0,
        catalogBackedLocale: false,
      }),
    ).toEqual({ kind: 'cache-served', translatedLeaves: 8, totalLeaves: 10 });
  });

  it('classifies a zero-call run without cache files as memory-served', () => {
    expect(
      classifyCatalogGenerationOutcome({
        totalLeaves: 10,
        identicalLeaves: 2,
        changedCacheFiles: 0,
        preExistingCacheFiles: 0,
        providerCalls: 0,
        catalogBackedLocale: false,
      }),
    ).toEqual({ kind: 'memory-served', translatedLeaves: 8, totalLeaves: 10 });
  });

  it('reports provider runs without cache updates as translated with zero persisted files', () => {
    expect(
      classifyCatalogGenerationOutcome({
        totalLeaves: 10,
        identicalLeaves: 2,
        changedCacheFiles: 0,
        preExistingCacheFiles: 3,
        providerCalls: 6,
        catalogBackedLocale: false,
      }),
    ).toEqual({ kind: 'translated', translatedLeaves: 8, totalLeaves: 10, changedCacheFiles: 0 });
  });

  it('reports new or rewritten cache files as a translated run', () => {
    expect(
      classifyCatalogGenerationOutcome({
        totalLeaves: 10,
        identicalLeaves: 1,
        changedCacheFiles: 7,
        preExistingCacheFiles: 0,
        providerCalls: 4,
        catalogBackedLocale: false,
      }),
    ).toEqual({ kind: 'translated', translatedLeaves: 9, totalLeaves: 10, changedCacheFiles: 7 });
  });
});

describe('ZavorthLlmTranslationBridge observed route facts', () => {
  it('exposes the route of the latest completed call and counts every invocation', async () => {
    const bridge = new ZavorthLlmTranslationBridge(undefined, undefined, new ScriptedLlmRuntime(scriptedResult()));
    expect(bridge.getLastRoute()).toEqual({ calls: 0 });

    await bridge.completePrompt('prompt-a');
    await bridge.completePrompt('prompt-b');

    expect(bridge.getLastRoute()).toEqual({ providerName: 'stub-provider', modelName: 'stub-model', calls: 2 });
  });

  it('omits route fields the runtime did not report', async () => {
    const bridge = new ZavorthLlmTranslationBridge(
      undefined,
      undefined,
      new ScriptedLlmRuntime(scriptedResult({ modelName: null })),
    );
    await bridge.completePrompt('prompt');
    expect(bridge.getLastRoute()).toEqual({ providerName: 'stub-provider', calls: 1 });
  });

  it('emits prompts to stderr only when ZAVORTH_I18N_DEBUG is set, capped at 600 chars', async () => {
    const previousDebug = process.env.ZAVORTH_I18N_DEBUG;
    const stderrWrite = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
    try {
      process.env.ZAVORTH_I18N_DEBUG = '';
      const silentBridge = new ZavorthLlmTranslationBridge(undefined, undefined, new ScriptedLlmRuntime(scriptedResult()));
      await silentBridge.completePrompt('quiet prompt');
      expect(stderrWrite).not.toHaveBeenCalled();

      process.env.ZAVORTH_I18N_DEBUG = '1';
      const debugBridge = new ZavorthLlmTranslationBridge(undefined, undefined, new ScriptedLlmRuntime(scriptedResult()));
      const longPrompt = 'x'.repeat(700);
      await debugBridge.completePrompt(longPrompt);
      await debugBridge.completePrompt('short prompt');

      const firstEmission = String(stderrWrite.mock.calls[0]?.[0]);
      const expectedPrefix = '[i18n:debug:prompt] ';
      expect(firstEmission.startsWith(expectedPrefix)).toBe(true);
      expect(firstEmission.endsWith('…[truncated]\n')).toBe(true);
      expect(firstEmission.length).toBe(expectedPrefix.length + 600 + '…[truncated]\n'.length);
      const secondEmission = String(stderrWrite.mock.calls[1]?.[0]);
      expect(secondEmission).toBe('[i18n:debug:prompt] short prompt\n');
    } finally {
      stderrWrite.mockRestore();
      if (previousDebug === undefined) {
        delete process.env.ZAVORTH_I18N_DEBUG;
      } else {
        process.env.ZAVORTH_I18N_DEBUG = previousDebug;
      }
    }
  });
});
