import { resolveExperienceRequestedTools } from '../../../../src/domain/surface/experience/ExperienceCoreService.js';

describe('resolveExperienceRequestedTools', () => {
  it('routes a natural-language council request to review_council', () => {
    expect(resolveExperienceRequestedTools('antes de commitar, revisa isso com o conselho')).toEqual([
      'review_council',
    ]);
  });

  it('does not invent tools for ordinary conversation', () => {
    expect(resolveExperienceRequestedTools('qual é a capital da França?')).toEqual([]);
  });
});
