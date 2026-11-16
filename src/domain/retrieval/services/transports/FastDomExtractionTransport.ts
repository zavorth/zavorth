import { TokenDietSynthesizer, type SynthesizedDietResult } from '../TokenDietSynthesizer.js';
import type { ExtractRequest, ExtractedDocument } from '../../contracts/IEpistemicRetrievalEngine.js';
import { safeFetch } from '../../../security/SafeFetchService.js';

export interface DomInspectionVerdict {
  isSpaPlaceholder: boolean;
  isCloudflareChallenge: boolean;
  synthesized: SynthesizedDietResult;
  rawHtml: string;
}

export class FastDomExtractionTransport {
  public static async inspectAndExtract(
    request: ExtractRequest
  ): Promise<{ document: ExtractedDocument; verdict: DomInspectionVerdict }> {
    const startTime = Date.now();
    const timeout = request.timeoutMs ?? 15000;

    const response = await safeFetch(request.url, {
      method: 'GET',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(timeout),
    }, {
      serviceName: 'Epistemic Fast DOM extraction',
      forceHttps: false,
    });

    const status = response.status;
    const rawHtml = await response.text();
    const durationMs = Date.now() - startTime;

    const synthesized = TokenDietSynthesizer.synthesize(rawHtml, {
      url: request.url,
      maxContentTokens: request.maxContentTokens,
      includeLinks: request.includeLinks,
      includeImages: request.includeImages,
    });

    // SPA detection: empty container + javascript notice
    const hasSpaRoot =
      /<div\s+id=["'](?:root|app|__next|__nuxt)["']\s*><\/div>/i.test(rawHtml) ||
      /<div\s+id=["'](?:root|app|__next|__nuxt)["']\s*>\s*<\/div>/i.test(rawHtml);
    const hasJsRequiredNotice =
      /you\s+need\s+to\s+enable\s+javascript/i.test(rawHtml) ||
      /requires\s+javascript\s+to\s+run/i.test(rawHtml);
    const isSpaPlaceholder = (hasSpaRoot && synthesized.estimatedDietTokens < 120) || (hasJsRequiredNotice && synthesized.estimatedDietTokens < 100);

    // Anti-bot detection
    const isCloudflareChallenge =
      status === 403 ||
      status === 429 ||
      /cf-browser-verification|just\s+a\s+moment\.\.\.|attention\s+required!\s*\|\s*cloudflare/i.test(rawHtml);

    const document: ExtractedDocument = {
      url: request.url,
      title: synthesized.title,
      rawHtmlByteLength: synthesized.rawByteLength,
      contentMarkdown: synthesized.markdown,
      tokenCount: synthesized.estimatedDietTokens,
      compressionRatio: synthesized.compressionRatio,
      transportUsed: 'fast_dom',
      fromCache: false,
      durationMs,
    };

    return {
      document,
      verdict: {
        isSpaPlaceholder,
        isCloudflareChallenge,
        synthesized,
        rawHtml,
      },
    };
  }
}
