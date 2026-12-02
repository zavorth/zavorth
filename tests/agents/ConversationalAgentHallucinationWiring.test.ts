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

function buildAgent(responseContent: string, unreceiptedToolAttempt?: string) {
  const chatDetailed = jest.fn();
  if (unreceiptedToolAttempt) {
    // First round: the model asks for a tool that is not registered, so the
    // turn attempted governed execution but produced no receipt.
    chatDetailed.mockResolvedValueOnce({
      providerName: 'gemini',
      response: {
        content: '',
        toolCalls: [{ id: 'call-1', name: unreceiptedToolAttempt, arguments: {} }],
      },
    });
    chatDetailed.mockResolvedValueOnce({
      providerName: 'gemini',
      response: { content: responseContent },
    });
  } else {
    chatDetailed.mockResolvedValue({
      providerName: 'gemini',
      response: { content: responseContent },
    });
  }
  const toolRuntime = {
    getToolDefinitions: jest.fn().mockReturnValue(
      unreceiptedToolAttempt
        ? [
            {
              name: 'known_tool',
              description: 'A registered tool used to keep the tool loop active.',
              parameters: { type: 'object', properties: {} },
            },
          ]
        : [],
    ),
    executeTool: jest.fn(),
  };
  return {
    llmRuntime: { isProviderAvailable: jest.fn(() => true), chatDetailed },
    toolRuntime,
    agent: new ConversationalAgent(asPartial({ llmRuntime: { isProviderAvailable: jest.fn(() => true), chatDetailed }, toolRuntime })),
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
  it('mitigates an execution claim when the turn attempted execution without a receipt', async () => {
    const { agent } = buildAgent(
      'I already deployed the fix and all tests passed.',
      'deploy_fix',
    );

    const result = await agent.chat('deploy the fix', undefined, { mode: 'direct' });

    expect(String(result.text ?? '')).toContain('no execution receipt');
    expect(String(result.text ?? '')).not.toBe('I already deployed the fix and all tests passed.');
  });

  it('mitigates a Portuguese execution claim when the turn attempted execution without a receipt', async () => {
    const { agent } = buildAgent('Rodei os testes e tudo passou.', 'run_tests');

    const result = await agent.chat('rode os testes', undefined, { mode: 'direct' });

    expect(String(result.text ?? '')).toContain('no execution receipt');
  });

  it('does not treat claim-looking prose as fabrication without a governed execution attempt', async () => {
    const { agent } = buildAgent('Rodei os testes e tudo passou.');

    const result = await agent.chat('rode os testes', undefined, { mode: 'direct' });

    expect(String(result.text ?? '')).toBe('Rodei os testes e tudo passou.');
    expect(String(result.text ?? '')).not.toContain('no execution receipt');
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

  it('does not trust a model self-declaration of uncertainty as evidence', async () => {
    const { agent } = buildAgent('I am not sure; I could not verify that number.');

    const result = await agent.chat('What is the latest revenue figure?', undefined, { mode: 'direct' });

    // Evidence sensitivity is structural: prose cannot switch the guard off.
    expect(String(result.text ?? '')).toContain('I need to verify before treating it as fact');
  });
});