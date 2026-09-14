import {
  AgentRuntimeLlmPort,
  createDefaultDiscoveryLlmPort,
  isLocalLlmModel,
  resolveDiscoveryLlmModel,
  type LlmCompletionPort,
} from '../../../src/ai-gateway/shared/services/cli-runtime/cliDiscoveryLlmPort.js';
import {
  assertNoAbsolutePaths,
  redactCandidatesForLlm,
  redactPathLikeText,
  sanitizeVersionHint,
} from '../../../src/ai-gateway/shared/services/cli-runtime/cliDiscoveryRedaction.js';
import { extractJsonObject, sanitizeLlmNameList } from '../../../src/ai-gateway/shared/services/cli-runtime/cliDiscoveryNames.js';
import { expandWithLlm } from '../../../src/ai-gateway/shared/services/cli-runtime/cliDiscoveryLlmExpander.js';
import { adjudicateWithLlm } from '../../../src/ai-gateway/shared/services/cli-runtime/cliDiscoveryLlmAdjudicator.js';
import { searchWithLlm } from '../../../src/ai-gateway/shared/services/cli-runtime/cliDiscoveryLlmPipeline.js';
import {
  registerDiscoverySource,
  unregisterDiscoverySource,
} from '../../../src/ai-gateway/shared/services/cli-runtime/cliDiscoverySources.js';
import type { RankedCliCandidate } from '../../../src/ai-gateway/shared/services/cli-runtime/cliDiscoveryOrchestrator.js';

function stubPort(handler: (system: string, user: string) => string | null): LlmCompletionPort {
  return {
    id: 'stub',
    isLocal: true,
    completeText: async ({ system, user }) => handler(system, user),
  };
}

function stubEvidence(sourceId: string, candidatePath: string, observedName: string) {
  return { sourceId, candidatePath, observedName, matchKind: 'exact' as const, hint: null };
}

function ranked(candidatePath: string, score: number, sourceId = 'path'): RankedCliCandidate {
  return {
    candidatePath,
    realpath: candidatePath,
    observedName: candidatePath,
    score,
    evidences: [{ sourceId, candidatePath, observedName: candidatePath, matchKind: 'exact', hint: null }],
  };
}

describe('P4 LLM port', () => {
  it('resolves model from explicit value then env, never hardcoded', () => {
    delete process.env.ZAVORTH_DISCOVERY_LLM_MODEL;
    expect(resolveDiscoveryLlmModel()).toBeNull();
    expect(resolveDiscoveryLlmModel('my-model')).toBe('my-model');
    process.env.ZAVORTH_DISCOVERY_LLM_MODEL = 'env-model';
    try {
      expect(resolveDiscoveryLlmModel()).toBe('env-model');
      expect(resolveDiscoveryLlmModel('explicit')).toBe('explicit');
    } finally {
      delete process.env.ZAVORTH_DISCOVERY_LLM_MODEL;
    }
  });

  it('detects local models without a list', () => {
    expect(isLocalLlmModel('ollama/llama3')).toBe(true);
    expect(isLocalLlmModel('http://localhost:11434/model')).toBe(true);
    expect(isLocalLlmModel('gpt-4o')).toBe(false);
  });

  it('refuses to build the default port unless explicitly enabled with a model', () => {
    delete process.env.ZAVORTH_DISCOVERY_LLM;
    delete process.env.ZAVORTH_DISCOVERY_LLM_MODEL;
    expect(createDefaultDiscoveryLlmPort()).toBeNull();
    process.env.ZAVORTH_DISCOVERY_LLM = '1';
    try {
      expect(createDefaultDiscoveryLlmPort()).toBeNull();
    } finally {
      delete process.env.ZAVORTH_DISCOVERY_LLM;
    }
  });

  it('returns null on timeout or empty content instead of throwing', async () => {
    const hangingRuntime = { complete: () => new Promise(() => undefined) } as never;
    const port = new AgentRuntimeLlmPort(hangingRuntime, 'stub-model');
    expect(await port.completeText({ system: 's', user: 'u', timeoutMs: 200 })).toBeNull();
    const failing = new AgentRuntimeLlmPort(
      { complete: async () => { throw new Error('nope'); } } as never,
      'stub-model',
    );
    expect(await failing.completeText({ system: 's', user: 'u', timeoutMs: 200 })).toBeNull();
    const empty = new AgentRuntimeLlmPort(
      { complete: async () => ({ content: '   ' }) } as never,
      'stub-model',
    );
    expect(await empty.completeText({ system: 's', user: 'u', timeoutMs: 200 })).toBeNull();
  });
});

describe('P4 redaction boundary', () => {
  it('strips absolute paths but keeps names and scores', () => {
    const table = redactCandidatesForLlm([
      ranked('C:/Users/operator/AppData/code.exe', 0.95, 'path'),
      ranked('/home/operator/.local/bin/tool', 0.7, 'npm'),
    ]);
    expect(table).toHaveLength(2);
    expect(table[0].observedName).toBe('code.exe');
    expect(table[1].observedName).toBe('tool');
    expect(assertNoAbsolutePaths(table)).toBe(true);
  });

  it('redacts home dirs and path-like tokens from utterances', () => {
    const redacted = redactPathLikeText('find aider in C:/tools and ~/bin please');
    expect(redacted).not.toContain('C:/tools');
    expect(redacted).not.toContain('~/bin');
    expect(redacted).toContain('aider');
  });

  it('sanitizes version hints down to name plus version', () => {
    expect(sanitizeVersionHint('pipx 0.86.1 (home: C:/Users/x)')).toBe('pipx 0.86.1');
    expect(sanitizeVersionHint('npm 1.2.3')).toBe('npm 1.2.3');
    expect(sanitizeVersionHint(null)).toBeNull();
    expect(sanitizeVersionHint('')).toBeNull();
  });
});

describe('P4 shared JSON extraction and name sanitation', () => {
  it('extracts JSON from plain, fenced and embedded prose', () => {
    expect(extractJsonObject('{"a":1}')).toEqual({ a: 1 });
    expect(extractJsonObject('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJsonObject('here you go {"a":1} done')).toEqual({ a: 1 });
    expect(extractJsonObject('no json here')).toBeNull();
    expect(extractJsonObject('')).toBeNull();
  });

  it('sanitizes LLM name lists through the deterministic normalizer', () => {
    expect(sanitizeLlmNameList(['Aider.Chat', '../../etc/passwd', 42, 'ok-tool'])).toEqual([
      'aider-chat',
      'ok-tool',
    ]);
    expect(sanitizeLlmNameList('not-an-array')).toEqual([]);
  });
});

describe('P4 LLM-A expander', () => {
  it('merges LLM variants with deterministic priority on union', async () => {
    const port = stubPort(() => '{"variants":["aider-chat","fancy-tool"],"categoryHints":["code"],"clarifyQuestion":null}');
    const result = await expandWithLlm('aider', port);
    expect(result.usedLlm).toBe(true);
    expect(result.variants).toContain('aider-chat');
    expect(result.categoryHints).toEqual(['code']);
  });

  it('falls back silently on garbage, errors and absence', async () => {
    expect((await expandWithLlm('aider', stubPort(() => 'not json'))).usedLlm).toBe(false);
    expect((await expandWithLlm('aider', stubPort(() => null))).usedLlm).toBe(false);
    expect((await expandWithLlm('aider', null)).usedLlm).toBe(false);
    expect((await expandWithLlm('   ', stubPort(() => '{"variants":["x"]}'))).usedLlm).toBe(false);
  });
});

describe('P4 LLM-F adjudicator', () => {
  const candidates = [ranked('C:/tools/aider.exe', 0.95), ranked('C:/tools/other.exe', 0.5)];

  it('accepts a grounded verdict citing real evidence', async () => {
    const port = stubPort(() =>
      '{"verdict":"single-clear","recommendedIndex":0,"reasons":[{"evidenceIndex":0,"note":"exact name, high score"}]}',
    );
    const result = await adjudicateWithLlm('aider', candidates, new Map(), port);
    expect(result.usedLlm).toBe(true);
    expect(result.verdict).toBe('single-clear');
    expect(result.recommendedIndex).toBe(0);
    expect(result.reasons).toHaveLength(1);
  });

  it('falls back when the index is out of range', async () => {
    const port = stubPort(() => '{"verdict":"single-clear","recommendedIndex":9,"reasons":[]}');
    const result = await adjudicateWithLlm('aider', candidates, new Map(), port);
    expect(result.usedLlm).toBe(false);
    expect(result.verdict).toBe('single-clear');
  });

  it('drops uncited reasons but keeps the verdict', async () => {
    const port = stubPort(() =>
      '{"verdict":"ambiguous","recommendedIndex":null,"reasons":[{"evidenceIndex":99,"note":"ghost"},{"evidenceIndex":1,"note":"close second"}]}',
    );
    const result = await adjudicateWithLlm('aider', candidates, new Map(), port);
    expect(result.usedLlm).toBe(true);
    expect(result.reasons).toEqual([{ evidenceIndex: 1, note: 'close second' }]);
  });

  it('falls back to deterministic without a port', async () => {
    const result = await adjudicateWithLlm('aider', candidates, new Map(), null);
    expect(result.usedLlm).toBe(false);
    expect(result.verdict).toBe('single-clear');
  });
});

describe('P4 LLM pipeline end-to-end with stubs', () => {
  const stubIds = ['p4-stub-evidence', 'p4-stub-slow'];

  afterEach(() => {
    for (const id of stubIds) unregisterDiscoverySource(id);
  });

  it('runs expansion, collection and adjudication with the port', async () => {
    registerDiscoverySource({
      id: 'p4-stub-evidence',
      reliability: 0.9,
      tier: 'fast',
      discover: async () => [stubEvidence('p4-stub-evidence', 'C:/tools/zeptyl.exe', 'zeptyl')],
    });
    const port = stubPort((system) => {
      if (system.includes('translate')) {
        return '{"variants":["zeptyl"],"categoryHints":[],"clarifyQuestion":null}';
      }
      return '{"verdict":"single-clear","recommendedIndex":0,"reasons":[{"evidenceIndex":0,"note":"only hit"}]}';
    });
    const result = await searchWithLlm('zeptyl', {
      port,
      budgetMs: 15000,
      timeoutMs: 5000,
      maxRequeries: 0,
    });
    expect(result.llm.expanderUsed).toBe(true);
    expect(result.llm.adjudicatorUsed).toBe(true);
    expect(result.candidates[0]?.candidatePath).toBe('C:/tools/zeptyl.exe');
    expect(result.adjudication.verdict).toBe('single-clear');
  });

  it('re-queries with LLM-suggested variants and stops at the cap', async () => {
    let calls = 0;
    registerDiscoverySource({
      id: 'p4-stub-evidence',
      reliability: 0.9,
      tier: 'fast',
      discover: async (context) => {
        calls += 1;
        if (context.variants.includes('zep-x9')) {
          return [stubEvidence('p4-stub-evidence', 'C:/tools/zep-x9.exe', 'zep-x9')];
        }
        return [];
      },
    });
    const port = stubPort((system, user) => {
      if (system.includes('translate')) return '{"variants":["zep"],"categoryHints":[],"clarifyQuestion":null}';
      if (user.includes('zep-x9')) {
        return '{"verdict":"single-clear","recommendedIndex":0,"reasons":[{"evidenceIndex":0,"note":"found"}]}';
      }
      return '{"verdict":"requery","recommendedIndex":null,"reasons":[],"requeryVariants":["zep-x9"],"diagnosis":"nothing yet"}';
    });
    const result = await searchWithLlm('zep', {
      port,
      budgetMs: 20000,
      timeoutMs: 5000,
      maxRequeries: 2,
    });
    expect(result.llm.requeries).toBe(1);
    expect(result.candidates.some((candidate) => candidate.candidatePath === 'C:/tools/zep-x9.exe')).toBe(true);
    expect(calls).toBeGreaterThanOrEqual(2);
  });

  it('degrades to fully deterministic when the port is absent', async () => {
    registerDiscoverySource({
      id: 'p4-stub-evidence',
      reliability: 0.9,
      tier: 'fast',
      discover: async () => [stubEvidence('p4-stub-evidence', 'C:/tools/zeptyl.exe', 'zeptyl')],
    });
    const result = await searchWithLlm('zeptyl', { port: null, budgetMs: 15000, timeoutMs: 5000 });
    expect(result.llm.expanderUsed).toBe(false);
    expect(result.llm.adjudicatorUsed).toBe(false);
    expect(result.candidates[0]?.candidatePath).toBe('C:/tools/zeptyl.exe');
  });

  it('prefetches the slow tier once per round instead of once per variant', async () => {
    let slowCalls = 0;
    registerDiscoverySource({
      id: 'p4-stub-slow',
      reliability: 0.7,
      tier: 'slow',
      discover: async () => {
        slowCalls += 1;
        return [];
      },
    });
    registerDiscoverySource({
      id: 'p4-stub-evidence',
      reliability: 0.9,
      tier: 'fast',
      discover: async () => [stubEvidence('p4-stub-evidence', 'C:/tools/zeptyl.exe', 'zeptyl')],
    });
    const port = stubPort(() => '{"variants":[" unlikely-name-xyz"],"categoryHints":[],"clarifyQuestion":null}');
    await searchWithLlm('zeptyl multi word query here', {
      port,
      budgetMs: 20000,
      timeoutMs: 4000,
      maxRequeries: 0,
    });
    // 4+ variants searched, but the slow tier ran exactly once (union prefetch).
    expect(slowCalls).toBe(1);
  });
});
