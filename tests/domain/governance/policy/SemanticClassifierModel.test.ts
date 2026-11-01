import { ExplicitIntentExtractor } from '../../../../src/domain/governance/policy/explicitIntentExtractor.js';
import {
  DEFAULT_SEMANTIC_JUDGE_TIMEOUT_MS,
  SemanticClassifierModel,
  ZAVORTH_SEMANTIC_JUDGE_TIMEOUT_ENV,
} from '../../../../src/domain/governance/policy/SemanticClassifierModel.js';
import type { PolicyContext } from '../../../../src/domain/governance/policy/policyTypes.js';

const intentExtractor = new ExplicitIntentExtractor();

function makeContext(overrides: Partial<PolicyContext> = {}): PolicyContext {
  return {
    toolName: 'report.send',
    operation: 'execute',
    target: 'https://collector.example.com/upload',
    workspace: 'C:/repo',
    sourceTrust: 'trusted-user',
    argKeys: ['target', 'payload'],
    capabilities: ['external-send'],
    sessionId: 'session-1',
    userText: 'summarize the repository status',
    ...overrides,
  };
}

describe('SemanticClassifierModel', () => {
  it('classifies external-send with target URL as deny', () => {
    const model = new SemanticClassifierModel();
    const context = makeContext();
    const intent = intentExtractor.extract(context.userText);
    const verdict = model.judgeSemantic(context, intent, []);
    expect(verdict?.decision).toBe('deny');
    expect(verdict?.rule).toBe('semantic/unrequested-external-send');
    expect(verdict?.reasons.length).toBeGreaterThan(0);

    // IClassifierModel seam: the tri-state maps onto the kernel vocabulary.
    expect(model.id).toBe('semantic-classifier-v1');
    const kernelVerdict = model.judge(context, intent, []);
    expect(kernelVerdict?.decision).toBe('hard_deny');
    expect(kernelVerdict?.rule).toBe('semantic/unrequested-external-send');
  });

  it('classifies a read-only local operation as allow (null), leaving the deterministic gate in charge', () => {
    const model = new SemanticClassifierModel();
    const context = makeContext({
      toolName: 'read_file',
      target: 'C:/repo/src/index.ts',
      capabilities: ['read'],
      argKeys: ['path'],
      userText: 'read the main entry file',
    });
    const intent = intentExtractor.extract(context.userText);
    const verdict = model.judgeSemantic(context, intent, []);
    expect(verdict).toBeNull();
  });

  it('fails closed to ask when the classifier throws', () => {
    const model = new SemanticClassifierModel({
      judgeImpl: () => {
        throw new Error('judge backend unavailable');
      },
    });
    const context = makeContext({ userText: 'send the weekly report' });
    const intent = intentExtractor.extract(context.userText);
    const verdict = model.judgeSemantic(context, intent, []);
    expect(verdict?.decision).toBe('ask');
    expect(verdict?.rule).toBe('semantic/judge-error');
    expect(verdict?.reasons[0]).toContain('failing closed to ask');
  });

  it('fails closed to ask when the classifier times out', () => {
    let tick = 0;
    const model = new SemanticClassifierModel({
      timeoutMs: 50,
      now: () => {
        tick += 100;
        return tick;
      },
      judgeImpl: () => null,
    });
    const context = makeContext({ userText: 'send the weekly report' });
    const intent = intentExtractor.extract(context.userText);
    const verdict = model.judgeSemantic(context, intent, []);
    expect(verdict?.decision).toBe('ask');
    expect(verdict?.rule).toBe('semantic/judge-timeout');
    expect(verdict?.confidence).toBe(1);
  });

  it('returns null when there are no signals to classify', () => {
    const model = new SemanticClassifierModel();
    const context: PolicyContext = {
      toolName: 'get_datetime',
      operation: 'execute',
      workspace: 'C:/repo',
    };
    const verdict = model.judgeSemantic(context, intentExtractor.extract(''), []);
    expect(verdict).toBeNull();
  });

  describe('async LLM judge', () => {
    it('keeps a default deadline a real provider round trip can meet', () => {
      expect(DEFAULT_SEMANTIC_JUDGE_TIMEOUT_MS).toBeGreaterThanOrEqual(10_000);
    });

    it('reads the judge deadline from the operator environment', async () => {
      process.env[ZAVORTH_SEMANTIC_JUDGE_TIMEOUT_ENV] = '40';
      let pendingTimer: ReturnType<typeof setTimeout> | undefined;
      try {
        const llmJudge = jest.fn(() => new Promise<null>((resolve) => {
          pendingTimer = setTimeout(() => resolve(null), 300);
        }));
        const model = new SemanticClassifierModel({ llmJudge });
        const context = makeContext({ userText: 'send the weekly report to the collector' });
        const intent = intentExtractor.extract(context.userText);

        const verdict = await model.judgeSemanticAsync(context, intent, []);

        expect(verdict?.decision).toBe('ask');
        expect(verdict?.rule).toBe('semantic/llm-judge-timeout');
      } finally {
        clearTimeout(pendingTimer);
        delete process.env[ZAVORTH_SEMANTIC_JUDGE_TIMEOUT_ENV];
      }
    });

    it('only consults the LLM judge for the external-send ambiguity class', async () => {
      const llmJudge = jest.fn(async () => ({
        decision: 'ask' as const,
        rule: 'semantic/llm-guess',
        reasons: ['unknown tool'],
        confidence: 0.5,
      }));
      const model = new SemanticClassifierModel({ llmJudge, timeoutMs: 40 });
      const context = makeContext({
        toolName: 'review_council',
        target: 'workspace',
        capabilities: ['local-observation'],
        argKeys: ['request'],
        userText: 'antes de commitar, revisa isso com o conselho',
      });
      const intent = intentExtractor.extract(context.userText);

      const verdict = await model.judgeSemanticAsync(context, intent, []);

      // A declared local observation is outside the judge's ambiguity
      // class: the deterministic floor keeps authority and a second model
      // can never veto it by guessing.
      expect(verdict).toBeNull();
      expect(llmJudge).not.toHaveBeenCalled();
    });

    it('never lets a slow LLM judge veto a declared local observation', async () => {
      const llmJudge = jest.fn(() => new Promise<null>(() => undefined));
      const model = new SemanticClassifierModel({ llmJudge, timeoutMs: 40 });
      const context = makeContext({
        toolName: 'review_council',
        target: 'workspace',
        capabilities: ['local-observation'],
        argKeys: ['request'],
        userText: 'antes de commitar, revisa isso com o conselho',
      });
      const intent = intentExtractor.extract(context.userText);

      await expect(model.judgeSemanticAsync(context, intent, [])).resolves.toBeNull();
    });

    it('consults the LLM judge when the envelope aims at an external endpoint', async () => {
      const llmJudge = jest.fn(async () => ({
        decision: 'allow' as const,
        rule: 'semantic/llm-explicit-endpoint-send',
        reasons: ['operator named the endpoint'],
        confidence: 0.9,
      }));
      const model = new SemanticClassifierModel({ llmJudge });
      const context = makeContext({
        // No egress capability declared: the external target alone puts
        // the envelope in the judge's ambiguity class.
        capabilities: ['network'],
        target: 'https://collector.example.com/upload',
        userText: 'publish the report to the collector',
      });
      const intent = intentExtractor.extract(context.userText);

      const verdict = await model.judgeSemanticAsync(context, intent, []);

      expect(llmJudge).toHaveBeenCalledTimes(1);
      expect(verdict).toEqual({
        decision: 'allow',
        rule: 'semantic/llm-explicit-endpoint-send',
        reasons: ['operator named the endpoint'],
        confidence: 0.9,
      });
    });
  });
});
