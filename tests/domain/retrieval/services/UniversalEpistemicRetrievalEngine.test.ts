import { describe, expect, it } from '@jest/globals';
import { TokenDietSynthesizer } from '../../../../src/domain/retrieval/services/TokenDietSynthesizer.js';
import { UniversalEpistemicRetrievalEngine } from '../../../../src/domain/retrieval/services/UniversalEpistemicRetrievalEngine.js';
import {
  HeadlessBrowserSecurityError,
  HeadlessBrowserUnavailableError,
} from '../../../../src/domain/retrieval/services/transports/HeadlessCdpExtractionTransport.js';

function makeFastDomDocument(isSpaPlaceholder: boolean) {
  const rawHtml = '<html><body><div id="root"></div></body></html>';
  const synthesized = TokenDietSynthesizer.synthesize(rawHtml, {
    url: 'https://8.8.8.8/',
  });
  return {
    document: {
      url: 'https://8.8.8.8/',
      title: 'Fast DOM',
      rawHtmlByteLength: synthesized.rawByteLength,
      contentMarkdown: synthesized.markdown,
      tokenCount: synthesized.estimatedDietTokens,
      compressionRatio: synthesized.compressionRatio,
      transportUsed: 'fast_dom' as const,
      fromCache: false,
      durationMs: 1,
    },
    verdict: {
      isSpaPlaceholder,
      isCloudflareChallenge: false,
      synthesized,
      rawHtml,
    },
  };
}

describe('UniversalEpistemicRetrievalEngine', () => {
  it('returns the verified Fast DOM document when automatic headless escalation is unavailable', async () => {
    let headlessCalls = 0;
    const engine = new UniversalEpistemicRetrievalEngine({
      validateUrl: async () => undefined,
      fastDomTransport: {
        inspectAndExtract: async () => makeFastDomDocument(true),
      },
      headlessTransport: {
        extract: async () => {
          headlessCalls += 1;
          throw new HeadlessBrowserUnavailableError('browser binary is missing');
        },
      },
    });

    const first = await engine.extract({ url: 'https://8.8.8.8/' });
    const cached = await engine.extract({ url: 'https://8.8.8.8/' });

    expect(first.transportUsed).toBe('fast_dom');
    expect(first.fromCache).toBe(false);
    expect(cached.transportUsed).toBe('fast_dom');
    expect(cached.fromCache).toBe(true);
    expect(headlessCalls).toBe(1);
  });

  it('does not reuse an automatic extraction as an explicit headless result', async () => {
    const engine = new UniversalEpistemicRetrievalEngine({
      validateUrl: async () => undefined,
      fastDomTransport: {
        inspectAndExtract: async () => makeFastDomDocument(true),
      },
      headlessTransport: {
        extract: async () => {
          throw new HeadlessBrowserUnavailableError('browser binary is missing');
        },
      },
    });

    await engine.extract({ url: 'https://8.8.8.8/' });

    await expect(engine.extract({
      url: 'https://8.8.8.8/',
      mode: 'headless_cdp',
    })).rejects.toBeInstanceOf(HeadlessBrowserUnavailableError);
  });

  it('propagates a browser egress violation instead of falling back', async () => {
    const engine = new UniversalEpistemicRetrievalEngine({
      validateUrl: async () => undefined,
      fastDomTransport: {
        inspectAndExtract: async () => makeFastDomDocument(true),
      },
      headlessTransport: {
        extract: async () => {
          throw new HeadlessBrowserSecurityError('private subresource blocked');
        },
      },
    });

    await expect(engine.extract({ url: 'https://8.8.8.8/' }))
      .rejects.toBeInstanceOf(HeadlessBrowserSecurityError);
  });
});
