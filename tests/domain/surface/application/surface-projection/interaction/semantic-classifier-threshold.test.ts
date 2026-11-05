import {
  SemanticApprovalClassifier,
  type IApprovalClassifier,
  type ClassifierPolicy,
  type SemanticDecisionResult,
} from '../../../../../../src/domain/surface/application/surface-projection/interaction/SemanticApprovalClassifier.js';
import { formatChannelApprovalString } from '../../../../../../src/i18n/localization/channelApprovalStrings.js';
import { type LLMAdapter } from '../../../../../../src/domain/providers/infrastructure/adapters/LLMAdapterContract.js';

describe('Unit Test: Semantic Approval Classifier Threshold & Localized Clarification Fallback', () => {
  const defaultPolicy: ClassifierPolicy = {
    maxTokens: 16,
    temperature: 0,
  };

  it('propagates sub-governor confidence so the RiskGovernor refuses the proposal', async () => {
    const mockLlm: LLMAdapter = {
      complete: jest.fn().mockResolvedValue(
        JSON.stringify({
          intent: 'approve',
          confidence: 0.4,
          directives: [],
        }),
      ),
    } as unknown as LLMAdapter;

    const classifier: IApprovalClassifier = new SemanticApprovalClassifier(mockLlm, defaultPolicy);
    const result: SemanticDecisionResult = await classifier.classifyDecision({
      text: 'talvez mas não sei bem',
    });

    expect(result.intent).toBe('APPROVE');
    expect(result.confidence).toBe(0.4);
  });

  it('formats prompt.clarificationNeeded in Portuguese when user locale is pt-BR', () => {
    const localizedMessage = formatChannelApprovalString('prompt.clarificationNeeded', {}, 'pt-BR');

    expect(localizedMessage).toBe(
      'Não foi possível determinar sua decisão com certeza. Por favor, selecione o número da opção ou clique em um dos botões.',
    );
    expect(localizedMessage).not.toContain('prompt.clarificationNeeded');
  });

  it('formats prompt.clarificationNeeded in English when user locale is en', () => {
    const localizedMessage = formatChannelApprovalString('prompt.clarificationNeeded', {}, 'en');

    expect(localizedMessage).toBe(
      'I could not determine your decision with certainty. Please select an option number or click one of the buttons.',
    );
    expect(localizedMessage).not.toContain('prompt.clarificationNeeded');
  });

  it('fails closed to UNKNOWN when the provider fails or returns junk', async () => {
    const failingLlm: LLMAdapter = {
      complete: jest.fn().mockRejectedValue(new Error('LLM connection offline')),
    } as unknown as LLMAdapter;

    const classifier = new SemanticApprovalClassifier(failingLlm, defaultPolicy);
    const result = await classifier.classifyDecision({ text: 'sim com certeza' });

    expect(result.intent).toBe('UNKNOWN');
    expect(result.confidence).toBe(0);
  });

  it('returns APPROVE with high confidence when the semantic evaluation is confident', async () => {
    const approvingLlm: LLMAdapter = {
      complete: jest.fn().mockResolvedValue(
        JSON.stringify({
          intent: 'approve',
          confidence: 0.95,
          directives: [],
        }),
      ),
    } as unknown as LLMAdapter;

    const classifier = new SemanticApprovalClassifier(approvingLlm, defaultPolicy);
    const result = await classifier.classifyDecision({ text: 'manda bala, pode rodar' });

    expect(result.intent).toBe('APPROVE');
    expect(result.confidence).toBe(0.95);
  });
});
