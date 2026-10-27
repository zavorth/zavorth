import { describe, expect, it } from '@jest/globals';
import {
  scoreLearnedKnowledgeIntent,
  equalPillarWeights,
} from '../../../../src/domain/memory/learned-knowledge/LearnedKnowledgePlaneService.js';

describe('scoreLearnedKnowledgeIntent', () => {
  it('returns equal weights for empty or missing messages', () => {
    expect(scoreLearnedKnowledgeIntent('')).toEqual(equalPillarWeights());
    expect(scoreLearnedKnowledgeIntent(undefined)).toEqual(equalPillarWeights());
  });

  it('lifts the workflows pillar when procedure signals fire', () => {
    const weights = scoreLearnedKnowledgeIntent('can you follow the deployment checklist and run the release procedure?');
    expect(weights.workflows).toBeGreaterThan(1);
    expect(weights.conversation).toBe(1);
  });

  it('lifts the about-you pillar when preference signals fire', () => {
    const weights = scoreLearnedKnowledgeIntent('prefiro respostas curtas, sempre em portugues');
    expect(weights['about-you']).toBeGreaterThan(1);
    expect(weights.conversation).toBe(1);
  });

  it('lifts both when the message carries procedure AND preference signals', () => {
    const weights = scoreLearnedKnowledgeIntent('sempre use o fluxo de deploy e prefiro notificacoes por email');
    expect(weights.workflows).toBeGreaterThan(1);
    expect(weights['about-you']).toBeGreaterThan(1);
  });

  it('keeps all pillars at weight >= 1 (budget allocation, never routing)', () => {
    const weights = scoreLearnedKnowledgeIntent('nonexistent topic xyzzy');
    for (const pillar of ['workflows', 'conversation', 'about-you', 'knowledge'] as const) {
      expect(weights[pillar]).toBeGreaterThanOrEqual(1);
    }
  });

  it('fires on CJK procedure signals too', () => {
    const weights = scoreLearnedKnowledgeIntent('请按照工作流部署');
    expect(weights.workflows).toBeGreaterThan(1);
  });
});
