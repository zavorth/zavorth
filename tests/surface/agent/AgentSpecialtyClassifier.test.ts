import { describe, expect, it } from '@jest/globals';
import { AgentSpecialtyClassifierService } from '../../../src/domain/surface/application/agent/AgentSpecialtyClassifierService.js';

describe('AgentSpecialtyClassifierService Suite (UI vs Doc Discrimination)', () => {
  const classifier = new AgentSpecialtyClassifierService();

  it('respects explicit specialty declaration over heuristics', () => {
    expect(
      classifier.classify({
        declaredSpecialty: 'doc',
        tag: 'button',
        intent: 'create component',
      }),
    ).toBe('doc');

    expect(
      classifier.classify({
        declaredSpecialty: 'ui',
        tag: 'p',
        intent: 'write documentation',
      }),
    ).toBe('ui');
  });

  it('classifies UI operations based on semantic intent', () => {
    expect(
      classifier.classify({
        intent: 'draw vector component layout and adjust button contrast',
      }),
    ).toBe('ui');

    expect(
      classifier.classify({
        intent: 'ajustar estilos e raio de borda do card',
      }),
    ).toBe('ui');
  });

  it('classifies Doc operations based on semantic intent', () => {
    expect(
      classifier.classify({
        intent: 'stream copy text for hero title and technical description',
      }),
    ).toBe('doc');

    expect(
      classifier.classify({
        intent: 'redigir documentação e parágrafo explicativo',
      }),
    ).toBe('doc');
  });

  it('classifies based on HTML tag semantics when intent is absent', () => {
    expect(classifier.classify({ tag: 'button' })).toBe('ui');
    expect(classifier.classify({ tag: 'nav' })).toBe('ui');
    expect(classifier.classify({ tag: 'section' })).toBe('ui');

    expect(classifier.classify({ tag: 'h1' })).toBe('doc');
    expect(classifier.classify({ tag: 'p' })).toBe('doc');
    expect(classifier.classify({ tag: 'article' })).toBe('doc');
  });

  it('classifies based on node identifier conventions', () => {
    expect(classifier.classify({ nodeId: 'btn_primary_cta' })).toBe('ui');
    expect(classifier.classify({ nodeId: 'card_features_grid' })).toBe('ui');

    expect(classifier.classify({ nodeId: 'hero_heading_title' })).toBe('doc');
    expect(classifier.classify({ nodeId: 'n_doc_paragraph' })).toBe('doc');
  });

  it('defaults gracefully to UI for generic spatial canvas operations', () => {
    expect(classifier.classify({})).toBe('ui');
  });
});
