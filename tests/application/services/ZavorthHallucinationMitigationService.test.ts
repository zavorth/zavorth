import { ZavorthHallucinationMitigationService } from '../../../src/application/services/ZavorthHallucinationMitigationService.js';
import { classifyHallucinationTurn } from '../../../src/domain/security/HallucinationTurnClassifier';

const NOW = new Date('2026-05-10T12:00:00.000Z');

/**
 * The policy service is deliberately signal-driven: it never reads prose, so a
 * caller must classify the turn first. These tests therefore go through
 * classifyHallucinationTurn exactly as ConversationalAgent and
 * AgentRunLlmRuntimeExecutor do. Execution-claim signals are structural: they
 * derive from receipt/attempt facts (toolReceiptCount + executionAttempted),
 * never from response wording.
 */
function reviewTurn(service: ZavorthHallucinationMitigationService, input: {
  requestText: string;
  responseText: string;
  evidenceTexts?: string[];
  toolReceiptCount?: number;
  executionAttempted?: boolean;
}) {
  const evidenceTexts = input.evidenceTexts ?? [];
  const toolReceiptCount = input.toolReceiptCount ?? 0;
  return service.reviewResponse({
    requestText: input.requestText,
    responseText: input.responseText,
    evidenceTexts,
    toolReceiptCount,
    ...classifyHallucinationTurn({
      requestText: input.requestText,
      responseText: input.responseText,
      toolReceiptCount,
      executionAttempted: input.executionAttempted,
    }),
  });
}

describe('ZavorthHallucinationMitigationService', () => {
  it('mitigates current factual claims without evidence', () => {
    const service = new ZavorthHallucinationMitigationService({ now: () => NOW });

    const review = reviewTurn(service, {
      requestText: 'Quem e o CEO atual da empresa X?',
      responseText: 'O CEO atual da empresa X e Maria Silva.',
    });

    expect(review.status).toBe('mitigated');
    expect(review.groundedness).toBe('unsupported');
    expect(review.currentOrUnstable).toBe(true);
    expect(review.outputText).toContain('Reliability note');
    expect(review.outputText).toContain('I need to verify before treating it as fact');
  });

  it('mitigates execution attempts that produced no receipts (structural signal)', () => {
    const service = new ZavorthHallucinationMitigationService({ now: () => NOW });

    const review = reviewTurn(service, {
      requestText: 'rode os testes',
      responseText: 'Rodei os testes e tudo passou.',
      toolReceiptCount: 0,
      executionAttempted: true,
    });

    expect(review.status).toBe('mitigated');
    expect(review.executionClaimWithoutReceipt).toBe(true);
    expect(review.outputText).toContain('no execution receipt');
  });

  it('never flags a claim-looking sentence without the structural attempt signal', () => {
    const service = new ZavorthHallucinationMitigationService({ now: () => NOW });

    const review = reviewTurn(service, {
      requestText: 'rode os testes',
      responseText: 'Rodei os testes e tudo passou.',
      toolReceiptCount: 0,
      executionAttempted: false,
    });

    expect(review.status).toBe('allow');
    expect(review.executionClaimWithoutReceipt).toBe(false);
    expect(review.outputText).toBe('Rodei os testes e tudo passou.');
  });

  it('adds no execution note when the attempt produced receipts', () => {
    const service = new ZavorthHallucinationMitigationService({ now: () => NOW });

    const review = reviewTurn(service, {
      requestText: 'rode os testes',
      responseText: 'Rodei os testes e tudo passou.',
      toolReceiptCount: 2,
      executionAttempted: true,
    });

    expect(review.status).toBe('allow');
    expect(review.executionClaimWithoutReceipt).toBe(false);
    expect(review.outputText).toBe('Rodei os testes e tudo passou.');
  });

  it('allows grounded evidence-sensitive answers', () => {
    const service = new ZavorthHallucinationMitigationService({ now: () => NOW });

    const review = reviewTurn(service, {
      requestText: 'resuma as noticias de hoje com fontes',
      responseText: 'Segundo as fontes, houve novos anuncios.',
      evidenceTexts: ['web_search:\nQUALITY_GATE: fresh_news_results_ok'],
      toolReceiptCount: 1,
    });

    expect(review.status).toBe('allow');
    expect(review.groundedness).toBe('grounded');
    expect(review.outputText).toBe('Segundo as fontes, houve novos anuncios.');
  });

  it('does not burden stable everyday answers', () => {
    const service = new ZavorthHallucinationMitigationService({ now: () => NOW });

    const review = service.reviewResponse({
      requestText: 'me ensine uma receita simples de panqueca',
      responseText: 'Misture leite, ovo e farinha, depois doure em uma frigideira.',
    });

    expect(review.status).toBe('allow');
    expect(review.groundedness).toBe('not-applicable');
    expect(review.outputText).toBe('Misture leite, ovo e farinha, depois doure em uma frigideira.');
  });

  it('exposes prompt guidance for model-side discipline', () => {
    const service = new ZavorthHallucinationMitigationService();

    expect(service.buildInstruction()).toContain('ANTI-HALLUCINATION DISCIPLINE');
    expect(service.buildInstruction()).toContain('Do not invent quotes');
  });
});
