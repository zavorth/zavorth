import os from 'node:os';
import path from 'node:path';

import {
  type BrowserRuntimeStatus,
  type BrowserSessionHandle,
  type BrowserSessionRequest,
} from '../../../src/domain/browser/BrowserRuntimeContract.js';
import type { PlaywrightBrowserSession } from '../../../src/domain/browser/PlaywrightBrowserAdapters.js';
import { SharedRuntimeMeetingBrowserDriver } from '../../../src/domain/browser/SharedRuntimeMeetingBrowserDriver.js';

type DriverOptions = NonNullable<ConstructorParameters<typeof SharedRuntimeMeetingBrowserDriver>[0]>;
type RuntimePort = NonNullable<DriverOptions['runtime']>;

class FakePage {
  private closed = false;

  public async close(): Promise<void> {
    this.closed = true;
  }

  public isClosed(): boolean {
    return this.closed;
  }

  public url(): string {
    return 'https://meet.example/room';
  }
}

class FakeContext {
  private readonly openPages: FakePage[] = [];

  public async newPage(): Promise<FakePage> {
    const page = new FakePage();
    this.openPages.push(page);
    return page;
  }

  public pages(): FakePage[] {
    return [...this.openPages];
  }

  public async grantPermissions(): Promise<void> {
    /* not exercised by these tests */
  }
}

function createFakeRuntime() {
  const ensureCalls: BrowserSessionRequest[] = [];
  const released: string[] = [];
  const pinned = new Set<string>();
  const context = new FakeContext();
  let status: BrowserRuntimeStatus = {
    backend: 'managed',
    source: 'managed',
    available: true,
    executablePath: path.join(os.tmpdir(), 'chromium.exe'),
    version: 'Chromium 140',
    liveSessions: 0,
    maxLiveBrowsers: 3,
  };

  const runtime = {
    async status(): Promise<BrowserRuntimeStatus> {
      return status;
    },
    async ensure(request: BrowserSessionRequest): Promise<{
      handle: BrowserSessionHandle;
      browser: PlaywrightBrowserSession;
    }> {
      ensureCalls.push(request);
      const profileDirectory = path.resolve(request.profileDirectory || os.tmpdir());
      const handle: BrowserSessionHandle = {
        sessionId: request.sessionId,
        profileKey: request.profileKey,
        purpose: request.purpose,
        backend: 'managed',
        profileDirectory,
        owned: true,
        launchedAt: 1,
        lastUsedAt: 1,
        launchMode: request.launchMode || 'headless',
      };
      return {
        handle,
        browser: { context: context as unknown as PlaywrightBrowserSession['context'], browser: null },
      };
    },
    async release(sessionId: string): Promise<boolean> {
      released.push(sessionId);
      return true;
    },
    pin(sessionId: string): boolean {
      pinned.add(sessionId);
      return true;
    },
    unpin(sessionId: string): void {
      pinned.delete(sessionId);
    },
  };

  return {
    runtime: runtime as unknown as RuntimePort,
    ensureCalls,
    released,
    pinned,
    context,
    setStatus(next: BrowserRuntimeStatus): void {
      status = next;
    },
  };
}

describe('SharedRuntimeMeetingBrowserDriver', () => {
  it('opens the governed profile through the shared runtime and pins the session', async () => {
    const fake = createFakeRuntime();
    const driver = new SharedRuntimeMeetingBrowserDriver({ runtime: fake.runtime, locale: 'pt-BR' });
    const profileDirectory = path.join(os.tmpdir(), 'zavorth-profiles', 'google-meet');

    await driver.openPersistentContext({ profileDirectory, headless: false });

    expect(fake.ensureCalls).toHaveLength(1);
    expect(fake.ensureCalls[0]).toMatchObject({
      profileDirectory: path.resolve(profileDirectory),
      launchMode: 'headed',
      locale: 'pt-BR',
    });
    expect(fake.ensureCalls[0]?.profileKey).toMatch(/^meeting-google-meet-[a-f0-9]{12}$/);
    expect(fake.pinned.size).toBe(1);
  });

  it('uses distinct session keys for equal profile basenames in different directories', async () => {
    const fake = createFakeRuntime();
    const driver = new SharedRuntimeMeetingBrowserDriver({ runtime: fake.runtime });
    const first = path.join(os.tmpdir(), 'workspace-a', 'profiles', 'google-meet');
    const second = path.join(os.tmpdir(), 'workspace-b', 'profiles', 'google-meet');

    await driver.openPersistentContext({ profileDirectory: first, headless: true });
    await driver.openPersistentContext({ profileDirectory: second, headless: true });

    expect(fake.ensureCalls[0]?.profileKey).not.toBe(fake.ensureCalls[1]?.profileKey);
    expect(fake.ensureCalls[0]?.sessionId).not.toBe(fake.ensureCalls[1]?.sessionId);
    expect(fake.ensureCalls[0]).toMatchObject({ launchMode: 'headless', locale: 'en' });
  });

  it('releases the pin when the last page closes and releases the session with the context', async () => {
    const fake = createFakeRuntime();
    const driver = new SharedRuntimeMeetingBrowserDriver({ runtime: fake.runtime });
    const context = await driver.openPersistentContext({
      profileDirectory: path.join(os.tmpdir(), 'zavorth-profiles', 'teams-meetings'),
      headless: true,
    });
    const sessionId = fake.ensureCalls[0]?.sessionId || '';
    expect(fake.pinned.has(sessionId)).toBe(true);

    const page = await context.newPage();
    await page.close();
    expect(fake.pinned.has(sessionId)).toBe(false);
    expect(fake.released).toEqual([]);

    await context.newPage();
    expect(fake.pinned.has(sessionId)).toBe(false);
    await context.close();
    expect(fake.released).toEqual([sessionId]);
    expect(fake.pinned.has(sessionId)).toBe(false);
  });

  it('accepts a provider executablePath only when it matches the shared runtime', async () => {
    const fake = createFakeRuntime();
    const driver = new SharedRuntimeMeetingBrowserDriver({ runtime: fake.runtime });
    const profileDirectory = path.join(os.tmpdir(), 'zavorth-profiles', 'google-meet');
    const executablePath = path.join(os.tmpdir(), 'chromium.exe');

    await driver.openPersistentContext({ profileDirectory, executablePath, headless: true });
    expect(fake.ensureCalls).toHaveLength(1);

    await expect(driver.openPersistentContext({
      profileDirectory: path.join(os.tmpdir(), 'zavorth-profiles', 'zoom-meetings'),
      executablePath: path.join(os.tmpdir(), 'another-browser.exe'),
      headless: true,
    })).rejects.toThrow('The shared browser runtime owns browser executable selection.');

    const probe = await driver.probe({
      executablePath: path.join(os.tmpdir(), 'another-browser.exe'),
    });
    expect(probe.available).toBe(false);
    expect(probe.message).toContain('owns browser executable selection');

    fake.setStatus({
      backend: null,
      source: null,
      available: false,
      hint: 'Install Playwright Chromium.',
      liveSessions: 0,
      maxLiveBrowsers: 3,
    });
    await expect(driver.openPersistentContext({
      profileDirectory: path.join(os.tmpdir(), 'zavorth-profiles', 'teams-meetings'),
      executablePath,
      headless: true,
    })).rejects.toThrow('The shared browser runtime owns browser executable selection.');

    const unavailableProbe = await driver.probe({ executablePath });
    expect(unavailableProbe).toMatchObject({
      available: false,
      message: 'Install Playwright Chromium.',
    });
  });

  it('maps shared runtime readiness into the Meeting probe', async () => {
    const fake = createFakeRuntime();
    const driver = new SharedRuntimeMeetingBrowserDriver({ runtime: fake.runtime });

    const available = await driver.probe();
    expect(available).toMatchObject({
      available: true,
      engine: 'playwright-chromium',
      executablePath: path.join(os.tmpdir(), 'chromium.exe'),
    });

    fake.setStatus({
      backend: null,
      source: null,
      available: false,
      hint: 'Install Playwright Chromium.',
      liveSessions: 0,
      maxLiveBrowsers: 3,
    });
    const unavailable = await driver.probe();
    expect(unavailable).toMatchObject({
      available: false,
      message: 'Install Playwright Chromium.',
    });
  });
});
