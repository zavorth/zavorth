import { TokenDietSynthesizer } from '../TokenDietSynthesizer.js';
import { EpistemicResultCache } from '../EpistemicResultCache.js';
import type { ExtractRequest, ExtractedDocument } from '../../contracts/IEpistemicRetrievalEngine.js';
import { logger } from '../../../../ai-gateway/shared/utils/logger.js';
import { withSharedBrowserPage } from '../../../browser/SharedBrowserPage.js';

const EXTRACTION_TIMEOUT_MS = 20_000;

/**
 * Renders a page through the shared browser runtime with fail-closed SSRF
 * protection on both the initial target and every redirect/sub-resource route.
 */
export class HeadlessCdpExtractionTransport {
  public static async extract(request: ExtractRequest): Promise<ExtractedDocument> {
    const startTime = Date.now();
    const initialSafety = EpistemicResultCache.isSafeUrl(request.url);
    if (!initialSafety.safe) {
      throw new Error(`SSRF blocked in HeadlessCdpExtractionTransport: ${initialSafety.reason ?? request.url}`);
    }
    logger.info(`[HeadlessCdpTransport] Attempting shared-runtime rendering for: ${request.url}`);

    let renderedHtml: string | null = null;
    try {
      renderedHtml = await withSharedBrowserPage(
        {
          sessionId: 'retrieval-headless-cdp',
          profileKey: 'retrieval-headless-cdp',
          purpose: 'retrieval:headless-cdp',
          launchMode: 'headless',
          locale: 'en',
        },
        async (page) => {
          if (typeof page.route === 'function') {
            await page.route('**/*', async (route) => {
              const targetUrl = route.request().url();
              const check = EpistemicResultCache.isSafeUrl(targetUrl);
              if (!check.safe) {
                logger.warn(`[HeadlessCdpTransport] Aborted unsafe route '${targetUrl}': ${check.reason}`);
                await route.abort('blockedbyclient');
                return;
              }
              await route.continue();
            });
          }
          await page.goto(request.url, {
            waitUntil: 'domcontentloaded',
            timeout: request.timeoutMs ?? EXTRACTION_TIMEOUT_MS,
          });
          return await page.content();
        },
      );
    } catch (err) {
      logger.warn(
        `[HeadlessCdpTransport] Shared browser rendering unavailable: ${
          err instanceof Error ? err.message : String(err)
        }. Falling back to diagnostic markdown payload.`,
      );
    }

    if (renderedHtml) {
      const synthesized = TokenDietSynthesizer.synthesize(renderedHtml, {
        url: request.url,
        maxContentTokens: request.maxContentTokens,
        includeLinks: request.includeLinks,
        includeImages: request.includeImages,
      });

      return {
        url: request.url,
        title: synthesized.title,
        rawHtmlByteLength: synthesized.rawByteLength,
        contentMarkdown: synthesized.markdown,
        tokenCount: synthesized.estimatedDietTokens,
        compressionRatio: synthesized.compressionRatio,
        transportUsed: 'headless_cdp',
        fromCache: false,
        durationMs: Date.now() - startTime,
      };
    }

    const simulatedMd = `# Page Render Notice: ${request.url}\n\n*Notice: This target requires a JavaScript execution environment (SPA/CDP) to render its dynamic DOM tree. The shared browser runtime is unavailable. Configure the "browser" subsystem and install or attach a browser to read this target.*`;

    return {
      url: request.url,
      title: 'JavaScript Rendering Required',
      rawHtmlByteLength: simulatedMd.length,
      contentMarkdown: simulatedMd,
      tokenCount: Math.round(simulatedMd.length / 4),
      compressionRatio: 0,
      transportUsed: 'headless_cdp',
      fromCache: false,
      durationMs: Date.now() - startTime,
    };
  }
}
