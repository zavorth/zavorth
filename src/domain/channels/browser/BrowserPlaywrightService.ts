import fs from 'fs';
import path from 'path';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import { withSharedBrowserPage } from '../../browser/SharedBrowserPage.js';

export interface BrowserPage {
  url: string;
  title: string;
  content: string;
  screenshot_path: string | null;
  status: number;
  load_time_ms: number;
}

export interface BrowserAction {
  type: 'click' | 'type' | 'scroll' | 'wait' | 'screenshot' | 'navigate' | 'evaluate' | 'fill_form' | 'select' | 'hover' | 'press_key';
  selector?: string;
  value?: string;
  url?: string;
  key?: string;
  x?: number;
  y?: number;
}

const SHARED_SESSION_ID = 'browser-playwright';
const SHARED_PROFILE_KEY = 'browser-playwright';

/**
 * Browser extraction service backed by the shared browser runtime. Sessions,
 * profiles, capacity, and eviction belong to the runtime; this service only
 * performs one page operation at a time.
 */
export class BrowserPlaywrightService {
  private readonly storageDir: string;
  private readonly defaultTimeout = 30000;

  constructor(options?: { storageDir?: string }) {
    this.storageDir = options?.storageDir || path.join(process.cwd(), 'data', 'runtime', 'playwright');
    this.ensureStorageDir();
  }

  private ensureStorageDir(): void {
    if (!fs.existsSync(this.storageDir)) {
      fs.mkdirSync(this.storageDir, { recursive: true });
    }
  }

  private assertHttpUrl(url: string): string | null {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return `Error: unsupported URL protocol "${parsed.protocol}".`;
      }
      return null;
    } catch {
      return 'Error: invalid URL.';
    }
  }

  public async navigate(
    url: string,
    options?: { wait_until?: 'load' | 'domcontentloaded' | 'networkidle'; timeout?: number },
  ): Promise<string> {
    if (!url) return 'Error: URL is required.';
    const urlError = this.assertHttpUrl(url);
    if (urlError) return urlError;

    const waitUntil = options?.wait_until || 'load';
    const timeout = options?.timeout || this.defaultTimeout;
    const screenshotPath = path.join(this.storageDir, `screenshot_${Date.now()}.png`);

    try {
      return await withSharedBrowserPage(
        {
          sessionId: SHARED_SESSION_ID,
          profileKey: SHARED_PROFILE_KEY,
          purpose: 'browser-playwright:navigate',
          launchMode: 'headless',
        },
        async (page) => {
          const start = Date.now();
          await page.goto(url, { waitUntil, timeout });
          const title = await page.title();
          const content = (await page.content()).slice(0, 5000);
          await page.screenshot({ path: screenshotPath, fullPage: false });
          return `Pagina loaded: "${title}" (${Date.now() - start}ms)\nURL: ${url}\nScreenshot: ${screenshotPath}\nConteudo: ${content.length} characters`;
        },
      );
    } catch (error: unknown) {
      logger.warn('[Browser Playwright] navigation failed', error);
      return `Playwright error: ${errorMessage(error)}`;
    }
  }

  public async screenshot(
    url: string,
    options?: { full_page?: boolean; selector?: string },
  ): Promise<string> {
    if (!url) return 'Error: URL is required.';
    const urlError = this.assertHttpUrl(url);
    if (urlError) return urlError;
    const fullPage = options?.full_page || false;
    const selector = options?.selector;
    const screenshotPath = path.join(this.storageDir, `screenshot_${Date.now()}.png`);

    try {
      await withSharedBrowserPage(
        {
          sessionId: SHARED_SESSION_ID,
          profileKey: SHARED_PROFILE_KEY,
          purpose: 'browser-playwright:screenshot',
          launchMode: 'headless',
        },
        async (page) => {
          await page.goto(url, { waitUntil: 'load', timeout: this.defaultTimeout });
          if (selector) {
            await page.locator(selector).screenshot({ path: screenshotPath });
          } else {
            await page.screenshot({ path: screenshotPath, fullPage });
          }
        },
      );
      return `Screenshot salvo: ${screenshotPath}`;
    } catch (error: unknown) {
      logger.warn('[Browser Playwright] screenshot failed', error);
      return `Error: ${errorMessage(error)}`;
    }
  }

  public async extract(url: string, selectors: Record<string, string>): Promise<string> {
    if (!url) return 'Error: URL is required.';
    const urlError = this.assertHttpUrl(url);
    if (urlError) return urlError;

    try {
      const extracted = await withSharedBrowserPage(
        {
          sessionId: SHARED_SESSION_ID,
          profileKey: SHARED_PROFILE_KEY,
          purpose: 'browser-playwright:extract',
          launchMode: 'headless',
        },
        async (page) => {
          await page.goto(url, { waitUntil: 'load', timeout: this.defaultTimeout });
          const result: Record<string, string[]> = {};
          for (const [key, selector] of Object.entries(selectors)) {
            try {
              const elements = await page.locator(selector).all();
              result[key] = await Promise.all(
                elements.map((element) => element.textContent().then((value) => value ?? '')),
              );
            } catch {
              result[key] = [];
            }
          }
          return result;
        },
      );

      const lines: string[] = [`Extraido de ${url}:`];
      for (const [key, values] of Object.entries(extracted)) {
        const items = values.map((value) => value || '');
        lines.push(`  ${key}: ${items.length} elementos`);
        for (const value of items.slice(0, 5)) {
          lines.push(`    - ${value.slice(0, 100)}`);
        }
      }
      return lines.join('\n');
    } catch (error: unknown) {
      logger.warn('[Browser Playwright] extraction failed', error);
      return `Error: ${errorMessage(error)}`;
    }
  }

  public async pdf(url: string, outputPath?: string): Promise<string> {
    if (!url) return 'Error: URL is required.';
    const urlError = this.assertHttpUrl(url);
    if (urlError) return urlError;
    const pdfPath = outputPath || path.join(this.storageDir, `page_${Date.now()}.pdf`);

    try {
      await withSharedBrowserPage(
        {
          sessionId: SHARED_SESSION_ID,
          profileKey: SHARED_PROFILE_KEY,
          purpose: 'browser-playwright:pdf',
          launchMode: 'headless',
        },
        async (page) => {
          await page.goto(url, { waitUntil: 'load', timeout: this.defaultTimeout });
          await page.pdf({ path: pdfPath, format: 'A4' });
        },
      );
      return `Generated PDF: ${pdfPath}`;
    } catch (error: unknown) {
      logger.warn('[Browser Playwright] PDF generation failed', error);
      return `Error: ${errorMessage(error)}`;
    }
  }

  public getStats(): string {
    const screenshots = fs.readdirSync(this.storageDir).filter((file) => file.startsWith('screenshot_')).length;
    return [
      'Playwright Stats:',
      `  Screenshots salvos: ${screenshots}`,
      `  Storage: ${this.storageDir}`,
    ].join('\n');
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
