import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import type { BrowserContext, Page } from 'playwright';
import type {
  MeetingBrowserContext,
  MeetingBrowserDriver,
  MeetingBrowserPage,
  MeetingBrowserProbe,
} from '../meeting/MeetingBrowserDriver.js';
import type { BrowserRuntimeService, BrowserSessionLease } from './BrowserRuntimeService.js';
import type { PlaywrightBrowserSession } from './PlaywrightBrowserAdapters.js';
import { getSharedBrowserRuntime } from './SharedBrowserRuntime.js';

export interface SharedRuntimeMeetingBrowserDriverOptions {
  readonly runtime?: Pick<
    BrowserRuntimeService<PlaywrightBrowserSession>,
    'ensure' | 'release' | 'status' | 'pin' | 'unpin'
  >;
  /** Locale pinned for Meeting provider detection; defaults to en. */
  readonly locale?: string;
}

/**
 * Meeting browser driver backed by the process-wide shared browser runtime.
 * The Meeting profile directory remains the governed Meeting location, while
 * launch, capacity, eviction, and shutdown are owned by the shared runtime.
 * Active meeting sessions are pinned so memory pressure cannot close them.
 */
export class SharedRuntimeMeetingBrowserDriver implements MeetingBrowserDriver {
  private readonly runtime: NonNullable<SharedRuntimeMeetingBrowserDriverOptions['runtime']>;
  private readonly locale: string;

  constructor(options?: SharedRuntimeMeetingBrowserDriverOptions) {
    this.runtime = options?.runtime || getSharedBrowserRuntime();
    this.locale = options?.locale || 'en';
  }

  public async probe(options: { readonly executablePath?: string } = {}): Promise<MeetingBrowserProbe> {
    try {
      const status = await this.runtime.status();
      if (options.executablePath) {
        const matches = Boolean(status.executablePath && samePath(status.executablePath, options.executablePath));
        if (!status.available || !matches) {
          return {
            available: false,
            engine: 'playwright-chromium',
            executablePath: options.executablePath,
            message: status.available
              ? `The shared browser runtime owns browser executable selection. Configure the "browser" subsystem instead of a provider executablePath ("${options.executablePath}").`
              : status.hint || 'The shared browser runtime is unavailable.',
          };
        }
      }
      return {
        available: status.available,
        engine: 'playwright-chromium',
        ...(status.executablePath ? { executablePath: status.executablePath } : {}),
        message: status.available
          ? `The shared browser runtime is ready via ${status.backend || 'the configured backend'}.`
          : status.hint || 'The shared browser runtime is unavailable.',
      };
    } catch (error: unknown) {
      return {
        available: false,
        engine: 'playwright-chromium',
        ...(options.executablePath ? { executablePath: options.executablePath } : {}),
        message: `The shared browser runtime could not be inspected: ${errorMessage(error)}`,
      };
    }
  }

  public async openPersistentContext(options: {
    readonly profileDirectory: string;
    readonly executablePath?: string;
    readonly headless: boolean;
  }): Promise<MeetingBrowserContext> {
    const profileDirectory = path.resolve(options.profileDirectory);
    if (options.executablePath) {
      // The shared runtime owns executable selection. A provider-specific path
      // is only valid when it matches the runtime executable; otherwise fail
      // closed instead of silently launching a different browser.
      const status = await this.runtime.status();
      if (!status.executablePath || !samePath(status.executablePath, options.executablePath)) {
        throw new Error(
          `The shared browser runtime owns browser executable selection. Configure the "browser" subsystem instead of a provider executablePath ("${options.executablePath}").`,
        );
      }
    }
    const profileKey = meetingProfileKey(profileDirectory);
    const sessionId = `meeting:${profileKey}`;
    const lease = await this.runtime.ensure({
      sessionId,
      profileKey,
      purpose: `meeting:${profileKey}`,
      launchMode: options.headless ? 'headless' : 'headed',
      profileDirectory,
      locale: this.locale,
    });
    this.runtime.pin(sessionId);
    return new SharedMeetingBrowserContext(lease, this.runtime, sessionId);
  }
}

class SharedMeetingBrowserContext implements MeetingBrowserContext {
  constructor(
    private readonly lease: BrowserSessionLease<PlaywrightBrowserSession>,
    private readonly runtime: Pick<BrowserRuntimeService<PlaywrightBrowserSession>, 'release' | 'unpin'>,
    private readonly sessionId: string,
  ) {}

  async newPage(): Promise<MeetingBrowserPage> {
    return new SharedMeetingBrowserPage(
      this.lease.browser.context,
      await this.lease.browser.context.newPage(),
      () => this.releasePinIfIdle(),
    );
  }

  async close(): Promise<void> {
    this.runtime.unpin(this.sessionId);
    await this.runtime.release(this.sessionId);
  }

  private releasePinIfIdle(): void {
    const openPages = this.lease.browser.context.pages().filter((page) => !page.isClosed());
    if (openPages.length === 0) this.runtime.unpin(this.sessionId);
  }
}

class SharedMeetingBrowserPage implements MeetingBrowserPage {
  readonly targetId = `playwright-${randomUUID()}`;

  constructor(
    private readonly context: BrowserContext,
    private readonly page: Page,
    private readonly onClosed?: () => void,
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
    try {
      if (!this.page.isClosed()) await this.page.close({ runBeforeUnload: false });
    } finally {
      this.onClosed?.();
    }
  }
}

function meetingProfileKey(profileDirectory: string): string {
  const basename = path.basename(profileDirectory)
    .replace(/[^a-zA-Z0-9._-]+/gu, '_')
    .replace(/^_+|_+$/gu, '');
  const safe = (basename || 'default').slice(0, 80);
  // Two workspaces can share a profile basename (for example
  // `profiles/google-meet`). Hashing the absolute directory keeps session and
  // profile keys stable per directory without cross-workspace collisions.
  const digest = createHash('sha256').update(profileDirectory).digest('hex').slice(0, 12);
  return `meeting-${safe}-${digest}`.slice(0, 128);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function samePath(left: string, right: string): boolean {
  const normalize = (value: string): string => {
    const resolved = path.resolve(value);
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  };
  return normalize(left) === normalize(right);
}
