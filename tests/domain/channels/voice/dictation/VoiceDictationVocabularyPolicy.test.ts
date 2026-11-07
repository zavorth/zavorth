import { buildVoiceDictationPrompt } from '../../../../../src/domain/channels/voice/dictation/VoiceDictationVocabularyPolicy.js';

describe('VoiceDictationVocabularyPolicy', () => {
  it('returns no prompt when the project has no vocabulary', () => {
    expect(buildVoiceDictationPrompt([])).toBeNull();
    expect(buildVoiceDictationPrompt([{ term: '   ', kind: 'technical' }])).toBeNull();
  });

  it('names the project terms so the recognizer can use them', () => {
    const prompt = buildVoiceDictationPrompt([
      { term: 'Zavorth', kind: 'proper-noun' },
      { term: 'whisper.cpp', kind: 'technical' },
    ]);

    expect(prompt).toContain('Zavorth');
    expect(prompt).toContain('whisper.cpp');
  });

  it('drops a repeated term regardless of its casing', () => {
    const prompt = buildVoiceDictationPrompt([
      { term: 'Zavorth', kind: 'proper-noun' },
      { term: 'zavorth', kind: 'technical' },
    ]);

    expect(prompt?.match(/Zavorth/gu)).toHaveLength(1);
  });

  it('keeps the terms within the limit the caller allows', () => {
    const vocabulary = Array.from({ length: 30 }, (_, index) => ({
      term: `term${index}`,
      kind: 'technical' as const,
    }));

    const prompt = buildVoiceDictationPrompt(vocabulary, { maxTerms: 5 });

    expect(prompt).toContain('term0');
    expect(prompt).not.toContain('term29');
  });
});
