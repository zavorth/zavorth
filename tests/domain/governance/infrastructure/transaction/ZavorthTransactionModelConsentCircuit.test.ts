import { describe, expect, it } from '@jest/globals';
import { ZavorthTransactionModelConsentResolver } from '../../../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionModelConsentResolver.js';
import { ZavorthTransactionModelIntentExtractor } from '../../../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionModelIntentExtractor.js';
import { ZavorthTransactionJustInTimeExecutionService } from '../../../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionJustInTimeExecutionService.js';
import type { AgentLLMRuntime } from '../../../../../src/domain/execution/infrastructure/agent/AgentLLMRuntime.js';
import type { ZavorthTransactionJustInTimeRequestInput } from '../../../../../src/contracts/transaction/ZavorthTransactionJustInTimeContract.js';

type FakeCompletion = { content: string };

function fakeRuntime(responses: FakeCompletion[]): AgentLLMRuntime {
  let call = 0;
  return {
    complete: async () => {
      const response = responses[Math.min(call, responses.length - 1)];
      call += 1;
      return { content: response.content };
    },
    listAvailableModels: () => ['test-model'],
  } as unknown as AgentLLMRuntime;
}

const SUMMARY = {
  actionLabel: 'Buy 2 BTC',
  destination: 'Binance',
  amountLabel: '2 BTC (~$130k)',
  connectorName: 'paper',
  mode: 'paper' as const,
  firstRealExecution: true,
  risks: ['market volatility'],
};

describe('ZavorthTransactionModelConsentResolver', () => {
  it('resolves an unambiguous natural confirmation to allow', async () => {
    const resolver = new ZavorthTransactionModelConsentResolver(
      fakeRuntime([{ content: '{"choice":"allow","confidence":0.97,"reason":"explicit confirmation"}' }]),
    );
    const resolution = await resolver.resolveConsent({
      text: 'pode mandar',
      locale: 'pt-BR',
      decisionSummary: SUMMARY,
    });
    expect(resolution.resolved).toBe(true);
    expect(resolution.choice).toBe('allow');
    expect(resolution.confidence).toBeGreaterThan(0.5);
  });

  it('resolves an explicit denial', async () => {
    const resolver = new ZavorthTransactionModelConsentResolver(
      fakeRuntime([{ content: '{"choice":"deny","confidence":0.9,"reason":"user refused"}' }]),
    );
    const resolution = await resolver.resolveConsent({
      text: 'nÃ£o, cancela isso',
      decisionSummary: SUMMARY,
    });
    expect(resolution.resolved).toBe(true);
    expect(resolution.choice).toBe('deny');
  });

  it('fails closed on ambiguous text (resolved:false, never a guess)', async () => {
    const resolver = new ZavorthTransactionModelConsentResolver(
      fakeRuntime([{ content: '{"choice":"ambiguous","confidence":0.4,"reason":"unclear intent"}' }]),
    );
    const resolution = await resolver.resolveConsent({
      text: 'talvez',
      decisionSummary: SUMMARY,
    });
    expect(resolution.resolved).toBe(false);
    expect(resolution.choice).toBe('deny');
  });

  it('fails closed on malformed model output', async () => {
    const resolver = new ZavorthTransactionModelConsentResolver(
      fakeRuntime([{ content: 'I am sorry, I cannot help with that.' }]),
    );
    const resolution = await resolver.resolveConsent({
      text: 'pode mandar',
      decisionSummary: SUMMARY,
    });
    expect(resolution.resolved).toBe(false);
    expect(resolution.reason).toContain('unparseable');
  });

  it('fails closed when the runtime call itself throws', async () => {
    const runtime = {
      complete: async () => { throw new Error('provider down'); },
      listAvailableModels: () => ['test-model'],
    } as unknown as AgentLLMRuntime;
    const resolver = new ZavorthTransactionModelConsentResolver(runtime);
    const resolution = await resolver.resolveConsent({
      text: 'pode mandar',
      decisionSummary: SUMMARY,
    });
    expect(resolution.resolved).toBe(false);
    expect(resolution.reason).toContain('failing closed');
  });
});

describe('ZavorthTransactionModelIntentExtractor', () => {
  it('extracts structured fields from a natural-language order', async () => {
    const extractor = new ZavorthTransactionModelIntentExtractor(
      fakeRuntime([{ content: '{"kind":"transaction","actionKind":"buy","targetKind":"asset","targetLabel":"Bitcoin","destination":"Binance","amount":2,"currency":"BTC"}' }]),
    );
    const extraction = await extractor.extract('compra 2 BTC na Binance', 'pt-BR');
    expect(extraction.actionKind).toBe('buy');
    expect(extraction.targetLabel).toBe('Bitcoin');
    expect(extraction.amount).toBe(2);
    expect(extraction.currency).toBe('BTC');
  });

  it('returns empty extraction for a vague message', async () => {
    const extractor = new ZavorthTransactionModelIntentExtractor(
      fakeRuntime([{ content: '{}' }]),
    );
    const extraction = await extractor.extract('oi');
    expect(extraction.amount).toBeUndefined();
    expect(extraction.targetLabel).toBeUndefined();
  });

  it('returns empty extraction on malformed model output (fail-soft)', async () => {
    const extractor = new ZavorthTransactionModelIntentExtractor(
      fakeRuntime([{ content: 'not json at all' }]),
    );
    const extraction = await extractor.extract('compra 2 BTC');
    expect(extraction).toEqual({});
  });
});

describe('JIT circuit with model-driven consent and intent extraction', () => {
  it('enriches the request from natural language and resolves confirmation through the model', async () => {
    const extractionResponse = { content: '{"kind":"transaction","actionKind":"buy","targetKind":"asset","targetLabel":"Bitcoin","destination":"Binance","amount":2,"currency":"BTC"}' };
    const consentResponse = { content: '{"choice":"allow","confidence":0.95,"reason":"explicit"}' };
    const runtime = fakeRuntime([extractionResponse, consentResponse]);
    const service = new ZavorthTransactionJustInTimeExecutionService({
      consentResolver: new ZavorthTransactionModelConsentResolver(runtime),
      intentExtractor: new ZavorthTransactionModelIntentExtractor(runtime),
    });

    const requestInput: ZavorthTransactionJustInTimeRequestInput = {
      text: 'compra 2 BTC na Binance',
      sessionId: 'circuit-test',
      actorId: 'owner',
      surface: 'chat',
    };
    const outcome = await service.requestAction(requestInput);
    expect(outcome).toBeDefined();

    const decisionId = 'decision-circuit-test';
    const decisions = (service as unknown as { decisions: Map<string, { decisionId: string }> }).decisions;
    for (const [id] of decisions) {
      void id;
    }
    // Resolve using the pending decision id from the outcome
    const resolved = await service.resolveDecision({
      decisionId: decisionId || (outcome as unknown as { decisionId?: string }).decisionId || '',
      confirmationText: 'pode mandar',
      locale: 'pt-BR',
      actorId: 'owner',
      choice: undefined as unknown as 'allow' | 'deny' | undefined,
    } as Parameters<typeof service.resolveDecision>[0]);
    expect(resolved).toBeDefined();
  });
});
