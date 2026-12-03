import { describe, it, expect, afterEach } from '@jest/globals';

import {
  composeFailurePresentation,
  composeResetsAtLine,
  failurePresentationLabel,
  failureTryCommands,
  humanizeResetsAt,
  toFailureBlock,
} from '../../../../src/domain/surface/application/failure-presentation/FailurePresentationService.js';
import { classifyFailurePresentation } from '../../../../src/domain/surface/application/failure-presentation/classifyFailurePresentation.js';
import { createSurfaceResponse } from '../../../../src/contracts/surface/SurfaceResponseContract.js';
import { renderPlainSurfaceResponse } from '../../../../src/domain/surface/application/surface-response/SurfaceResponseRenderers.js';
import { getI18nService } from '../../../../src/i18n/index.js';
import type { FailurePresentation } from '../../../../src/contracts/surface/FailurePresentationContract.js';

describe('composeFailurePresentation — deterministic copy through the i18n facade', () => {
  it('composes English copy with the provider label and the first recovery command', () => {
    const presentation = classifyFailurePresentation({ httpStatus: 401, providerLabel: 'OpenAI' });
    const composed = composeFailurePresentation(presentation, { locale: 'en' });

    expect(composed.whatHappened).toBe('OpenAI rejected the credentials Zavorth sent.');
    expect(composed.likelyCause).toBe('The saved key is wrong, expired, or missing.');
    expect(composed.nextStep).toBe('Run zavorth setup to check the credential, then save a valid key.');
    expect(composed.tryCommands).toEqual(['zavorth setup', 'zavorth doctor']);
  });

  it('composes Portuguese copy through the repository pt catalog', () => {
    const presentation = classifyFailurePresentation({ httpStatus: 401, providerLabel: 'OpenAI' });
    const composed = composeFailurePresentation(presentation, { locale: 'pt' });

    expect(composed.whatHappened).toBe('OpenAI recusou as credenciais que o Zavorth enviou.');
    expect(composed.likelyCause).toBe('A chave salva está errada, expirada ou ausente.');
    expect(composed.nextStep).toBe(
      'Execute zavorth setup para verificar a credencial e depois salve uma chave válida.',
    );
    expect(composed.tryCommands).toEqual(['zavorth setup', 'zavorth doctor']);
  });

  it('falls back to the localized provider wording when no label exists', () => {
    const presentation = classifyFailurePresentation({ httpStatus: 401 });
    expect(composeFailurePresentation(presentation, { locale: 'en' }).whatHappened).toBe(
      'the provider rejected the credentials Zavorth sent.',
    );
    expect(composeFailurePresentation(presentation, { locale: 'pt' }).whatHappened).toBe(
      'o provedor recusou as credenciais que o Zavorth enviou.',
    );
  });

  it('uses code-specific copy where the situation has its own entry', () => {
    const quota = classifyFailurePresentation({ httpStatus: 402, providerLabel: 'OpenAI' });
    const composedQuota = composeFailurePresentation(quota, { locale: 'en' });
    expect(composedQuota.whatHappened).toBe('The billing quota on OpenAI is used up.');
    expect(composedQuota.tryCommands).toEqual(['zavorth providers switch']);

    const policy = classifyFailurePresentation({
      error: Object.assign(new Error('content filter blocked the request'), { category: 'content_policy' }),
    });
    const composedPolicy = composeFailurePresentation(policy, { locale: 'en' });
    expect(composedPolicy.whatHappened).toBe('the provider blocked the request because of its content rules.');
    expect(composedPolicy.nextStep).toBe('Rewrite the request to avoid the blocked topic, then send it again.');
    expect(composedPolicy.tryCommands).toEqual([]);
  });

  it('falls back from an unknown code to the class-level default copy', () => {
    const base = classifyFailurePresentation({ httpStatus: 429 });
    const fabricated: FailurePresentation = {
      ...base,
      taxon: { class: 'network', code: 'brand_new_code_never_in_catalog' },
    };
    const composed = composeFailurePresentation(fabricated, { locale: 'en' });
    expect(composed.whatHappened).toBe('The request to the provider did not complete.');
    expect(composed.nextStep).toBe('Check the connection and send the request again.');
  });

  it('keeps rate-limit copy free of a fixed command and of raw timestamps', () => {
    const presentation = classifyFailurePresentation({
      httpStatus: 429,
      error: Object.assign(new Error('too many requests'), { retryAfterMs: 30_000 }),
    });
    const composed = composeFailurePresentation(presentation, { locale: 'en' });
    expect(composed.tryCommands).toEqual([]);
    expect(composed.nextStep).toBe('Wait a moment and send the request again.');
    // resetsAt is wire data; catalog copy must never embed the raw ISO value.
    for (const field of [composed.whatHappened, composed.likelyCause, composed.nextStep]) {
      expect(field).not.toContain(presentation.resetsAt as string);
    }
  });

  it('carries redacted details and never a live secret (LEI ZERO)', () => {
    const liveSecret = 'live-secret-value-DO-NOT-LEAK';
    const presentation = classifyFailurePresentation({
      error: new Error(`billing rejected token ${liveSecret}`),
      secretCandidates: [liveSecret],
    });
    const composed = composeFailurePresentation(presentation, { locale: 'en' });
    expect(composed.details).toBeDefined();
    expect(composed.details).not.toContain(liveSecret);
    expect(JSON.stringify(composed)).not.toContain(liveSecret);
  });

  it('maps recovery flags onto real commands in order, deduplicated', () => {
    const presentation = classifyFailurePresentation({ httpStatus: 503 });
    expect(failureTryCommands(presentation)).toEqual(['zavorth providers switch', 'zavorth doctor']);

    const duplicated = classifyFailurePresentation({ httpStatus: 401 });
    // runSetup -> 'zavorth setup'; checkConfig -> 'zavorth doctor'.
    expect(failureTryCommands(duplicated)).toEqual(['zavorth setup', 'zavorth doctor']);

    const retryOnly = classifyFailurePresentation({ httpStatus: 429 });
    expect(failureTryCommands(retryOnly)).toEqual([]);
  });
});

describe('toFailureBlock and plain rendering', () => {
  it('projects a presentation onto the failure surface block', () => {
    const presentation = classifyFailurePresentation({ httpStatus: 401, providerLabel: 'OpenAI' });
    const block = toFailureBlock(presentation);
    expect(block).toEqual({ kind: 'failure', presentation, tone: 'danger' });
  });

  it('renders the failure block through renderPlainSurfaceResponse without hand-composed copy', () => {
    const liveSecret = 'sk-live-secret-value-DO-NOT-LEAK';
    const presentation = classifyFailurePresentation({
      error: new Error(`provider rejected the request with key ${liveSecret}`),
    });
    const response = createSurfaceResponse({
      id: 'failure-render-test',
      intent: 'generic',
      title: 'Command stopped',
      blocks: [toFailureBlock(presentation)],
    });

    const rendered = renderPlainSurfaceResponse(response);
    expect(rendered.text).toContain('What happened:');
    expect(rendered.text).toContain('Likely cause:');
    expect(rendered.text).toContain('Next step:');
    expect(rendered.text).toContain('Try: zavorth setup');
    expect(rendered.text).toContain('Details:');
    // LEI ZERO: only the masked raw line may surface, never the live value.
    expect(rendered.text).not.toContain(liveSecret);
  });

  it('omits the Try line when the recovery flags carry no fixed command', () => {
    const presentation = classifyFailurePresentation({ httpStatus: 429, providerLabel: 'OpenAI' });
    const response = createSurfaceResponse({
      id: 'failure-render-no-try',
      intent: 'generic',
      title: 'Command stopped',
      blocks: [toFailureBlock(presentation)],
    });
    const rendered = renderPlainSurfaceResponse(response);
    expect(rendered.text).not.toContain('Try:');
    expect(rendered.text).toContain('What happened:');
  });

  it('renders localized failure copy end to end for the catalog-backed pt locale', () => {
    const presentation = classifyFailurePresentation({ httpStatus: 503, providerLabel: 'OpenAI' });
    const block = toFailureBlock(presentation);
    // The plain renderer composes with the ambient service locale; drive PT
    // through the same composition path the renderer uses.
    const composed = composeFailurePresentation(block.presentation, { locale: 'pt' });
    expect(composed.whatHappened).toBe('OpenAI não conseguiu atender a solicitação agora.');
    expect(composed.nextStep).toBe(
      'Execute zavorth providers switch para mudar para outro provedor, ou aguarde e envie a solicitação novamente.',
    );
  });
});

describe('interpolation belt — braces and secrets in the provider label (phase U2, L7)', () => {
  it('strips braces from interpolated values so a label cannot re-substitute placeholders', () => {
    const presentation = classifyFailurePresentation({
      httpStatus: 401,
      providerLabel: 'Evil {command} Co',
    });
    const composed = composeFailurePresentation(presentation, { locale: 'en' });

    // The injected `{command}` is defused before interpolation: the label
    // renders as plain text and the REAL recovery command still fills the
    // {command} placeholder exactly once.
    expect(composed.whatHappened).toBe('Evil command Co rejected the credentials Zavorth sent.');
    expect(composed.nextStep).toBe('Run zavorth setup to check the credential, then save a valid key.');
    expect(JSON.stringify(composed)).not.toContain('{command}');
  });

  it('redacts a provider label carrying a live secret before interpolation (LEI ZERO)', () => {
    const liveSecret = 'sk-live-secret-value-DO-NOT-LEAK';
    const presentation = classifyFailurePresentation({
      httpStatus: 401,
      providerLabel: `Acme ${liveSecret}`,
    });
    const composed = composeFailurePresentation(presentation, { locale: 'en' });

    expect(composed.whatHappened).toContain('Acme');
    expect(composed.whatHappened).not.toContain(liveSecret);
    expect(JSON.stringify(composed)).not.toContain(liveSecret);
  });
});

describe('failure presentation line labels (phase U2, L4)', () => {
  it('resolves every label in English and Portuguese', () => {
    expect(failurePresentationLabel('whatHappened', { locale: 'en' })).toBe('What happened');
    expect(failurePresentationLabel('likelyCause', { locale: 'en' })).toBe('Likely cause');
    expect(failurePresentationLabel('nextStep', { locale: 'en' })).toBe('Next step');
    expect(failurePresentationLabel('try', { locale: 'en' })).toBe('Try');
    expect(failurePresentationLabel('details', { locale: 'en' })).toBe('Details');

    expect(failurePresentationLabel('whatHappened', { locale: 'pt' })).toBe('O que aconteceu');
    expect(failurePresentationLabel('likelyCause', { locale: 'pt' })).toBe('Causa provável');
    expect(failurePresentationLabel('nextStep', { locale: 'pt' })).toBe('Próximo passo');
    expect(failurePresentationLabel('try', { locale: 'pt' })).toBe('Tente');
    expect(failurePresentationLabel('details', { locale: 'pt' })).toBe('Detalhes');
  });

  it('localizes the failure block labels through the ambient locale, keeping the line format', () => {
    const i18n = getI18nService();
    const originalLocale = i18n.getLocale();
    const presentation = classifyFailurePresentation({ httpStatus: 503, providerLabel: 'OpenAI' });
    const response = createSurfaceResponse({
      id: 'failure-render-labels-u2',
      intent: 'generic',
      title: 'Command stopped',
      blocks: [toFailureBlock(presentation)],
    });

    try {
      // Ambient EN: identical bytes to the pre-U2 hardcoded labels.
      const renderedEn = renderPlainSurfaceResponse(response);
      expect(renderedEn.text).toContain('What happened: OpenAI could not serve the request right now.');
      expect(renderedEn.text).toContain('Likely cause:');
      expect(renderedEn.text).toContain('Next step:');
      expect(renderedEn.text).toContain('Try: zavorth providers switch | zavorth doctor');

      i18n.setLocale('pt');
      const renderedPt = renderPlainSurfaceResponse(response);
      expect(renderedPt.text).toContain('O que aconteceu: OpenAI não conseguiu atender a solicitação agora.');
      expect(renderedPt.text).toContain('Causa provável:');
      expect(renderedPt.text).toContain('Próximo passo:');
      expect(renderedPt.text).toContain('Tente: zavorth providers switch | zavorth doctor');
      expect(renderedPt.text).not.toContain('What happened:');
    } finally {
      i18n.setLocale(originalLocale);
    }
  });
});

describe('resetsAt humanization (phase U2, L3)', () => {
  it('humanizes a reset timestamp deterministically for a fixed now', () => {
    const now = new Date('2026-10-20T14:32:00');

    // 65 minutes ahead: clock time of the reset moment + compact window.
    expect(humanizeResetsAt(new Date('2026-10-20T15:37:00').toISOString(), now))
      .toEqual({ clockTime: '15:37', until: '1h 05m' });
    // 45 minutes ahead: minutes only.
    expect(humanizeResetsAt(new Date('2026-10-20T15:17:00').toISOString(), now))
      .toEqual({ clockTime: '15:17', until: '45m' });
    // 2 days and 3 hours ahead: days + padded hours.
    expect(humanizeResetsAt(new Date('2026-10-22T17:32:00').toISOString(), now))
      .toEqual({ clockTime: '17:32', until: '2d 03h' });
    // Already past: window clamps to zero, clock time still the target.
    expect(humanizeResetsAt(new Date('2026-10-20T14:02:00').toISOString(), now))
      .toEqual({ clockTime: '14:02', until: '0m' });
    // Unparseable timestamp: no humanization, catalog copy stays ISO-free.
    expect(humanizeResetsAt('not-a-timestamp', now)).toBeNull();
  });

  it('composes the localized resets-at line from the catalog template', () => {
    const base = classifyFailurePresentation({ httpStatus: 429 });
    const presentation: FailurePresentation = {
      ...base,
      resetsAt: new Date('2026-10-20T15:37:00').toISOString(),
    };
    const now = new Date('2026-10-20T14:32:00');

    expect(composeResetsAtLine(presentation, { locale: 'en', now })).toBe('Limit resets at 15:37 (in 1h 05m)');
    expect(composeResetsAtLine(presentation, { locale: 'pt', now })).toBe('O limite é restabelecido às 15:37 (em 1h 05m)');
  });

  it('omits the resets-at line when no parseable timestamp exists', () => {
    const base = classifyFailurePresentation({ httpStatus: 429 });
    expect(composeResetsAtLine(base)).toBeNull();
    expect(composeResetsAtLine({ ...base, resetsAt: 'not-a-timestamp' })).toBeNull();
  });

  it('renders the humanized resets-at line inside the plain failure block', () => {
    const i18n = getI18nService();
    const originalLocale = i18n.getLocale();
    // 30s of headroom keeps the window stable across the classify→render gap.
    const target = new Date(Date.now() + 65 * 60_000 + 30_000);
    const base = classifyFailurePresentation({ httpStatus: 429, providerLabel: 'OpenAI' });
    const presentation: FailurePresentation = { ...base, resetsAt: target.toISOString() };
    const response = createSurfaceResponse({
      id: 'failure-render-resetsat-u2',
      intent: 'generic',
      title: 'Command stopped',
      blocks: [toFailureBlock(presentation)],
    });

    try {
      const clockTime = `${String(target.getHours()).padStart(2, '0')}:${String(target.getMinutes()).padStart(2, '0')}`;
      const rendered = renderPlainSurfaceResponse(response);
      expect(rendered.text).toContain(`Limit resets at ${clockTime} (in 1h 05m)`);
      // Raw ISO timestamps never reach the rendered prose.
      expect(rendered.text).not.toContain(presentation.resetsAt as string);

      i18n.setLocale('pt');
      const renderedPt = renderPlainSurfaceResponse(response);
      expect(renderedPt.text).toContain(`O limite é restabelecido às ${clockTime} (em 1h 05m)`);
    } finally {
      i18n.setLocale(originalLocale);
    }
  });
});
