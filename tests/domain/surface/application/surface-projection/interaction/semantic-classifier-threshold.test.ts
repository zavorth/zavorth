import {
  SemanticApprovalClassifier,
  type IApprovalClassifier,
  type ClassifierPolicy,
  type ApprovalClassificationResult,
} from '../../../../../../src/domain/surface/application/surface-projection/interaction/SemanticApprovalClassifier.js';
import { formatChannelApprovalString } from '../../../../../../src/services/localization/channelApprovalStrings.js';
import type { LLMAdapter } from '../../../../../../src/adapters/llm/LLMAdapterContract.js';

describe('Unit Test: Semantic Approval Classifier Threshold & Localized Clarification Fallback', () => {
  const defaultPolicy: ClassifierPolicy = {
    maxTokens: 16,
    temperature: 0,
    confidenceThreshold: 0.75,
  };

  it('returns needs_clarification when model confidence is below the threshold', async () => {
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
    const result: ApprovalClassificationResult = await classifier.classify({
      text: 'talvez mas não sei bem',
    });

    expect(result.intent).toBe('needs_clarification');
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

  it('falls back to needs_clarification without calling any regex when LLM returns invalid JSON or fails', async () => {
    const failingLlm: LLMAdapter = {
      complete: jest.fn().mockRejectedValue(new Error('LLM connection offline')),
    } as unknown as LLMAdapter;

    const classifier = new SemanticApprovalClassifier(failingLlm, defaultPolicy);
    const result = await classifier.classify({ text: 'sim com certeza' });

    expect(result.intent).toBe('needs_clarification');
    expect(result.confidence).toBe(0);
  });

  it('returns approve with high confidence when model semantic evaluation is above threshold', async () => {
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
    const result = await classifier.classify({ text: 'manda bala, pode rodar' });

    expect(result.intent).toBe('approve');
    expect(result.confidence).toBe(0.95);
  });
});
