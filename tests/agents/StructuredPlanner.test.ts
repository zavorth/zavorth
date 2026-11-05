import { StructuredPlanner } from '../../src/domain/execution/agents/StructuredPlanner';
import { ProviderFactory } from '../../src/domain/providers/infrastructure/adapters/ProviderFactory';
import { config } from '../../src/shared/config/sections/configFactory.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('StructuredPlanner', () => {
  const originalConfig = {
    llmProvider: (asPartial(config)).llmProvider,
    echoLlmFallbackOrder: (asPartial(config)).echoLlmFallbackOrder,
  };
  const originalEnv = {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY,
  };

  afterEach(() => {
    jest.restoreAllMocks();
    (asPartial(config)).llmProvider = originalConfig.llmProvider;
    (asPartial(config)).echoLlmFallbackOrder = originalConfig.echoLlmFallbackOrder;
    for (const [name, value] of Object.entries(originalEnv)) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  });

  beforeEach(() => {
    // Provider availability is derived from the environment by
    // `getProviderSettings`, not from the deprecated `config.geminiApiKey`
    // compatibility properties.
    process.env.GEMINI_API_KEY = 'gemini-key';
    process.env.DEEPSEEK_API_KEY = 'deepseek-key';
    jest.spyOn(ProviderFactory, 'normalizeProviderName').mockImplementation((name: string) => {
      if (!name || name.trim() === '') return 'gemini';
      if (name.toLowerCase() === 'gemini') return 'gemini';
      if (name.toLowerCase() === 'deepseek') return 'deepseek';
      return name;
    });
  });

  it('falls back to another provider when the primary one fails', async () => {
    const geminiProvider = {
      chat: jest.fn().mockRejectedValue(new Error('429 Too Many Requests')),
    };
    const deepseekProvider = {
      chat: jest.fn().mockResolvedValue({
        content: JSON.stringify({
          objective: 'Encontrar arquivo',
          context: 'Teste',
          assumptions: [],
          executor_recommendation: 'local_executor',
          workspace_recommendation: 'core',
          risk_level: 1,
          requires_approval: false,
          steps: [],
          validation_steps: [],
          success_condition: 'ok',
          rollback_condition: 'none',
          notes: [],
        }),
        toolCalls: [],
        finishReason: 'stop',
      }),
    };

    jest.spyOn(ProviderFactory, 'create').mockImplementation((name: string) => {
      if (name === 'gemini') {
        return asPartial(geminiProvider);
      }
      if (name === 'deepseek') {
        return asPartial(deepseekProvider);
      }
      throw new Error(`Unexpected provider: ${name}`);
    });

    (asPartial(config)).llmProvider = 'gemini';
    (asPartial(config)).echoLlmFallbackOrder = ['deepseek'];

    const planner = new StructuredPlanner();
    const task = asPartial({
      task_id: 'task-1',
      raw_message: '/plan localizar arquivo',
      normalized_message: 'localizar arquivo',
      parent_task_id: null,
    });

    const result = await planner.generatePlan(task, 'gere um plano em json');

    expect(result.providerUsed).toBe('deepseek');
    expect(result.fallbackUsed).toBe(true);
    expect(result.decisionTrace.intent.executionRoute).toBe('planner.structured');
    expect(result.plan.notes).toEqual(
      expect.arrayContaining(['decision.route=planner.structured', 'decision.provider_used=deepseek']),
    );
    expect(deepseekProvider.chat).toHaveBeenCalled();
  });
});
