import { parseReviewCouncilDirective } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilDirective.js';

describe('parseReviewCouncilDirective', () => {
  it('detects a council request in Portuguese and English', () => {
    expect(parseReviewCouncilDirective('revise isso com o conselho').councilRequested).toBe(true);
    expect(parseReviewCouncilDirective('faça uma revisão profunda do auth').councilRequested).toBe(true);
    expect(parseReviewCouncilDirective('quero um time de revisores olhando isso').councilRequested).toBe(true);
    expect(parseReviewCouncilDirective('run the council on my changes').councilRequested).toBe(true);
    expect(parseReviewCouncilDirective('deep review please').councilRequested).toBe(true);
  });

  it('detects the open requests a non-technical operator actually writes', () => {
    expect(parseReviewCouncilDirective('antes de commitar, quero uma revisção bem completa disso').councilRequested).toBe(true);
    expect(parseReviewCouncilDirective('me dá uma segunda opinião sériea, com vários revisores').councilRequested).toBe(true);
    expect(parseReviewCouncilDirective('review this properly with a review team').councilRequested).toBe(true);
  });

  it('does not trigger on an ordinary review request', () => {
    expect(parseReviewCouncilDirective('revise meu código').councilRequested).toBe(false);
    expect(parseReviewCouncilDirective('look at the failing test').councilRequested).toBe(false);
  });

  it('leaves model and provider wording for the assistant to interpret', () => {
    const directive = parseReviewCouncilDirective('revise com o conselho usando o modelo opus do openrouter');

    expect(directive.councilRequested).toBe(true);
    expect(Object.keys(directive)).toEqual(['councilRequested']);
  });
});
