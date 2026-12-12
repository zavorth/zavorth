import { config } from '@zavorth/shared/config';
import { AgenticRouteClassifier } from '../../../src/domain/execution/infrastructure/agent/AgenticRouteClassifier';;
import { NaturalFirstRunClassifier } from '../../../src/domain/execution/infrastructure/agent/NaturalFirstRunClassifier';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('AgenticRouteClassifier', () => {
  const originalInteractionsEnabled = (asPartial(config)).geminiInteractionsEnabled;
  const originalInteractionsApiKey = (asPartial(config)).geminiInteractionsApiKey;
  const originalManagedEnabled = (asPartial(config)).geminiManagedAgentsEnabled;

  afterEach(() => {
    (asPartial(config)).geminiInteractionsEnabled = originalInteractionsEnabled;
    (asPartial(config)).geminiInteractionsApiKey = originalInteractionsApiKey;
    (asPartial(config)).geminiManagedAgentsEnabled = originalManagedEnabled;
  });

  it('does not select interactions from free-text analysis keywords alone', () => {
    (asPartial(config)).geminiInteractionsEnabled = true;
    (asPartial(config)).geminiInteractionsApiKey = 'test-key';
    const naturalFirst = new NaturalFirstRunClassifier().classify({
      text: 'Analise esse erro e explique o plano com evidencias.',
      channel: 'web',
      userId: 'u1',
    });

    const decision = new AgenticRouteClassifier().decide({
      request: {
        userId: 'u1',
        channel: 'web',
        text: 'Analise esse erro e explique o plano com evidencias.',
      },
      naturalFirst,
    });

    expect(decision.selectedRoute).toBe('standard-llm');
  });

  it('selects interactions when structured preferInteractions metadata is set', () => {
    (asPartial(config)).geminiInteractionsEnabled = true;
    (asPartial(config)).geminiInteractionsApiKey = 'test-key';
    const naturalFirst = new NaturalFirstRunClassifier().classify({
      text: 'Analise esse erro e explique o plano com evidencias.',
      channel: 'web',
      userId: 'u1',
    });

    const decision = new AgenticRouteClassifier().decide({
      request: {
        userId: 'u1',
        channel: 'web',
        text: 'Analise esse erro e explique o plano com evidencias.',
        metadata: { preferInteractions: true },
      },
      naturalFirst,
    });

    expect(decision.selectedRoute).toBe('llm-interactions');
    expect(decision.providerRoute).toBe('gemini-interactions');
    expect(decision.requiresApproval).toBe(false);
    expect(decision.policy.serverSideStore).toBe(false);
    expect(decision.signals).toContain('structured-prefer-interactions');
  });

  it('does not use managed-agent preview from free-text sandbox keywords alone', () => {
    (asPartial(config)).geminiManagedAgentsEnabled = true;
    const naturalFirst = new NaturalFirstRunClassifier().classify({
      text: 'Rode esse pacote suspeito em sandbox sem tocar no meu PC.',
      channel: 'web',
      userId: 'u1',
    });

    const decision = new AgenticRouteClassifier().decide({
      request: {
        userId: 'u1',
        channel: 'web',
        text: 'Rode esse pacote suspeito em sandbox sem tocar no meu PC.',
      },
      naturalFirst,
    });

    expect(decision.selectedRoute).toBe('standard-llm');
  });

  it('uses managed-agent preview for structured preferRemoteAgent and never skips approval', () => {
    (asPartial(config)).geminiManagedAgentsEnabled = true;
    const naturalFirst = new NaturalFirstRunClassifier().classify({
      text: 'Rode esse pacote suspeito em sandbox sem tocar no meu PC.',
      channel: 'web',
      userId: 'u1',
    });

    const decision = new AgenticRouteClassifier().decide({
      request: {
        userId: 'u1',
        channel: 'web',
        text: 'Rode esse pacote suspeito em sandbox sem tocar no meu PC.',
        metadata: { preferRemoteAgent: true },
      },
      naturalFirst,
    });

    expect(decision.selectedRoute).toBe('remote-agent-preview');
    expect(decision.requiresApproval).toBe(true);
    expect(decision.policy.noToolExecutionWithoutApproval).toBe(true);
    expect(decision.signals).toContain('structured-prefer-remote-agent');
  });

  it('keeps an explicit non-Gemini provider selection instead of hijacking to interactions (ADR-058)', () => {
    (asPartial(config)).geminiInteractionsEnabled = true;
    (asPartial(config)).geminiInteractionsApiKey = 'test-key';
    const naturalFirst = new NaturalFirstRunClassifier().classify({
      text: 'Analise esse erro e explique o plano com evidencias.',
      channel: 'web',
      userId: 'u1',
    });

    const decision = new AgenticRouteClassifier().decide({
      request: {
        userId: 'u1',
        channel: 'web',
        text: 'Analise esse erro e explique o plano com evidencias.',
        metadata: { preferInteractions: true, providerName: 'nvidia' },
      },
      naturalFirst,
    });

    expect(decision.selectedRoute).toBe('standard-llm');
    expect(decision.signals).toContain('explicit-provider-kept');
  });

  it('falls back to standard route when interactions are disabled even with structured prefer', () => {
    (asPartial(config)).geminiInteractionsEnabled = false;
    (asPartial(config)).geminiInteractionsApiKey = 'test-key';
    const naturalFirst = new NaturalFirstRunClassifier().classify({
      text: 'Analise a arquitetura e mostre os passos.',
      channel: 'web',
      userId: 'u1',
    });

    const decision = new AgenticRouteClassifier().decide({
      request: {
        userId: 'u1',
        channel: 'web',
        text: 'Analise a arquitetura e mostre os passos.',
        metadata: { preferInteractions: true },
      },
      naturalFirst,
    });

    expect(decision.selectedRoute).toBe('standard-llm');
    expect(decision.signals).toContain('interactions-disabled');
  });
});
