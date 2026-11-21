import { TokenDietSynthesizer } from '../TokenDietSynthesizer.js';
import type { ExtractRequest, ExtractedDocument } from '../../contracts/IEpistemicRetrievalEngine.js';
import { logger } from '../../../../ai-gateway/shared/utils/logger.js';

export class HeadlessBrowserSecurityError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'HeadlessBrowserSecurityError';
  }
}

export class HeadlessCdpExtractionTransport {
  public static async extract(request: ExtractRequest): Promise<ExtractedDocument> {
    const startTime = Date.now();
    logger.info(`[HeadlessCdpTransport] Attempting headless rendering for: ${request.url}`);

    // Check if puppeteer or playwright is available dynamically without hard dependency
    let browser: { close: () => Promise<void> } | null = null;
    try {
      // Dynamic import to prevent hard crash if puppeteer is optional in environment
      // @ts-expect-error dynamic optional import
      const puppeteer = await import('puppeteer');
      if (puppeteer && puppeteer.launch) {
        browser = await puppeteer.launch({
          headless: true,
          args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
        });
        // @ts-expect-error dynamic optional call
        const page = await browser.newPage();
        await page.goto(request.url, { waitUntil: 'networkidle2', timeout: request.timeoutMs ?? 20000 });
        const renderedHtml = (await page.content()) as string;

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
    } catch (err) {
      logger.warn(
        `[HeadlessCdpTransport] Headless browser execution unavailable: ${
          err instanceof Error ? err.message : String(err)
        }. Falling back to diagnostic markdown payload.`
      );
    } finally {
      if (browser) {
        try {
          await browser.close();
        } catch {
          // Ignore close errors
        }
      }
    }

    // Diagnostic fallback when headless browser is not provisioned on host
    const simulatedMd = `# Page Render Notice: ${request.url}\n\n*Notice: This target requires a JavaScript execution environment (SPA/CDP) to render its dynamic DOM tree. The host environment does not have a Chromium binary installed. Install chromium or configure a headless browser adapter to read this target.*`;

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
