import { UserFacingResponseService } from '../../../src/application/services/UserFacingResponseService.js';

describe('UserFacingResponseService', () => {
  it('formats polished execution output without losing the success cue', () => {
    const text = UserFacingResponseService.formatExecutionOutput(
      'Gemini CLI',
      {
        success: true,
        stdout: 'Tudo certo por aqui.',
      },
    );

    expect(text).toContain('Gemini CLI: ready.');
    expect(text).toContain('Result:');
    expect(text).toContain('Tudo certo por aqui.');
  });

  it('formats structured research success with question and answer blocks', () => {
    const text = UserFacingResponseService.formatStructuredResearchSuccess(
      'deixar a tampa do notebook quase fechada faz mal?',
      [
        'Nao costuma causar dano so por causa do angulo, mas pode piorar a ventilacao.',
        'Se o notebook depende das entradas de ar na base, o calor pode aumentar.',
        'Em uso leve, isso tende a ser menos problematico.',
      ].join('\n'),
    );

    expect(text).toContain('Research completed.');
    expect(text).toContain('question: deixar a tampa do notebook quase fechada faz mal?');
    expect(text).toContain('Direct answer:');
    expect(text).toContain('Useful details:');
    expect(text).toContain('If you want, I can summarize more or go deeper.');
  });

  it('formats Stitch success like a visual delivery', () => {
    const text = UserFacingResponseService.formatExecutionOutput(
      'Google Stitch',
      {
        success: true,
        artifacts: [
          { kind: 'stitch_screenshot' },
          { kind: 'stitch_html' },
        ],
      },
    );

    expect(text).toContain('Google Stitch: generation completed.');
    expect(text).toContain('Generated output:');
    expect(text).toContain('Image preview: 1');
    expect(text).toContain('Exported HTML: 1');
    expect(text).toContain('How this reaches you:');
    expect(text).toContain('Ideal for showing:');
  });
});
