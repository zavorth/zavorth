import type { BrowserContext, Page } from 'playwright';
import type { BrowserRuntimeService } from './BrowserRuntimeService.js';
import type { PlaywrightBrowserSession } from './PlaywrightBrowserAdapters.js';
import { getSharedBrowserRuntime } from './SharedBrowserRuntime.js';

export interface SharedBrowserPageRequest {
  readonly sessionId: string;
  readonly profileKey: string;
  readonly purpose: string;
  readonly launchMode?: 'headless' | 'headed';
  readonly profileDirectory?: string;
  readonly locale?: string;
  /** Close the whole browser session after the operation; defaults to false. */
  readonly releaseOnFinish?: boolean;
}

export interface SharedBrowserPageOptions {
  readonly runtime?: Pick<BrowserRuntimeService<PlaywrightBrowserSession>, 'ensure' | 'release'>;
}

/**
 * Runs one operation on a page owned by the shared browser runtime. The page
 * is always closed; the browser session remains reusable and evictable unless
 * `releaseOnFinish` is requested.
 */
export async function withSharedBrowserPage<T>(
  request: SharedBrowserPageRequest,
  operation: (page: Page, context: BrowserContext) => Promise<T>,
  options?: SharedBrowserPageOptions,
): Promise<T> {
  const runtime = options?.runtime || getSharedBrowserRuntime();
  const lease = await runtime.ensure({
    sessionId: request.sessionId,
    profileKey: request.profileKey,
    purpose: request.purpose,
    ...(request.launchMode ? { launchMode: request.launchMode } : {}),
    ...(request.profileDirectory ? { profileDirectory: request.profileDirectory } : {}),
    ...(request.locale ? { locale: request.locale } : {}),
  });

  const page = await lease.browser.context.newPage();
  try {
    return await operation(page, lease.browser.context);
  } finally {
    try {
      if (!page.isClosed()) await page.close({ runBeforeUnload: false });
    } catch {
      /* page cleanup must not hide the operation result */
    }
    if (request.releaseOnFinish) {
      try {
        await runtime.release(lease.handle.sessionId);
      } catch {
        /* release is best-effort; idle eviction remains the fallback */
      }
    }
  }
}
