import { AgentRunLlmRequestBuilder } from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunLlmRequestBuilder';;
import { applyExplicitProviderProfile } from '../../../src/domain/surface/experience/ExperienceCoreService.js';
import { readExplicitProviderSelection } from '../../../src/shared/config/sections/providerConfig.js';
import type {
  UniversalAgentRequest,
  UniversalAgentRun,
} from '../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

function run(): UniversalAgentRun {
  return {
    id: 'run-prov-1',
    traceId: 'trace-1',
    requestId: 'request-1',
    sessionId: 'session-1',
    userId: 'user-1',
    channel: 'cli',
    title: 'Hello.',
    input: 'Hello.',
    status: 'running',
    createdAt: '2026-05-21T00:00:00.000Z',
    updatedAt: '2026-05-21T00:00:00.000Z',
    summary: '',
    events: [],
    toolExposure: { mode: 'safe', summary: '', tools: [] },
    replyPorts: [],
    modelProfile: { providerLabel: 'Zavorth', modelLabel: 'current model', routingPolicy: 'direct' },
    approvals: [],
    artifacts: [],
    memorySignals: [],
    metadata: {
      modelPickerSelection: { providerName: 'gemini', modelName: 'gemini-2.5-flash' },
    },
  };
}

function request(): UniversalAgentRequest {
  return { userId: 'user-1', channel: 'cli', text: 'Hello.', requestedTools: [] };
}

function builder(): AgentRunLlmRequestBuilder {
  return new AgentRunLlmRequestBuilder({ hallucinationInstruction: () => '' });
}

describe('readExplicitProviderSelection', () => {
  it('reads provider/model aliases from a record', () => {
    expect(readExplicitProviderSelection({ LLM_PROVIDER: 'Bai', ZAVORTH_MODEL_ID: 'qwen3.8-flash' }))
      .toEqual({ provider: 'bai', model: 'qwen3.8-flash' });
    expect(readExplicitProviderSelection({ ZAVORTH_PROVIDER: 'x', ZAVORTH_MODEL: 'm' }))
      .toEqual({ provider: 'x', model: 'm' });
    expect(readExplicitProviderSelection({})).toEqual({ provider: '', model: '' });
  });
});

describe('applyExplicitProviderProfile', () => {
  const base = { providerLabel: 'gemini', modelLabel: 'gemini-2.5-flash', routingPolicy: 'direct' } as const;

  it('returns the base profile untouched without env', () => {
    expect(applyExplicitProviderProfile({ ...base }, {}, {})).toEqual({ ...base });
  });

  it('overrides provider and model from env', () => {
    expect(
      applyExplicitProviderProfile({ ...base }, {}, { LLM_PROVIDER: 'bai', ZAVORTH_MODEL_ID: 'qwen3.8-flash' }),
    ).toEqual({ providerLabel: 'bai', modelLabel: 'qwen3.8-flash', routingPolicy: 'direct' });
  });

  it('keeps per-command explicit model selection above env', () => {
    expect(
      applyExplicitProviderProfile(
        { ...base },
        { modelName: 'gpt-4o' },
        { LLM_PROVIDER: 'bai', ZAVORTH_MODEL_ID: 'qwen3.8-flash' },
      ),
    ).toEqual({ ...base });
  });
});

describe('explicit env provider precedence', () => {
  const keys = ['LLM_PROVIDER', 'ZAVORTH_PROVIDER', 'ZAVORTH_LLM_PROVIDER', 'ZAVORTH_MODEL_ID', 'ZAVORTH_MODEL'] as const;
  let saved: Record<string, string | undefined>;

  beforeEach(() => {
    saved = {};
    for (const key of keys) {
      saved[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  it('keeps the persisted picker default when no env is set', () => {
    const options = builder().buildOptions(run(), request());
    expect(options.providerName).toBe('gemini');
    expect(options.modelName).toBe('gemini-2.5-flash');
  });

  it('lets explicit env outrank the persisted picker default', () => {
    process.env.LLM_PROVIDER = 'bai';
    process.env.ZAVORTH_MODEL_ID = 'qwen3.8-flash';
    const options = builder().buildOptions(run(), request());
    expect(options.providerName).toBe('bai');
    expect(options.modelName).toBe('qwen3.8-flash');
  });

  it('keeps explicit request metadata above env', () => {
    process.env.LLM_PROVIDER = 'bai';
    process.env.ZAVORTH_MODEL_ID = 'qwen3.8-flash';
    const req = { ...request(), metadata: { providerName: 'openai', modelName: 'gpt-4o' } };
    const options = builder().buildOptions(run(), req);
    expect(options.providerName).toBe('openai');
    expect(options.modelName).toBe('gpt-4o');
  });
});
