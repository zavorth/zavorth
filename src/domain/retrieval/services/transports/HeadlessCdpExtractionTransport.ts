import { TokenDietSynthesizer } from '../TokenDietSynthesizer.js';
import type { ExtractRequest, ExtractedDocument } from '../../contracts/IEpistemicRetrievalEngine.js';
import { logger } from '../../../../ai-gateway/shared/utils/logger.js';
import { withSharedBrowserPage } from '../../../browser/SharedBrowserPage.js';

const EXTRACTION_TIMEOUT_MS = 20_000;

/**
 * Renders a page through the shared browser runtime. This used to launch an
 * independent Puppeteer process, which duplicated browser ownership and could
 * not participate in the shared capacity, profile, or eviction policy.
 */
export class HeadlessCdpExtractionTransport {
  public static async extract(request: ExtractRequest): Promise<ExtractedDocument> {
    const startTime = Date.now();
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
          await page.goto(request.url, {
            waitUntil: 'networkidle',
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
