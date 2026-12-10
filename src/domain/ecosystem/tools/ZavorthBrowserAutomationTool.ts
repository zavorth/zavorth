import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import http from 'http';
import https from 'https';
import { assertPublicHttpTargetAllowed } from '../../../ai-gateway/lib/security/egressGuard.js';
import type { BrowserContext, Page } from 'playwright';
import { asErrorLike } from '../../../utils/errorLike.js';
import { BaseTool } from './BaseTool.js';
import { buildToolExecutionFailure, serializeToolFailure } from './ToolExecutionFailure.js';
import type { ToolDefinition } from '@zavorth/domain/providers/domain/ports/ILanguageModelProvider.ts';
import { logger } from '../../../logger.js';
import { BrowserRuntimeError } from '../../browser/BrowserRuntimeContract.js';
import { getSharedBrowserRuntime } from '../../browser/SharedBrowserRuntime.js';
import { withSharedBrowserPage } from '../../browser/SharedBrowserPage.js';

const SESSION_ID = 'zavorth-browser-automation';
const PROFILE_KEY = 'zavorth-browser-automation';
const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * Advanced browser automation backed by the single shared browser runtime.
 * Every action reserves a page from the runtime, so this tool never launches
 * a second Chromium or spawns child Playwright scripts.
 */
export class ZavorthBrowserAutomationTool extends BaseTool {
  public readonly name = 'zavorth_browser_automation';

  public readonly description =
    'Advanced browser automation — navigate, click, type, screenshot, extract text, evaluate JavaScript, wait for selectors, manage cookies, and download files. Uses the shared browser runtime so Meeting, automation, extraction, and QA never start competing browsers.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        description: "Action: 'navigate', 'click', 'type', 'screenshot', 'extract', 'evaluate', 'wait_for', 'cookies', 'get_html', 'get_text', 'pdf', 'download', 'download_all', 'links'.",
      },
      url: {
        type: 'string',
        description: 'URL to navigate to (for navigate action).',
      },
      selector: {
        type: 'string',
        description: 'CSS selector for click, type, wait_for, extract actions.',
      },
      text: {
        type: 'string',
        description: 'Text to type into an element (for type action).',
      },
      script: {
        type: 'string',
        description: 'JavaScript code to evaluate in the page context.',
      },
      output_path: {
        type: 'string',
        description: 'File path to save screenshot or PDF output.',
      },
      wait_ms: {
        type: 'number',
        description: 'Milliseconds to wait (for wait_for timeout). Default: 30000.',
      },
      cookie_name: {
        type: 'string',
        description: 'Cookie name for get/delete operations.',
      },
      cookie_value: {
        type: 'string',
        description: 'Cookie value (for set operation).',
      },
      cookie_domain: {
        type: 'string',
        description: 'Cookie domain (for set operation).',
      },
      user_agent: {
        type: 'string',
        description: 'Custom User-Agent string.',
      },
      viewport_width: {
        type: 'number',
        description: 'Viewport width in pixels. Default: 1280.',
      },
      viewport_height: {
        type: 'number',
        description: 'Viewport height in pixels. Default: 720.',
      },
      headless: {
        type: 'boolean',
        description: 'Run browser in headless mode. Default: true.',
      },
      min_size: {
        type: 'number',
        description: 'Minimum file size in bytes to download.',
      },
      max_size: {
        type: 'number',
        description: 'Maximum file size in bytes to download.',
      },
      only_types: {
        type: 'string',
        description: 'Comma-separated MIME types or extensions to download (e.g., "pdf,jpg,zip").',
      },
      mirror: {
        type: 'boolean',
        description: 'Mirror mode: recreate directory structure from URL. Default: false.',
      },
      concurrent: {
        type: 'number',
        description: 'Number of concurrent downloads (max 5). Default: 3.',
      },
    },
    required: ['action'],
  };

  private positiveInteger(value: unknown, fallback: number): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : fallback;
  }

  private parseOnlyTypes(onlyTypes: string): string[] {
    if (!onlyTypes) return [];
    return onlyTypes
      .split(',')
      .map((type) => type.trim().toLowerCase())
      .filter((type) => type.length > 0);
  }

  private getMimeTypeCategory(mimeType: string, fileName: string): string {
    const ext = fileName.split('.').pop()?.toLowerCase() || '';
    if (ext === 'pdf' || mimeType.includes('pdf')) return 'pdf';
    if (ext.match(/^(jpg|jpeg|png|gif|webp|bmp|svg|ico)$/) || mimeType.includes('image/')) return 'images';
    if (ext.match(/^(zip|rar|gz|tar|7z|bz2)$/) || mimeType.includes('archive') || mimeType.includes('compressed')) return 'archives';
    return 'other';
  }

  private requireUrl(args: Record<string, unknown>, action: string): string {
    const url = String(args.url || '').trim();
    if (!url) throw new Error(`"url" is required for ${action}.`);
    return this.assertHttpUrl(url);
  }

  private assertHttpUrl(url: string): string {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`Unsupported URL protocol "${parsed.protocol}" for browser automation.`);
    }
    return url;
  }

  private resolveWorkspacePath(value: unknown, fallback: string): string {
    return this.assertInsideWorkspace(path.resolve(String(value || fallback)));
  }

  private assertInsideWorkspace(candidate: string): string {
    const root = path.resolve(process.cwd());
    const relative = path.relative(root, candidate);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new Error(`Output path must stay inside the workspace: "${candidate}".`);
    }
    return candidate;
  }

  private async goto(page: Page, url: string, waitUntil: 'load' | 'domcontentloaded' | 'networkidle' = 'networkidle'): Promise<void> {
    await this.assertAllowedTarget(url);
    await page.goto(this.assertHttpUrl(url), { waitUntil, timeout: DEFAULT_TIMEOUT_MS });
  }

  /**
   * Rejects loopback, private, link-local, and metadata targets before the
   * shared runtime is asked to launch a browser. Local automation remains
   * opt-in through ALLOW_PRIVATE_BROWSER_AUTOMATION_TARGETS.
   */
  private async assertAllowedTarget(rawUrl: string): Promise<void> {
    await assertPublicHttpTargetAllowed(rawUrl, {
      serviceName: 'Browser automation',
      allowPrivateEnvVar: 'ALLOW_PRIVATE_BROWSER_AUTOMATION_TARGETS',
    });
  }

  private async withPage<T>(
    action: string,
    args: Record<string, unknown>,
    operation: (page: Page, context: BrowserContext) => Promise<T>,
  ): Promise<T> {
    const targetUrl = String(args.url || '').trim();
    if (targetUrl) {
      await this.assertAllowedTarget(targetUrl);
    }

    const launchMode: 'headless' | 'headed' = args.headless === false ? 'headed' : 'headless';
    const request = {
      sessionId: SESSION_ID,
      profileKey: PROFILE_KEY,
      purpose: `zavorth-browser-automation:${action}`,
      launchMode,
    };
    const run = () => withSharedBrowserPage(
      request,
      async (page, context) => {
        await page.setViewportSize({
          width: this.positiveInteger(args.viewport_width, 1280),
          height: this.positiveInteger(args.viewport_height, 720),
        });
        return await operation(page, context);
      },
    );

    try {
      return await run();
    } catch (error: unknown) {
      // A live session keeps its launch mode. This tool owns one reusable
      // session, so a requested mode change releases it and starts once more
      // instead of failing the user action or silently ignoring the request.
      if (!(error instanceof BrowserRuntimeError) || error.code !== 'BROWSER_SESSION_CONFLICT') {
        throw error;
      }
      await getSharedBrowserRuntime().release(SESSION_ID).catch(() => undefined);
      return await run();
    }
  }

  private fail(operation: string, error: unknown): string {
    logger.warn(`[Zavorth Browser Automation] ${operation} failed`, error);
    return serializeToolFailure(buildToolExecutionFailure({ error, operation }));
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || '');
    if (!action) return 'Error: "action" parameter is required.';

    try {
      switch (action) {
        case 'navigate': return await this.navigate(args);
        case 'click': return await this.click(args);
        case 'type': return await this.typeText(args);
        case 'screenshot': return await this.screenshot(args);
        case 'extract': return await this.extract(args);
        case 'evaluate': return await this.evaluate(args);
        case 'wait_for': return await this.waitFor(args);
        case 'cookies': return await this.manageCookies(args);
        case 'get_html': return await this.getHtml(args);
        case 'get_text': return await this.getText(args);
        case 'pdf': return await this.generatePdf(args);
        case 'download': return await this.downloadFile(args);
        case 'download_all': return await this.downloadAll(args);
        case 'links': return await this.extractLinks(args);
        default: return `Error: action "${action}" is invalid. Valid: navigate, click, type, screenshot, extract, evaluate, wait_for, cookies, get_html, get_text, pdf, download, download_all, links.`;
      }
    } catch (error: unknown) {
      return this.fail(`zavorth browser ${action}`, error);
    }
  }

  private async navigate(args: Record<string, unknown>): Promise<string> {
    const url = this.requireUrl(args, 'navigate');
    const userAgent = String(args.user_agent || '').trim();

    return await this.withPage('navigate', args, async (page) => {
      if (userAgent) await page.setExtraHTTPHeaders({ 'User-Agent': userAgent });
      const response = await page.goto(url, { waitUntil: 'networkidle', timeout: DEFAULT_TIMEOUT_MS });
      const title = await page.title();
      return `Navigation successful:\n${JSON.stringify({
        url: page.url(),
        title,
        status: response?.status() ?? 'unknown',
        loaded: true,
      })}`;
    });
  }

  private async click(args: Record<string, unknown>): Promise<string> {
    const url = this.requireUrl(args, 'click');
    const selector = String(args.selector || '').trim();
    if (!selector) return 'Error: "selector" is required for click.';
    const timeout = this.positiveInteger(args.wait_ms, DEFAULT_TIMEOUT_MS);

    return await this.withPage('click', args, async (page) => {
      await this.goto(page, url);
      await page.click(selector, { timeout });
      return `Click complete: selector "${selector}" clicked at ${page.url()}.`;
    });
  }

  private async typeText(args: Record<string, unknown>): Promise<string> {
    const url = this.requireUrl(args, 'type');
    const selector = String(args.selector || '').trim();
    const text = String(args.text || '');
    if (!selector) return 'Error: "selector" is required for type.';
    if (!text) return 'Error: "text" is required for type.';
    const timeout = this.positiveInteger(args.wait_ms, DEFAULT_TIMEOUT_MS);

    return await this.withPage('type', args, async (page) => {
      await this.goto(page, url);
      await page.fill(selector, text, { timeout });
      return `Type complete: filled selector "${selector}" at ${page.url()}.`;
    });
  }

  private async screenshot(args: Record<string, unknown>): Promise<string> {
    const url = this.requireUrl(args, 'screenshot');
    const outputPath = this.resolveWorkspacePath(args.output_path, 'screenshot.png');
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });

    return await this.withPage('screenshot', args, async (page) => {
      await this.goto(page, url);
      await page.screenshot({ path: outputPath, fullPage: true });
      return `Screenshot captured:\nScreenshot saved to: ${outputPath}`;
    });
  }

  private async extract(args: Record<string, unknown>): Promise<string> {
    const url = this.requireUrl(args, 'extract');
    const selector = String(args.selector || '').trim();

    return await this.withPage('extract', args, async (page) => {
      await this.goto(page, url);
      const content = selector
        ? await page.$$eval(selector, (elements: Element[]) =>
          elements.map((element) => (element.textContent || '').trim()),
        ).then((values) => JSON.stringify(values, null, 2))
        : await page.evaluate(() => document.body?.innerText || '');
      return `Extracted content:\n${content.trim().slice(0, 10000)}`;
    });
  }

  private async evaluate(args: Record<string, unknown>): Promise<string> {
    const script = String(args.script || '').trim();
    if (!script) return 'Error: "script" is required for evaluate.';
    const url = String(args.url || '').trim();

    return await this.withPage('evaluate', args, async (page) => {
      if (url) await this.goto(page, url, 'domcontentloaded');
      const result = await page.evaluate(script);
      return `Script output:\n${formatValue(result).slice(0, 10000)}`;
    });
  }

  private async waitFor(args: Record<string, unknown>): Promise<string> {
    const url = this.requireUrl(args, 'wait_for');
    const selector = String(args.selector || '').trim();
    if (!selector) return 'Error: "selector" is required for wait_for.';
    const timeout = this.positiveInteger(args.wait_ms, DEFAULT_TIMEOUT_MS);

    return await this.withPage('wait_for', args, async (page) => {
      await this.goto(page, url);
      await page.waitForSelector(selector, { state: 'visible', timeout });
      return `Wait complete: selector "${selector}" is visible at ${page.url()}.`;
    });
  }

  private async manageCookies(args: Record<string, unknown>): Promise<string> {
    const url = this.requireUrl(args, 'cookies');

    return await this.withPage('cookies', args, async (page, context) => {
      await this.goto(page, url, 'domcontentloaded');
      const cookies = await context.cookies(url);
      return `Cookies for ${url}:\n${JSON.stringify(cookies, null, 2).slice(0, 5000)}`;
    });
  }

  private async getHtml(args: Record<string, unknown>): Promise<string> {
    const url = this.requireUrl(args, 'get_html');

    return await this.withPage('get_html', args, async (page) => {
      await this.goto(page, url);
      const html = await page.content();
      return `HTML from ${url} (first 10000 chars):\n${html.slice(0, 10000)}`;
    });
  }

  private async getText(args: Record<string, unknown>): Promise<string> {
    const url = this.requireUrl(args, 'get_text');

    return await this.withPage('get_text', args, async (page) => {
      await this.goto(page, url);
      const text = await page.evaluate(() => document.body?.innerText || '');
      return `Text from ${url}:\n${text.trim().slice(0, 10000)}`;
    });
  }

  private async generatePdf(args: Record<string, unknown>): Promise<string> {
    const url = this.requireUrl(args, 'pdf');
    const outputPath = this.resolveWorkspacePath(args.output_path, 'page.pdf');
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });

    return await this.withPage('pdf', args, async (page) => {
      await this.goto(page, url, 'networkidle');
      await page.pdf({ path: outputPath, format: 'A4', printBackground: true });
      return `PDF generated:\nPDF saved to: ${outputPath}`;
    });
  }

  /**
   * Download a single file using Node.js http/https (no browser ownership).
   */
  private async downloadFile(args: Record<string, unknown>): Promise<string> {
    const url = this.requireUrl(args, 'download');
    await this.assertAllowedTarget(url);
    const outputPath = this.resolveWorkspacePath(args.output_path, './downloads');
    const minSize = args.min_size ? Number(args.min_size) : 0;
    const maxSize = args.max_size ? Number(args.max_size) : Infinity;
    const onlyTypes = this.parseOnlyTypes(String(args.only_types || ''));
    const mirror = args.mirror === true;

    try {
      const protocol = url.startsWith('https') ? https : http;

      return await new Promise<string>((resolve) => {
        const req = protocol.get(url, { timeout: 30000 }, (res: http.IncomingMessage) => {
          const statusCode = typeof res.statusCode === 'number' ? res.statusCode : 200;

          if (statusCode >= 300 && statusCode < 400 && res.headers.location) {
            const redirectUrl = res.headers.location.startsWith('http')
              ? res.headers.location
              : new URL(res.headers.location, url).href;
            res.destroy();
            return this.downloadFile({ ...args, url: redirectUrl }).then(resolve);
          }

          if (statusCode < 200 || statusCode >= 300) {
            res.destroy();
            resolve(`Download failed: HTTP ${statusCode}`);
            return;
          }

          const contentLength = parseInt(res.headers['content-length'] || '0', 10);
          const contentType = res.headers['content-type'] || '';
          const contentDisposition = res.headers['content-disposition'] || '';

          let fileName = 'download';
          const dispositionMatch = contentDisposition.match(/filename[^;=\n]*=((['"]).*?\2|[^\n]*)/i);
          if (dispositionMatch) {
            fileName = path.basename(dispositionMatch[1].replace(/['"]/g, ''));
          } else {
            const urlObj = new URL(url);
            fileName = path.basename(decodeURIComponent(urlObj.pathname)) || 'download';
          }
          if (!fileName || fileName === '.' || fileName === '..') {
            fileName = 'download';
          }

          if (onlyTypes.length > 0) {
            const ext = path.extname(fileName).toLowerCase().replace('.', '');
            if (!onlyTypes.includes(ext)) { res.destroy(); resolve(`Filtered: ${fileName} (wrong type)`); return; }
          }
          if (maxSize > 0 && contentLength > maxSize) {
            res.destroy(); resolve(`Filtered: ${fileName} (too large)`); return;
          }

          const category = mirror ? 'mirror' : this.getMimeTypeCategory(contentType, fileName);
          const saveDir = mirror
            ? path.join(outputPath, 'mirror', new URL(url).pathname)
            : path.join(outputPath, category);
          if (!fs.existsSync(saveDir)) fs.mkdirSync(saveDir, { recursive: true });

          let savePath = path.join(saveDir, fileName);
          if (fs.existsSync(savePath)) {
            const existingSize = fs.statSync(savePath).size;
            if (contentLength > 0 && existingSize === contentLength) {
              res.destroy();
              resolve(`Skipped: ${fileName} (duplicate, ${existingSize} bytes)`);
              return;
            }
            const ext = path.extname(fileName);
            const base = path.basename(fileName, ext);
            let counter = 1;
            while (fs.existsSync(path.join(saveDir, `${base}_${counter}${ext}`))) counter++;
            savePath = path.join(saveDir, `${base}_${counter}${ext}`);
          }

          const chunks: Buffer[] = [];
          let downloaded = 0;
          let lastProgressPct = 0;

          res.on('data', (chunk: Buffer) => {
            chunks.push(chunk);
            downloaded += chunk.length;
            if (contentLength > 0) {
              const pct = Math.floor((downloaded / contentLength) * 100);
              if (pct >= lastProgressPct + 10 || pct === 100) {
                lastProgressPct = pct;
                logger.debug('[Zavorth Browser Automation] download progress', {
                  progress: `${pct}%`,
                  downloaded,
                  total: contentLength,
                  fileName,
                });
              }
            }
          });

          res.on('end', () => {
            const buffer = Buffer.concat(chunks);
            if (minSize > 0 && buffer.length < minSize) {
              resolve(`Filtered: ${fileName} (too small: ${buffer.length} bytes)`);
              return;
            }
            fs.writeFileSync(savePath, buffer);
            const checksum = crypto.createHash('sha256').update(buffer).digest('hex');
            const verified = contentLength === 0 || buffer.length === contentLength;
            logger.debug('[Zavorth Browser Automation] download completed', {
              path: savePath,
              bytes: buffer.length,
              checksum: `sha256:${checksum}`,
              verified,
              category,
            });
            resolve(`Downloaded: ${fileName} (${buffer.length} bytes) -> ${category}/`);
          });

          res.on('error', (error: Error) => { resolve(`Download failed: ${error.message}`); });
        });
        req.on('error', (error: Error) => { resolve(`Download failed: ${error.message}`); });
        req.on('timeout', () => { req.destroy(); resolve('Download failed: timeout'); });
      });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn('[Zavorth Browser Automation] network request failed', error);
      return serializeToolFailure(
        buildToolExecutionFailure({ error: `Download error: ${err.message}`, operation: 'network request failed' }),
      );
    }
  }

  /**
   * Download all linked files from a page. Link discovery uses the shared
   * browser runtime; downloads themselves use Node.js http/https.
   */
  private async downloadAll(args: Record<string, unknown>): Promise<string> {
    const selector = String(args.selector || 'a[href]').trim();
    const outputDir = this.resolveWorkspacePath(args.output_path, './downloads');
    const url = String(args.url || '').trim();
    const concurrent = Math.min(this.positiveInteger(args.concurrent, 3), 5);
    const minSize = args.min_size ? Number(args.min_size) : 0;
    const maxSize = args.max_size ? Number(args.max_size) : Infinity;
    const onlyTypes = this.parseOnlyTypes(String(args.only_types || ''));

    const links = await this.withPage('download_all', args, async (page) => {
      if (url) await this.goto(page, url);
      return await page.$$eval(selector, (elements: Element[]) =>
        elements.map((element) => ({
          href: (element as HTMLAnchorElement).href || element.getAttribute('href') || '',
          text: (element.textContent || '').trim(),
        })),
      );
    });

    const seen = new Map<string, boolean>();
    const downloadQueue: Array<{ url: string; fileName: string }> = [];

    for (const link of links) {
      try {
        const fullUrl = link.href.startsWith('/') && url
          ? new URL(link.href, url).href
          : link.href;
        const urlObj = new URL(fullUrl);
        if (urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:') continue;
        const fileName = decodeURIComponent(urlObj.pathname.split('/').pop() || 'download');

        if (onlyTypes.length > 0) {
          const ext = fileName.split('.').pop()?.toLowerCase() || '';
          if (!onlyTypes.includes(ext)) continue;
        }

        const dedupeKey = `${fileName}-${fullUrl}`;
        if (seen.has(dedupeKey)) continue;
        seen.set(dedupeKey, true);

        downloadQueue.push({ url: fullUrl, fileName });
      } catch (error) { logger.debug('Skip invalid URLs.', error); }
    }

    const results: string[] = [];
    let index = 0;
    const worker = async (): Promise<void> => {
      while (index < downloadQueue.length) {
        const item = downloadQueue[index++];
        try {
          results.push(await this.downloadFile({
            url: item.url,
            output_path: outputDir,
            min_size: minSize,
            max_size: maxSize,
            only_types: onlyTypes.join(','),
          }));
        } catch (error: unknown) {
          const err = asErrorLike(error);
          results.push(`Download failed for ${item.url}: ${err.message}`);
        }
      }
    }

    const workers: Array<Promise<void>> = [];
    for (let i = 0; i < Math.min(concurrent, downloadQueue.length); i++) {
      workers.push(worker());
    }
    await Promise.all(workers);

    return `Processed ${results.length} downloads:\n${results.map((result) => `- ${result}`).join('\n')}`;
  }

  /**
   * Extract links from a page using the shared browser runtime.
   */
  private async extractLinks(args: Record<string, unknown>): Promise<string> {
    const url = this.requireUrl(args, 'links');
    const onlyTypes = this.parseOnlyTypes(String(args.only_types || ''));

    return await this.withPage('links', args, async (page) => {
      await this.goto(page, url);
      const links = await page.$$eval('a[href]', (elements: Element[]) =>
        elements.map((element) => ({
          href: (element as HTMLAnchorElement).href || element.getAttribute('href') || '',
          text: (element.textContent || '').trim().slice(0, 80),
        })),
      );

      const filtered = links.filter((link) => {
        if (!link.href) return false;
        if (onlyTypes.length > 0) {
          const ext = link.href.split('.').pop()?.toLowerCase() || '';
          if (!onlyTypes.includes(ext)) return false;
        }
        return true;
      });

      const result = filtered.map((link) => ({
        href: link.href,
        text: link.text,
        type: link.href.split('.').pop() || 'unknown',
      }));

      return JSON.stringify(result, null, 2);
    });
  }
}

function formatValue(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}
