import { ModelSelectionEngine } from '../../../src/domain/providers/infrastructure/selection/ModelSelectionEngine.js';
import { TombstoneStore } from '../../../src/domain/providers/infrastructure/selection/TombstoneStore.js';
import { type CandidateModel } from '../../../src/domain/providers/infrastructure/selection/types.js';

function candidate(overrides: Partial<CandidateModel> & Pick<CandidateModel, 'providerId' | 'modelId'>): CandidateModel {
  return {
    costInput: null,
    costOutput: null,
    freshnessDays: null,
    historyRate: null,
    tombstoned: false,
    capabilities: { attachment: false, reasoning: false, toolCall: false, tags: [] },
    apiKeyEnvs: [],
    ...overrides,
  };
}

function engineWith(
  candidates: CandidateModel[],
  options: {
    tombstones?: TombstoneStore;
    history?: (providerId: string, modelId: string) => number | null;
    throwOnLoad?: string;
  } = {},
): ModelSelectionEngine {
  return new ModelSelectionEngine({
    loadCandidates: () => {
      if (options.throwOnLoad) throw new Error(options.throwOnLoad);
      return candidates;
    },
    tombstones: options.tombstones,
    history: options.history,
    env: {},
  });
}

describe('ModelSelectionEngine', () => {
  it('selects cheapest candidate under cheapest strategy', () => {
    const engine = engineWith([
      candidate({ providerId: 'openai', modelId: 'gpt-4o', costInput: 5, apiKeyEnvs: ['OPENAI_API_KEY'] }),
      candidate({ providerId: 'groq', modelId: 'llama', costInput: 0.2, apiKeyEnvs: ['GROQ_API_KEY'] }),
    ]);
    const result = engine.select({ task: 'default', strategy: 'cheapest', env: { OPENAI_API_KEY: 'k', GROQ_API_KEY: 'k' } });
    expect(result.source).toBe('engine');
    expect(result.winner?.modelId).toBe('llama');
    expect(result.explanation.join(' ')).toContain('cheapest scoring');
  });

  it('honors a valid caller pin as source pin', () => {
    const engine = engineWith([
      candidate({ providerId: 'openai', modelId: 'gpt-4o', costInput: 5, apiKeyEnvs: ['OPENAI_API_KEY'] }),
      candidate({ providerId: 'groq', modelId: 'llama', costInput: 0.2, apiKeyEnvs: ['GROQ_API_KEY'] }),
    ]);
    const result = engine.select({
      task: 'default',
      pin: { modelId: 'gpt-4o', providerId: 'openai', source: 'caller' },
      env: { OPENAI_API_KEY: 'k', GROQ_API_KEY: 'k' },
    });
    expect(result.source).toBe('pin');
    expect(result.winner?.modelId).toBe('gpt-4o');
  });

  it('falls through with warning when pin has no credential', () => {
    const engine = engineWith([
      candidate({ providerId: 'openai', modelId: 'gpt-4o', costInput: 5, apiKeyEnvs: ['OPENAI_API_KEY'] }),
      candidate({ providerId: 'groq', modelId: 'llama', costInput: 0.2, apiKeyEnvs: ['GROQ_API_KEY'] }),
    ]);
    const result = engine.select({
      task: 'default',
      pin: { modelId: 'gpt-4o', providerId: 'openai', source: 'caller' },
      env: { GROQ_API_KEY: 'k' },
    });
    expect(result.source).toBe('engine');
    expect(result.winner?.modelId).toBe('llama');
    expect(result.warnings.some((w) => w.includes('credential'))).toBe(true);
  });

  it('falls through with warning when pin is not in catalog', () => {
    const engine = engineWith([
      candidate({ providerId: 'groq', modelId: 'llama', costInput: 0.2, apiKeyEnvs: ['GROQ_API_KEY'] }),
    ]);
    const result = engine.select({
      task: 'default',
      pin: { modelId: 'ghost-model', source: 'caller' },
      env: { GROQ_API_KEY: 'k' },
    });
    expect(result.source).toBe('engine');
    expect(result.warnings.some((w) => w.includes('not found in catalog'))).toBe(true);
  });

  it('falls through when pin target is tombstoned', () => {
    const tombstones = new TombstoneStore();
    tombstones.mark('openai', 'gpt-4o');
    const engine = engineWith(
      [
        candidate({ providerId: 'openai', modelId: 'gpt-4o', costInput: 5, apiKeyEnvs: ['OPENAI_API_KEY'] }),
        candidate({ providerId: 'groq', modelId: 'llama', costInput: 0.2, apiKeyEnvs: ['GROQ_API_KEY'] }),
      ],
      { tombstones },
    );
    const result = engine.select({
      task: 'default',
      pin: { modelId: 'gpt-4o', providerId: 'openai', source: 'caller' },
      env: { OPENAI_API_KEY: 'k', GROQ_API_KEY: 'k' },
    });
    expect(result.source).toBe('engine');
    expect(result.winner?.modelId).toBe('llama');
    expect(result.warnings.some((w) => w.includes('unavailable'))).toBe(true);
  });

  it('excludes tombstoned models from engine selection', () => {
    const tombstones = new TombstoneStore();
    tombstones.mark('groq', 'llama');
    const engine = engineWith(
      [
        candidate({ providerId: 'openai', modelId: 'gpt-4o', costInput: 5, apiKeyEnvs: ['OPENAI_API_KEY'] }),
        candidate({ providerId: 'groq', modelId: 'llama', costInput: 0.2, apiKeyEnvs: ['GROQ_API_KEY'] }),
      ],
      { tombstones },
    );
    const result = engine.select({ task: 'default', strategy: 'cheapest', env: { OPENAI_API_KEY: 'k', GROQ_API_KEY: 'k' } });
    expect(result.winner?.modelId).toBe('gpt-4o');
  });

  it('filters candidates by provider scope', () => {
    const engine = engineWith([
      candidate({ providerId: 'openai', modelId: 'a', costInput: 1 }),
      candidate({ providerId: 'groq', modelId: 'b', costInput: 9 }),
    ]);
    const result = engine.select({ task: 'default', providerId: 'groq', env: {} });
    expect(result.winner?.providerId).toBe('groq');
  });

  it('resolves gemini scope against google catalog provider', () => {
    const engine = engineWith([
      candidate({ providerId: 'openai', modelId: 'gpt-4o', costInput: 5 }),
      candidate({ providerId: 'google', modelId: 'gemini-2.0-flash', costInput: 0.1 }),
    ]);
    const result = engine.select({ task: 'default', providerId: 'gemini', strategy: 'cheapest', env: {} });
    expect(result.winner?.providerId).toBe('google');
    expect(result.winner?.modelId).toBe('gemini-2.0-flash');
  });

  it('filters by attachment capability', () => {
    const engine = engineWith([
      candidate({
        providerId: 'openai',
        modelId: 'text-only',
        capabilities: { attachment: false, reasoning: false, toolCall: false, tags: [] },
      }),
      candidate({
        providerId: 'gemini',
        modelId: 'vision-ok',
        capabilities: { attachment: true, reasoning: false, toolCall: false, tags: [] },
      }),
    ]);
    const result = engine.select({ task: 'vision', require: { attachment: true }, env: {} });
    expect(result.winner?.modelId).toBe('vision-ok');
  });

  it('filters by capability tags', () => {
    const engine = engineWith([
      candidate({
        providerId: 'openai',
        modelId: 'gpt-4o',
        capabilities: { attachment: true, reasoning: false, toolCall: false, tags: [] },
      }),
      candidate({
        providerId: 'openai',
        modelId: 'whisper-1',
        capabilities: { attachment: false, reasoning: false, toolCall: false, tags: ['transcription'] },
      }),
    ]);
    const result = engine.select({ task: 'transcription', require: { tags: ['transcription'] }, env: {} });
    expect(result.winner?.modelId).toBe('whisper-1');
  });

  it('reads env pin for the task', () => {
    const engine = engineWith([
      candidate({ providerId: 'openai', modelId: 'gpt-4o', costInput: 5 }),
      candidate({ providerId: 'groq', modelId: 'llama', costInput: 0.2 }),
    ]);
    const result = engine.select({
      task: 'vision',
      env: { ZAVORTH_VISION_MODEL: 'llama', ZAVORTH_VISION_PROVIDER: 'groq' },
    });
    expect(result.source).toBe('pin');
    expect(result.winner?.modelId).toBe('llama');
    expect(result.winner?.providerId).toBe('groq');
  });

  it('reads provider-scoped env pin', () => {
    const engine = engineWith([
      candidate({ providerId: 'openai', modelId: 'gpt-4o', costInput: 5 }),
      candidate({ providerId: 'openai', modelId: 'cheap-alt', costInput: 0.1 }),
    ]);
    const result = engine.select({
      task: 'vision',
      providerId: 'openai',
      env: { OPENAI_VISION_MODEL: 'gpt-4o' },
    });
    expect(result.source).toBe('pin');
    expect(result.winner?.modelId).toBe('gpt-4o');
  });

  it('uses default provider model env key for default task', () => {
    const engine = engineWith([
      candidate({ providerId: 'openai', modelId: 'gpt-4o', costInput: 5 }),
      candidate({ providerId: 'openai', modelId: 'other', costInput: 0.1 }),
    ]);
    const result = engine.select({
      task: 'default',
      providerId: 'openai',
      env: { OPENAI_MODEL: 'gpt-4o' },
    });
    expect(result.source).toBe('pin');
    expect(result.winner?.modelId).toBe('gpt-4o');
  });

  it('uses explicit pinEnvKeys before convention keys', () => {
    const engine = engineWith([
      candidate({ providerId: 'openai', modelId: 'tts-1', capabilities: { attachment: false, reasoning: false, toolCall: false, tags: ['voice'] } }),
      candidate({ providerId: 'openai', modelId: 'other' }),
    ]);
    const result = engine.select({
      task: 'voice',
      providerId: 'openai',
      pinEnvKeys: ['OPENAI_TTS_MODEL'],
      env: { OPENAI_TTS_MODEL: 'tts-1' },
    });
    expect(result.source).toBe('pin');
    expect(result.winner?.modelId).toBe('tts-1');
  });

  it('honors env pin when catalog throws (unvalidated)', () => {
    const engine = engineWith([], { throwOnLoad: 'Model catalog is empty' });
    const result = engine.select({
      task: 'default',
      providerId: 'openai',
      env: { OPENAI_MODEL: 'gpt-4o' },
    });
    expect(result.source).toBe('pin');
    expect(result.winner?.modelId).toBe('gpt-4o');
    expect(result.winner?.providerId).toBe('openai');
    expect(result.warnings.some((w) => w.includes('unvalidated'))).toBe(true);
  });

  it('honors env pin when catalog loads empty', () => {
    const engine = engineWith([]);
    const result = engine.select({
      task: 'vision',
      env: { ZAVORTH_VISION_MODEL: 'any-model', ZAVORTH_VISION_PROVIDER: 'acme' },
    });
    expect(result.source).toBe('pin');
    expect(result.winner?.modelId).toBe('any-model');
    expect(result.winner?.providerId).toBe('acme');
  });

  it('returns CATALOG_UNAVAILABLE when catalog load throws and no pin exists', () => {
    const engine = engineWith([], { throwOnLoad: 'Model catalog is empty' });
    const result = engine.select({ task: 'default' });
    expect(result.source).toBe('none');
    expect(result.error?.code).toBe('CATALOG_UNAVAILABLE');
    expect(result.warnings.some((w) => w.includes('catalog unavailable'))).toBe(true);
  });

  it('returns NO_CANDIDATES when no eligible model remains', () => {
    const engine = engineWith([
      candidate({ providerId: 'openai', modelId: 'gpt-4o', apiKeyEnvs: ['OPENAI_API_KEY'] }),
    ]);
    const result = engine.select({ task: 'default', env: {} });
    expect(result.source).toBe('none');
    expect(result.error?.code).toBe('NO_CANDIDATES');
  });

  it('applies history feedback from deps', () => {
    const engine = engineWith(
      [
        candidate({ providerId: 'a', modelId: 'untried', costInput: 1 }),
        candidate({ providerId: 'b', modelId: 'known-bad', costInput: 1 }),
      ],
      {
        history: (providerId) => (providerId === 'a' ? 1 : 0),
      },
    );
    const result = engine.select({ task: 'default', strategy: 'balanced', env: {} });
    expect(result.winner?.modelId).toBe('untried');
    expect(result.ranked.find((c) => c.modelId === 'known-bad')?.historyRate).toBe(0);
  });

  it('respects limit on ranked output', () => {
    const engine = engineWith([
      candidate({ providerId: 'a', modelId: 'one', costInput: 1 }),
      candidate({ providerId: 'b', modelId: 'two', costInput: 2 }),
      candidate({ providerId: 'c', modelId: 'three', costInput: 3 }),
    ]);
    const result = engine.select({ task: 'default', limit: 2, env: {} });
    expect(result.ranked).toHaveLength(2);
  });

  it('treats providers without env requirements as credential-free', () => {
    const engine = engineWith([
      candidate({ providerId: 'ollama', modelId: 'llama3.2', costInput: 0 }),
      candidate({ providerId: 'openai', modelId: 'gpt-4o', costInput: 5, apiKeyEnvs: ['OPENAI_API_KEY'] }),
    ]);
    const result = engine.select({ task: 'default', strategy: 'cheapest', env: {} });
    expect(result.winner?.providerId).toBe('ollama');
  });

  it('filters out non-chat image/embedding models when outputText or minContextLength is required', () => {
    const engine = engineWith([
      candidate({
        providerId: 'nvidia',
        modelId: 'black-forest-labs/flux.1-dev',
        costInput: 0,
        capabilities: { attachment: false, reasoning: false, toolCall: false, outputText: false, contextLength: 0, tags: ['image-gen'] },
      }),
      candidate({
        providerId: 'nvidia',
        modelId: 'minimax/minimax-m3.1-flash',
        costInput: 0.2,
        capabilities: { attachment: true, reasoning: true, toolCall: true, outputText: true, contextLength: 128000, tags: [] },
      }),
    ]);
    const result = engine.select({
      task: 'default',
      strategy: 'cheapest',
      require: { outputText: true, minContextLength: 1 },
      env: {},
    });
    expect(result.source).toBe('engine');
    expect(result.winner?.modelId).toBe('minimax/minimax-m3.1-flash');
    expect(result.ranked.some((c) => c.modelId.includes('flux.1-dev'))).toBe(false);
  });
});
