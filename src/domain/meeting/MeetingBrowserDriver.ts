import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import type { BrowserContext, Page } from 'playwright';

export interface MeetingBrowserPage {
  readonly targetId: string;
  addInitScript(source: string): Promise<void>;
  exposeFunction(name: string, callback: (payload: unknown) => void): Promise<void>;
  goto(url: string, timeoutMs: number): Promise<void>;
  evaluate<T>(source: string): Promise<T>;
  grantMicrophone(origin: string): Promise<void>;
  url(): string;
  isClosed(): boolean;
  close(): Promise<void>;
}

export interface MeetingBrowserContext {
  newPage(): Promise<MeetingBrowserPage>;
  close(): Promise<void>;
}

export interface MeetingBrowserProbe {
  readonly available: boolean;
  readonly engine: 'playwright-chromium';
  readonly executablePath?: string;
  readonly message: string;
}

export interface MeetingBrowserDriver {
  probe(options?: { readonly executablePath?: string }): Promise<MeetingBrowserProbe>;
  openPersistentContext(options: {
    readonly profileDirectory: string;
    readonly executablePath?: string;
    readonly headless: boolean;
  }): Promise<MeetingBrowserContext>;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class PlaywrightMeetingBrowserDriver implements MeetingBrowserDriver {
  async probe(options: { readonly executablePath?: string } = {}): Promise<MeetingBrowserProbe> {
    try {
      const { chromium } = await import('playwright');
      const executablePath = options.executablePath || chromium.executablePath();
      const available = fs.existsSync(executablePath);
      return {
        available,
        engine: 'playwright-chromium',
        executablePath,
        message: available
          ? 'The Playwright Chromium executable is installed.'
          : 'Playwright Chromium is not installed. Run "npx playwright install chromium" or configure an existing Chromium executable.',
      };
    } catch (error) {
      return {
        available: false,
        engine: 'playwright-chromium',
        ...(options.executablePath ? { executablePath: options.executablePath } : {}),
        message: `Playwright could not be loaded: ${errorMessage(error)}`,
      };
    }
  }

  async openPersistentContext(options: {
    readonly profileDirectory: string;
    readonly executablePath?: string;
    readonly headless: boolean;
  }): Promise<MeetingBrowserContext> {
    const probe = await this.probe({ executablePath: options.executablePath });
    if (!probe.available) throw new Error(probe.message);
    const { chromium } = await import('playwright');
    let context: BrowserContext;
    try {
      context = await chromium.launchPersistentContext(options.profileDirectory, {
        headless: options.headless,
        ...(options.executablePath ? { executablePath: options.executablePath } : {}),
        locale: 'en-US',
        acceptDownloads: false,
        viewport: null,
        args: ['--autoplay-policy=no-user-gesture-required'],
      });
    } catch (error) {
      throw new Error(`The persistent meeting browser could not start: ${errorMessage(error)}`, {
        cause: error,
      });
    }
    return new PlaywrightMeetingBrowserContext(context);
  }
}

class PlaywrightMeetingBrowserContext implements MeetingBrowserContext {
  constructor(private readonly context: BrowserContext) {}

  async newPage(): Promise<MeetingBrowserPage> {
    return new PlaywrightMeetingBrowserPage(this.context, await this.context.newPage());
  }

  async close(): Promise<void> {
    await this.context.close();
  }
}

class PlaywrightMeetingBrowserPage implements MeetingBrowserPage {
  readonly targetId = `playwright-${randomUUID()}`;

  constructor(
    private readonly context: BrowserContext,
    private readonly page: Page,
  ) {}

  async addInitScript(source: string): Promise<void> {
    await this.page.addInitScript({ content: `(${source})();` });
  }

  async exposeFunction(name: string, callback: (payload: unknown) => void): Promise<void> {
    await this.page.exposeFunction(name, callback);
  }

  async goto(url: string, timeoutMs: number): Promise<void> {
    await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
  }

  async evaluate<T>(source: string): Promise<T> {
    return await this.page.evaluate(`(${source})()`) as T;
  }

  async grantMicrophone(origin: string): Promise<void> {
    await this.context.grantPermissions(['microphone'], { origin });
  }

  url(): string {
    return this.page.url();
  }

  isClosed(): boolean {
    return this.page.isClosed();
  }

  async close(): Promise<void> {
    if (!this.page.isClosed()) await this.page.close({ runBeforeUnload: false });
  }
}
