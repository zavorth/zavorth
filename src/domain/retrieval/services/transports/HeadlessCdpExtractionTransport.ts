import { TokenDietSynthesizer } from '../TokenDietSynthesizer.js';
import type { ExtractRequest, ExtractedDocument } from '../../contracts/IEpistemicRetrievalEngine.js';
import { logger } from '../../../../ai-gateway/shared/utils/logger.js';
import { assertPublicHttpTargetAllowed } from '../../../../ai-gateway/lib/security/egressGuard.js';

export class HeadlessBrowserUnavailableError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'HeadlessBrowserUnavailableError';
  }
}

export class HeadlessBrowserSecurityError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'HeadlessBrowserSecurityError';
  }
}

type HeadlessRoute = {
  request(): { url(): string };
  continue(): Promise<void>;
  abort(errorCode?: string): Promise<void>;
};

type HeadlessPage = {
  goto(url: string, options: { waitUntil: string; timeout: number }): Promise<unknown>;
  content(): Promise<string>;
};

type HeadlessContext = {
  newPage(): Promise<HeadlessPage>;
  route(
    pattern: string,
    handler: (route: HeadlessRoute) => Promise<void>,
  ): Promise<void>;
  close(): Promise<void>;
};

type HeadlessBrowser = {
  newContext(): Promise<HeadlessContext>;
  close(): Promise<void>;
};

export type HeadlessModule = {
  chromium: {
    launch(options: { headless: boolean; args: string[] }): Promise<HeadlessBrowser>;
  };
};

export type HeadlessCdpExtractionTransportOptions = {
  /** Injectable Playwright loader for tests and alternative compositions. */
  loadPlaywright?: () => Promise<HeadlessModule>;
  /** Injectable egress policy for every browser request. */
  validateUrl?: (url: string) => Promise<unknown>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readHeadlessPage(value: unknown): HeadlessPage | null {
  if (!isRecord(value)) {
    return null;
  }
  const goto = value['goto'];
  const content = value['content'];
  if (typeof goto !== 'function' || typeof content !== 'function') {
    return null;
  }
  return {
    goto: async (url, options) => {
      await Reflect.apply(goto, value, [url, options]);
    },
    content: async () => {
      const rendered: unknown = await Reflect.apply(content, value, []);
      return typeof rendered === 'string' ? rendered : '';
    },
  };
}

function readHeadlessContext(value: unknown): HeadlessContext | null {
  if (!isRecord(value)) {
    return null;
  }
  const newPage = value['newPage'];
  const route = value['route'];
  const close = value['close'];
  if (
    typeof newPage !== 'function'
    || typeof route !== 'function'
    || typeof close !== 'function'
  ) {
    return null;
  }
  return {
    newPage: async () => {
      const page: unknown = await Reflect.apply(newPage, value, []);
      const typedPage = readHeadlessPage(page);
      if (!typedPage) {
        throw new HeadlessBrowserUnavailableError('Playwright returned an invalid page.');
      }
      return typedPage;
    },
    route: async (pattern, handler) => {
      await Reflect.apply(route, value, [pattern, handler]);
    },
    close: async () => {
      await Reflect.apply(close, value, []);
    },
  };
}

function readHeadlessBrowser(value: unknown): HeadlessBrowser | null {
  if (!isRecord(value)) {
    return null;
  }
  const newContext = value['newContext'];
  const close = value['close'];
  if (typeof newContext !== 'function' || typeof close !== 'function') {
    return null;
  }
  return {
    newContext: async () => {
      const context: unknown = await Reflect.apply(newContext, value, []);
      const typedContext = readHeadlessContext(context);
      if (!typedContext) {
        throw new HeadlessBrowserUnavailableError(
          'Playwright returned a context without request interception support.',
        );
      }
      return typedContext;
    },
    close: async () => {
      await Reflect.apply(close, value, []);
    },
  };
}

function readHeadlessModule(value: unknown): HeadlessModule | null {
  if (!isRecord(value)) {
    return null;
  }
  const defaultExport = value['default'];
  const candidates = [value, defaultExport];
  for (const candidate of candidates) {
    if (!isRecord(candidate)) {
      continue;
    }
    const chromium = candidate['chromium'];
    if (!isRecord(chromium)) {
      continue;
    }
    const launch = chromium['launch'];
    if (typeof launch !== 'function') {
      continue;
    }
    return {
      chromium: {
        launch: async (options) => {
          const browser: unknown = await Reflect.apply(launch, chromium, [options]);
          const typedBrowser = readHeadlessBrowser(browser);
          if (!typedBrowser) {
            throw new HeadlessBrowserUnavailableError(
              'Playwright returned an invalid browser instance.',
            );
          }
          return typedBrowser;
        },
      },
    };
  }
  return null;
}

async function loadDefaultPlaywright(): Promise<HeadlessModule> {
  const failures: string[] = [];
  for (const moduleName of ['playwright-core', 'playwright']) {
    try {
      const imported: unknown = await import(moduleName);
      const playwright = readHeadlessModule(imported);
      if (playwright) {
        return playwright;
      }
      failures.push(`${moduleName}: module does not expose chromium.launch`);
    } catch (error: unknown) {
      failures.push(
        `${moduleName}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  throw new HeadlessBrowserUnavailableError(
    `Headless rendering requires playwright-core or playwright with chromium.launch. ${failures.join('; ')}`,
  );
}

function isBrowserLocalUrl(url: string): boolean {
  return /^(?:about|data|blob):/i.test(String(url || ''));
}

export class HeadlessCdpExtractionTransport {
  private readonly loadPlaywright: () => Promise<HeadlessModule>;
  private readonly validateUrl: (url: string) => Promise<unknown>;

  public constructor(options: HeadlessCdpExtractionTransportOptions = {}) {
    this.loadPlaywright = options.loadPlaywright ?? loadDefaultPlaywright;
    this.validateUrl = options.validateUrl
      ?? ((url: string) => assertPublicHttpTargetAllowed(url, {
        serviceName: 'Epistemic headless extraction',
      }));
  }

  public async extract(request: ExtractRequest): Promise<ExtractedDocument> {
    const startTime = Date.now();
    logger.info(`[HeadlessCdpTransport] Attempting headless rendering for: ${request.url}`);

    let browser: HeadlessBrowser | null = null;
    let context: HeadlessContext | null = null;
    let operationError: unknown = null;
    let renderedDocument: ExtractedDocument | null = null;
    let securityViolation: HeadlessBrowserSecurityError | null = null;

    try {
      const playwright = await this.loadPlaywright();
      browser = await playwright.chromium.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
      });
      context = await browser.newContext();
      await context.route('**/*', async (route) => {
        const targetUrl = route.request().url();
        if (isBrowserLocalUrl(targetUrl)) {
          await route.continue();
          return;
        }
        try {
          await this.validateUrl(targetUrl);
          await route.continue();
        } catch (error: unknown) {
          securityViolation = new HeadlessBrowserSecurityError(
            `Headless extraction blocked an unsafe browser request to ${targetUrl}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
          await route.abort('blockedbyclient');
        }
      });

      const page = await context.newPage();
      await page.goto(request.url, {
        waitUntil: 'networkidle2',
        timeout: request.timeoutMs ?? 20_000,
      });
      if (securityViolation) {
        throw securityViolation;
      }
      const renderedHtml = await page.content();
      const synthesized = TokenDietSynthesizer.synthesize(renderedHtml, {
        url: request.url,
        maxContentTokens: request.maxContentTokens,
        includeLinks: request.includeLinks,
        includeImages: request.includeImages,
      });

      renderedDocument = {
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
    } catch (error: unknown) {
      operationError = securityViolation ?? error;
    } finally {
      const cleanupErrors: string[] = [];
      if (context) {
        try {
          await context.close();
        } catch (error: unknown) {
          cleanupErrors.push(
            `context close failed: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
      if (browser) {
        try {
          await browser.close();
        } catch (error: unknown) {
          cleanupErrors.push(
            `browser close failed: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
      if (cleanupErrors.length > 0) {
        logger.warn('[HeadlessCdpTransport] Browser cleanup failed.', {
          errors: cleanupErrors,
        });
        if (!operationError) {
          operationError = new HeadlessBrowserUnavailableError(
            `Headless rendering cleanup failed: ${cleanupErrors.join('; ')}`,
          );
        }
      }
    }

    if (operationError) {
      if (operationError instanceof HeadlessBrowserUnavailableError
        || operationError instanceof HeadlessBrowserSecurityError) {
        throw operationError;
      }
      throw new Error(
        `Headless rendering failed: ${
          operationError instanceof Error ? operationError.message : String(operationError)
        }`,
      );
    }
    if (!renderedDocument) {
      throw new HeadlessBrowserUnavailableError(
        'Headless rendering completed without producing a document.',
      );
    }
    return renderedDocument;
  }
}
