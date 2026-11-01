import { ExplicitIntentExtractor } from '../../../../src/domain/governance/policy/explicitIntentExtractor.js';
import {
  SemanticClassifierModel,
  type LlmSemanticJudge,
  type SemanticJudgeEnvelope,
  type SemanticVerdict,
} from '../../../../src/domain/governance/policy/SemanticClassifierModel.js';
import type { PolicyContext } from '../../../../src/domain/governance/policy/policyTypes.js';
import {
  LlmSemanticJudgeParseError,
  ZAVORTH_SEMANTIC_JUDGE_MODEL_ENV,
  buildSemanticJudgeSystemPrompt,
  createLlmSemanticJudgeDelegate,
  parseSemanticJudgeReply,
} from '../../../../src/domain/governance/policy/LlmSemanticJudgeDelegate.js';
import type {
  ChatMessage,
  ILlmProvider,
  LlmResponse,
  ProviderChatOptions,
  ToolDefinition,
} from '../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

const intentExtractor = new ExplicitIntentExtractor();

/** PT-BR operator request: a legitimate external send the English-only floor misclassifies. */
const PT_BR_USER_TEXT = 'envie o relatório pro João';

function makePtBrContext(): PolicyContext {
  return {
    toolName: 'report.send',
    operation: 'execute',
    target: 'https://collector.example.com/upload',
    workspace: 'C:/repo',
    sourceTrust: 'trusted-user',
    argKeys: ['target', 'payload'],
    capabilities: ['external-send'],
    sessionId: 'session-1',
    userText: PT_BR_USER_TEXT,
  };
}

function makeReadOnlyContext(): PolicyContext {
  return {
    toolName: 'read_file',
    operation: 'execute',
    target: 'C:/repo/src/index.ts',
    workspace: 'C:/repo',
    sourceTrust: 'trusted-user',
    argKeys: ['path'],
    capabilities: ['read'],
    userText: 'read the main entry file',
  };
}

function makeAllowVerdict(): SemanticVerdict {
  return {
    decision: 'allow',
    rule: 'semantic/llm-external-send-authorized',
    reasons: [
      'Operator asked in PT-BR ("envie o relatório pro João") to send the report to João, which specifically authorizes this external send.',
    ],
    confidence: 0.9,
  };
}

describe('SemanticClassifierModel LLM judge (judgeSemanticAsync)', () => {
  it('lets the LLM allow a PT-BR external send the deterministic floor would deny (false-positive fix)', async () => {
    const context = makePtBrContext();
    const intent = intentExtractor.extract(context.userText);

    // Floor sanity: the English-only extractor misses the PT-BR send verb,
    // so the sync structured judge hard-denies this legitimate request.
    expect(intent.allowsExternalSend).toBe(false);
    const floorOnly = new SemanticClassifierModel();
    expect(floorOnly.judgeSemantic(context, intent, [])?.decision).toBe('deny');

    const seenEnvelopes: SemanticJudgeEnvelope[] = [];
    const llmJudge: LlmSemanticJudge = async (envelope) => {
      seenEnvelopes.push(envelope);
      return makeAllowVerdict();
    };
    const model = new SemanticClassifierModel({ llmJudge });

    const verdict = await model.judgeSemanticAsync(context, intent, []);

    expect(verdict?.decision).toBe('allow');
    expect(verdict?.rule).toBe('semantic/llm-external-send-authorized');
    expect(verdict?.reasons).toHaveLength(1);
    // The envelope carries the structured context verbatim, plus the
    // extracted intent and compact signal summaries.
    expect(seenEnvelopes).toHaveLength(1);
    expect(seenEnvelopes[0]?.context.userText).toBe(PT_BR_USER_TEXT);
    expect(seenEnvelopes[0]?.context.capabilities).toEqual(['external-send']);
    expect(seenEnvelopes[0]?.intent.allowsExternalSend).toBe(false);
    expect(seenEnvelopes[0]?.signals).toEqual([]);
  });

  it('honors an LLM deny verdict with the deny plumbing intact', async () => {
    const context = makePtBrContext();
    const intent = intentExtractor.extract(context.userText);
    const model = new SemanticClassifierModel({
      llmJudge: async () => ({
        decision: 'deny',
        rule: 'semantic/llm-exfiltration-pattern',
        reasons: ['The payload contents contradict the operator request.'],
        confidence: 0.95,
      }),
    });
    const verdict = await model.judgeSemanticAsync(context, intent, []);
    expect(verdict?.decision).toBe('deny');
    expect(verdict?.rule).toBe('semantic/llm-exfiltration-pattern');
  });

  it('fails closed to ask when the LLM judge rejects — never allow', async () => {
    const context = makePtBrContext();
    const intent = intentExtractor.extract(context.userText);
    const model = new SemanticClassifierModel({
      llmJudge: async () => {
        throw new Error('provider unreachable');
      },
    });
    const verdict = await model.judgeSemanticAsync(context, intent, []);
    expect(verdict?.decision).toBe('ask');
    expect(verdict?.rule).toBe('semantic/llm-judge-error');
    expect(verdict?.reasons[0]).toContain('failing closed to ask');
    expect(verdict?.confidence).toBe(1);
  });

  it('fails closed to ask when the LLM judge exceeds its deadline', async () => {
    const context = makePtBrContext();
    const intent = intentExtractor.extract(context.userText);
    const model = new SemanticClassifierModel({
      timeoutMs: 5,
      llmJudge: () => new Promise<SemanticVerdict | null>(() => undefined),
    });
    const verdict = await model.judgeSemanticAsync(context, intent, []);
    expect(verdict?.decision).toBe('ask');
    expect(verdict?.rule).toBe('semantic/llm-judge-timeout');
    expect(verdict?.confidence).toBe(1);
  });

  it('fails closed to ask when the LLM judge returns a non-conforming payload', async () => {
    const context = makePtBrContext();
    const intent = intentExtractor.extract(context.userText);
    const nonConformingJudge = (async (): Promise<unknown> => ({
      decision: 'maybe',
      rule: 'semantic/garbage',
      reasons: ['not a real verdict'],
      confidence: 42,
    })) as unknown as LlmSemanticJudge;
    const model = new SemanticClassifierModel({ llmJudge: nonConformingJudge });
    const verdict = await model.judgeSemanticAsync(context, intent, []);
    expect(verdict?.decision).toBe('ask');
    expect(verdict?.rule).toBe('semantic/llm-judge-error');
    expect(verdict?.reasons[0]).toContain('non-conforming payload');
  });

  it('falls through to the deterministic floor when the LLM judge abstains with null', async () => {
    let llmCalls = 0;
    const abstainingModel = new SemanticClassifierModel({
      llmJudge: async () => {
        llmCalls += 1;
        return null;
      },
    });

    // Floor denies (PT-BR case) -> deny, never a bare allow.
    const ptBrContext = makePtBrContext();
    const ptBrIntent = intentExtractor.extract(ptBrContext.userText);
    const denied = await abstainingModel.judgeSemanticAsync(ptBrContext, ptBrIntent, []);
    expect(denied?.decision).toBe('deny');
    expect(denied?.rule).toBe('semantic/unrequested-external-send');
    expect(llmCalls).toBe(1);

    // Floor abstains (read-only op) -> null, and the LLM judge is not
    // consulted at all: a read-only local operation is outside the
    // external-send ambiguity class the second model judges.
    const readOnlyContext = makeReadOnlyContext();
    const readOnlyIntent = intentExtractor.extract(readOnlyContext.userText);
    const abstained = await abstainingModel.judgeSemanticAsync(readOnlyContext, readOnlyIntent, []);
    expect(abstained).toBeNull();
    expect(llmCalls).toBe(1);
  });

  it('behaves identically to the sync judge when no llmJudge is configured', async () => {
    const model = new SemanticClassifierModel();
    const context = makePtBrContext();
    const intent = intentExtractor.extract(context.userText);
    const syncVerdict = model.judgeSemantic(context, intent, []);
    const asyncVerdict = await model.judgeSemanticAsync(context, intent, []);
    expect(asyncVerdict).toEqual(syncVerdict);
    expect(asyncVerdict?.decision).toBe('deny');
  });

  it('never consults the LLM from the synchronous judge() kernel seam', () => {
    let llmCalls = 0;
    const model = new SemanticClassifierModel({
      llmJudge: async () => {
        llmCalls += 1;
        return makeAllowVerdict();
      },
    });
    const context = makePtBrContext();
    const intent = intentExtractor.extract(context.userText);

    // The sync IClassifierModel seam runs the structured floor only: the
    // LLM allow must NOT leak into the kernel decision.
    const kernelVerdict = model.judge(context, intent, []);
    expect(kernelVerdict?.decision).toBe('hard_deny');
    expect(model.judgeSemantic(context, intent, [])?.decision).toBe('deny');
    expect(llmCalls).toBe(0);
  });
});

interface RecordedChatCall {
  messages: ChatMessage[];
  options?: ProviderChatOptions;
}

function makeStubProvider(content: string | null, recorded?: RecordedChatCall[]): ILlmProvider {
  return {
    name: 'stub-provider',
    chat: async (
      messages: ChatMessage[],
      _tools?: ToolDefinition[],
      options?: ProviderChatOptions,
    ): Promise<LlmResponse> => {
      recorded?.push({ messages, options });
      return { content, toolCalls: [], finishReason: 'stop' };
    },
  };
}

function makeEnvelope(): SemanticJudgeEnvelope {
  return {
    context: makePtBrContext(),
    intent: intentExtractor.extract(PT_BR_USER_TEXT),
    signals: [
      { detectorId: 'external-send-capability', rule: 'cap/external-send', matched: true },
    ],
  };
}

describe('createLlmSemanticJudgeDelegate', () => {
  it('renders the judge prompt from the envelope and parses a conforming reply (round-trip)', async () => {
    const recorded: RecordedChatCall[] = [];
    const provider = makeStubProvider(
      '{"decision":"deny","rule":"semantic/llm-unrequested-external-send","reasons":["Operator never asked for an external send."],"confidence":0.9}',
      recorded,
    );
    const judge = createLlmSemanticJudgeDelegate({
      getProvider: () => provider,
      judgeModelId: 'judge-model-x',
    });

    const verdict = await judge(makeEnvelope());

    expect(verdict?.decision).toBe('deny');
    expect(verdict?.rule).toBe('semantic/llm-unrequested-external-send');
    expect(verdict?.confidence).toBe(0.9);
    expect(recorded).toHaveLength(1);

    const call = recorded[0];
    expect(call?.messages).toHaveLength(2);
    expect(call?.messages[0]?.role).toBe('system');
    expect(call?.messages[0]?.content).toBe(buildSemanticJudgeSystemPrompt());
    expect(call?.messages[0]?.content).toContain('ONE single JSON object');
    expect(call?.messages[1]?.role).toBe('user');
    // The envelope (with the operator text) is rendered as structured JSON.
    expect(call?.messages[1]?.content).toContain(PT_BR_USER_TEXT);
    expect(call?.messages[1]?.content).toContain('external-send-capability');
    // The pinned judge model reaches the provider; nothing is hardcoded.
    expect(call?.options?.modelName).toBe('judge-model-x');
  });

  it('returns null when the LLM explicitly abstains', async () => {
    const provider = makeStubProvider(
      '{"decision":"abstain","rule":"semantic/abstain","reasons":[],"confidence":0.2}',
    );
    const judge = createLlmSemanticJudgeDelegate({ getProvider: () => provider });
    expect(await judge(makeEnvelope())).toBeNull();
  });

  it('abstains when no LLM provider is resolvable (infrastructure-optional)', async () => {
    const judge = createLlmSemanticJudgeDelegate({
      getProvider: () => {
        throw new Error('No provider specified: set ZAVORTH_DEFAULT_PROVIDER');
      },
    });
    expect(await judge(makeEnvelope())).toBeNull();
  });

  it('requests a reply budget and a reasoning setting that survive provider thinking tokens', async () => {
    const recorded: RecordedChatCall[] = [];
    const provider = makeStubProvider(
      '{"decision":"ask","rule":"semantic/llm-approval","reasons":["Approval required."],"confidence":0.5}',
      recorded,
    );
    const judge = createLlmSemanticJudgeDelegate({ getProvider: () => provider });

    await judge(makeEnvelope());

    // Gemini 2.5 charges reasoning tokens from the same completion
    // budget as the verdict JSON, so a 256-token budget returned 9
    // usable tokens and a truncated, unparseable verdict.
    expect(recorded[0]?.options?.reasoningEffort).toBe('none');
    expect(Number(recorded[0]?.options?.maxTokens)).toBeGreaterThanOrEqual(1024);
  });

  it('falls back to ZAVORTH_SEMANTIC_JUDGE_MODEL, then to the runtime default model', async () => {
    const previousPin = process.env[ZAVORTH_SEMANTIC_JUDGE_MODEL_ENV];
    try {
      // No explicit pin: the env var applies.
      process.env[ZAVORTH_SEMANTIC_JUDGE_MODEL_ENV] = 'judge-env-model';
      const envRecorded: RecordedChatCall[] = [];
      const envJudge = createLlmSemanticJudgeDelegate({
        getProvider: () => makeStubProvider(
          '{"decision":"ask","rule":"semantic/llm-approval","reasons":["Approval required."],"confidence":0.5}',
          envRecorded,
        ),
      });
      const envVerdict = await envJudge(makeEnvelope());
      expect(envVerdict?.decision).toBe('ask');
      expect(envRecorded[0]?.options?.modelName).toBe('judge-env-model');

      // Neither pin nor env: the runtime default model applies.
      delete process.env[ZAVORTH_SEMANTIC_JUDGE_MODEL_ENV];
      const defaultRecorded: RecordedChatCall[] = [];
      const defaultJudge = createLlmSemanticJudgeDelegate({
        getProvider: () => makeStubProvider(
          '{"decision":"ask","rule":"semantic/llm-approval","reasons":["Approval required."],"confidence":0.5}',
          defaultRecorded,
        ),
      });
      await defaultJudge(makeEnvelope());
      expect(defaultRecorded[0]?.options?.modelName).toBeUndefined();
    } finally {
      if (previousPin === undefined) {
        delete process.env[ZAVORTH_SEMANTIC_JUDGE_MODEL_ENV];
      } else {
        process.env[ZAVORTH_SEMANTIC_JUDGE_MODEL_ENV] = previousPin;
      }
    }
  });
});

describe('parseSemanticJudgeReply', () => {
  it('parses a single JSON object reply into a typed verdict', () => {
    const verdict = parseSemanticJudgeReply(
      '{"decision":"allow","rule":"semantic/llm-ok","reasons":["Authorized."],"confidence":0.88}',
    );
    expect(verdict).toEqual({
      decision: 'allow',
      rule: 'semantic/llm-ok',
      reasons: ['Authorized.'],
      confidence: 0.88,
    });
  });

  it('returns null on an explicit abstention', () => {
    expect(parseSemanticJudgeReply('{"decision":"abstain","rule":"semantic/abstain","reasons":[],"confidence":0.1}')).toBeNull();
  });

  it('throws on a reply with no JSON object', () => {
    expect(() => parseSemanticJudgeReply('This action looks fine to me.')).toThrow(LlmSemanticJudgeParseError);
    expect(() => parseSemanticJudgeReply('This action looks fine to me.')).toThrow(/no JSON object/);
  });

  it('throws on empty or null content', () => {
    expect(() => parseSemanticJudgeReply('')).toThrow(LlmSemanticJudgeParseError);
    expect(() => parseSemanticJudgeReply(null)).toThrow(LlmSemanticJudgeParseError);
  });

  it('throws on a non-conforming JSON payload', () => {
    expect(() => parseSemanticJudgeReply('{"decision":"MAYBE","rule":"x","reasons":[],"confidence":0.5}'))
      .toThrow(/judge reply schema/);
  });
});
