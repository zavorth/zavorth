import { describe, it, expect } from '@jest/globals';

import {
  composeFailurePresentation,
  failureTryCommands,
  toFailureBlock,
} from '../../../../src/domain/surface/application/failure-presentation/FailurePresentationService.js';
import { classifyFailurePresentation } from '../../../../src/domain/surface/application/failure-presentation/classifyFailurePresentation.js';
import { createSurfaceResponse } from '../../../../src/contracts/surface/SurfaceResponseContract.js';
import { renderPlainSurfaceResponse } from '../../../../src/domain/surface/application/surface-response';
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

  it('composes Portuguese copy through the curated pt catalog', () => {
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
    // resetsAt is wire data; curated copy must never embed the raw ISO value.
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

  it('renders localized failure copy end to end for the curated pt locale', () => {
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
