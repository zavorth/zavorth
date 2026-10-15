import { describe, it, expect } from '@jest/globals';
import type { ProbeObservation } from '../../src/domain/providers/infrastructure/interview/ProbeObservationContract.js';
import {
  PROVIDER_INTERVIEW_QUESTIONS,
  getInterviewQuestionForObservation,
} from '../../src/domain/providers/infrastructure/interview/providerInterviewQuestions.manifest.js';

describe('ProviderInterviewQuestionsManifest (Exhaustiveness Guarantee)', () => {
  const allNonOkObservations: Array<Exclude<ProbeObservation, 'okCompatible'>> = [
    'unreachable',
    'tlsFailure',
    'authRejected',
    'forbidden',
    'nonJson',
    'noModelListing',
    'unexpectedEnvelope',
  ];

  it('maps every non-ok ProbeObservation to an interview question definition', () => {
    for (const obs of allNonOkObservations) {
      const question = PROVIDER_INTERVIEW_QUESTIONS[obs];
      expect(question).toBeDefined();
      expect(question.observation).toBe(obs);
      expect(question.title.length).toBeGreaterThan(0);
      expect(question.description.length).toBeGreaterThan(0);
      expect(question.i18nKey).toMatch(/^providers\.interview\./);
      expect(question.choices.length).toBeGreaterThanOrEqual(2);

      for (const choice of question.choices) {
        expect(choice.id.length).toBeGreaterThan(0);
        expect(choice.label.length).toBeGreaterThan(0);
        expect([
          'set_config',
          'set_manual_models',
          'custom_endpoint',
          'declarative_wire',
          'delegate_authoring',
          'retry',
          'abort',
        ]).toContain(choice.actionType);
      }
    }
  });

  it('retrieves questions via getInterviewQuestionForObservation', () => {
    const unreachableQ = getInterviewQuestionForObservation('unreachable');
    expect(unreachableQ.title).toBe('Provider Endpoint Unreachable');

    const envelopeQ = getInterviewQuestionForObservation('unexpectedEnvelope');
    expect(envelopeQ.title).toBe('Unexpected Request/Response Envelope');
  });

  it('throws an error if an invalid observation is requested', () => {
    expect(() => getInterviewQuestionForObservation('invalidObs' as unknown as 'unreachable')).toThrow();
  });
});
