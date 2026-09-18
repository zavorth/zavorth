import { TemporalDateAnchoringService } from '../../src/services/localization/TemporalDateAnchoringService.js';

describe('TemporalDateAnchoringService (Phase 19 - F19.5)', () => {
  const refDate = new Date('2026-09-18T12:00:00.000Z');
  const service = new TemporalDateAnchoringService();

  it('anchors English relative dates accurately', () => {
    const text = 'Task submitted yesterday, validated today, deployed tomorrow.';
    const result = service.anchorDates(text, refDate, 'en');

    expect(result.modified).toBe(true);
    expect(result.text).toContain('on 2026-09-17'); // yesterday
    expect(result.text).toContain('on 2026-09-18'); // today
    expect(result.text).toContain('on 2026-09-19'); // tomorrow
    expect(result.matchedPatterns).toContain('yesterday');
    expect(result.matchedPatterns).toContain('today');
    expect(result.matchedPatterns).toContain('tomorrow');
  });

  it('anchors English dynamic "N days ago" expressions', () => {
    const text = 'Incident resolved 5 days ago without regressions.';
    const result = service.anchorDates(text, refDate, 'en');

    expect(result.modified).toBe(true);
    expect(result.text).toContain('on 2026-09-13');
    expect(result.matchedPatterns).toContain('n_days_ago');
  });

  it('anchors Portuguese relative dates loaded from JSON catalog', () => {
    const text = 'Reunião ocorreu ontem e follow-up será amanhã.';
    const result = service.anchorDates(text, refDate, 'pt');

    expect(result.modified).toBe(true);
    expect(result.text).toContain('em 2026-09-17'); // ontem
    expect(result.text).toContain('em 2026-09-19'); // amanhã
    expect(result.matchedPatterns).toContain('yesterday');
    expect(result.matchedPatterns).toContain('tomorrow');
  });

  it('anchors Portuguese dynamic patterns with or without diacritics', () => {
    const text1 = 'Atualizado há 3 dias pelo operador.';
    const result1 = service.anchorDates(text1, refDate, 'pt');
    expect(result1.text).toContain('em 2026-09-15');

    const text2 = 'Migrado 2 dias atras sem indisponibilidade.';
    const result2 = service.anchorDates(text2, refDate, 'pt');
    expect(result2.text).toContain('em 2026-09-16');
  });

  it('anchors Spanish relative dates loaded from JSON catalog', () => {
    const text = 'El despliegue finalizó ayer y el informe sale hoy.';
    const result = service.anchorDates(text, refDate, 'es');

    expect(result.modified).toBe(true);
    expect(result.text).toContain('el 2026-09-17'); // ayer
    expect(result.text).toContain('el 2026-09-18'); // hoy
  });

  it('falls back to English gracefully for unsupported locales', () => {
    const text = 'Release scheduled yesterday.';
    const result = service.anchorDates(text, refDate, 'xx-unsupported');

    expect(result.modified).toBe(true);
    expect(result.text).toContain('on 2026-09-17');
  });
});
