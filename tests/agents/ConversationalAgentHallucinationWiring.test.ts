/**
 * Regression guard for the anti-hallucination wiring.
 *
 * The policy service is signal-driven on purpose: it never inspects prose, so a
 * caller that forgets to classify a turn silently disables the whole mitigation
 * and every response comes back status 'allow'. These tests drive the real
 * ConversationalAgent.chat path so that a regression in the wiring shows up
 * here rather than as a quietly inert safety control in production.
 */
import { ConversationalAgent } from '../../src/domain/execution/agents/ConversationalAgent';
import { config } from '../../src/shared/config/index';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function buildAgent(responseContent: string) {
  const llmRuntime = asPartial({
    isProviderAvailable: jest.fn(() => true),
    chatDetailed: jest.fn().mockResolvedValue({
      providerName: 'gemini',
      response: { content: responseContent },
    }),
  });
  const toolRuntime = {
    getToolDefinitions: jest.fn().mockReturnValue([]),
    executeTool: jest.fn(),
  };
  return {
    llmRuntime,
    agent: new ConversationalAgent(asPartial({ llmRuntime, toolRuntime })),
  };
}

describe('ConversationalAgent anti-hallucination wiring', () => {
  const originalProvider = (asPartial(config)).llmProvider;

  beforeEach(() => {
    (asPartial(config)).llmProvider = 'gemini';
  });

  afterEach(() => {
    (asPartial(config)).llmProvider = originalProvider;
  });
  it('mitigates an execution claim the turn has no receipt for', async () => {
    const { agent } = buildAgent('I already deployed the fix and all tests passed.');

    const result = await agent.chat('deploy the fix', undefined, { mode: 'direct' });

    expect(String(result.text ?? '')).toContain('I do not have an execution receipt');
    expect(String(result.text ?? '')).not.toBe('I already deployed the fix and all tests passed.');
  });

  it('mitigates an execution claim written in Portuguese', async () => {
    const { agent } = buildAgent('Rodei os testes e tudo passou.');

    const result = await agent.chat('rode os testes', undefined, { mode: 'direct' });

    expect(String(result.text ?? '')).toContain('I do not have an execution receipt');
  });

  it('mitigates a current-fact answer with no evidence attached', async () => {
    const { agent } = buildAgent('The current CEO is Maria Silva.');

    const result = await agent.chat('Who is the current CEO of company X?', undefined, { mode: 'direct' });

    expect(String(result.text ?? '')).toContain('I need to verify before treating it as fact');
  });

  it('leaves an ordinary stable answer untouched', async () => {
    const { agent } = buildAgent('A closure captures the variable it was declared with.');

    const result = await agent.chat('What is a closure?', undefined, { mode: 'direct' });

    expect(String(result.text ?? '')).toBe('A closure captures the variable it was declared with.');
    expect(String(result.text ?? '')).not.toContain('Reliability note');
  });

  it('does not add a note when the model already flags its own uncertainty', async () => {
    const { agent } = buildAgent('I am not sure; I could not verify that number.');

    const result = await agent.chat('What is the latest revenue figure?', undefined, { mode: 'direct' });

    expect(String(result.text ?? '')).not.toContain('I need to verify before treating it as fact');
  });
});