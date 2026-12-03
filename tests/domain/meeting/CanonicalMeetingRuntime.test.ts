import path from 'node:path';
import { describe, expect, it } from '@jest/globals';
import {
  CanonicalMeetingBrowserRuntime,
  MeetingRuntimeError,
} from '../../../src/domain/meeting/CanonicalMeetingRuntime.js';
import type {
  MeetingBrowserContext,
  MeetingBrowserDriver,
  MeetingBrowserPage,
  MeetingBrowserProbe,
} from '../../../src/domain/meeting/MeetingBrowserDriver.js';
import type { MeetingPageHealth } from '../../../src/domain/meeting/MeetingPageLifecycle.js';
import type {
  MeetingParticipation,
  MeetingParticipationFactory,
} from '../../../src/domain/meeting/MeetingParticipationContract.js';

function health(overrides: Partial<MeetingPageHealth> = {}): MeetingPageHealth {
  return {
    url: 'https://meet.google.com/abc-defg-hij',
    title: 'Google Meet',
    inCall: true,
    meetingEnded: false,
    loginRequired: false,
    lobbyWaiting: false,
    captioning: true,
    joinRequested: true,
    microphonePermission: 'granted',
    notes: [],
    ...overrides,
  };
}

class FakeMeetingBrowserPage implements MeetingBrowserPage {
  readonly targetId: string;
  readonly grantedOrigins: string[] = [];
  readonly initScripts: string[] = [];
  readonly healthResults: MeetingPageHealth[] = [];
  closeCalls = 0;
  closeError?: Error;
  flushError?: Error;
  onLeave?: () => void;
  private currentUrl = 'about:blank';
  private closed = false;
  private captionSink?: (payload: unknown) => void;

  constructor(targetId: string, initialHealth: MeetingPageHealth) {
    this.targetId = targetId;
    this.healthResults.push(initialHealth);
  }

  async addInitScript(source: string): Promise<void> {
    this.initScripts.push(source);
  }

  async exposeFunction(_name: string, callback: (payload: unknown) => void): Promise<void> {
    this.captionSink = callback;
  }

  async goto(url: string, _timeoutMs: number): Promise<void> {
    this.currentUrl = url;
  }

  async evaluate<T>(source: string): Promise<T> {
    if (source.includes('leaveRequested')) {
      this.onLeave?.();
      return { leaveRequested: true } as T;
    }
    if (source.includes('__zavorthMeetingLifecycle')) {
      const result = this.healthResults.length > 1
        ? this.healthResults.shift()
        : this.healthResults[0];
      return (result || health()) as T;
    }
    if (source.includes('__zavorthMeetingCaptions')) {
      if (this.flushError) throw this.flushError;
      return { recent: [], errors: [] } as T;
    }
    throw new Error('Unexpected browser evaluation in the Meeting runtime test.');
  }

  async grantMicrophone(origin: string): Promise<void> {
    this.grantedOrigins.push(origin);
  }

  emitCaption(payload: unknown): void {
    if (!this.captionSink) throw new Error('Caption sink was not registered.');
    this.captionSink(payload);
  }

  url(): string {
    return this.currentUrl;
  }

  isClosed(): boolean {
    return this.closed;
  }

  closeExternally(): void {
    this.closed = true;
  }

  async close(): Promise<void> {
    this.closeCalls += 1;
    if (this.closeError) throw this.closeError;
    this.closed = true;
  }
}

class FakeMeetingBrowserContext implements MeetingBrowserContext {
  readonly pages: FakeMeetingBrowserPage[] = [];
  closeCalls = 0;

  constructor(private readonly driver: FakeMeetingBrowserDriver) {}

  async newPage(): Promise<MeetingBrowserPage> {
    const page = new FakeMeetingBrowserPage(
      `target-${this.driver.pages.length + 1}`,
      this.driver.nextHealth,
    );
    this.driver.nextHealth = health();
    this.pages.push(page);
    this.driver.pages.push(page);
    return page;
  }

  async close(): Promise<void> {
    this.closeCalls += 1;
  }
}

class FakeMeetingBrowserDriver implements MeetingBrowserDriver {
  readonly contexts: FakeMeetingBrowserContext[] = [];
  readonly pages: FakeMeetingBrowserPage[] = [];
  readonly contextOptions: Array<{
    readonly profileDirectory: string;
    readonly executablePath?: string;
    readonly headless: boolean;
  }> = [];
  nextHealth = health();
  browserAvailable = true;

  async probe(): Promise<MeetingBrowserProbe> {
    return {
      available: this.browserAvailable,
      engine: 'playwright-chromium',
      executablePath: 'C:\\fake\\chromium.exe',
      message: this.browserAvailable ? 'Chromium is ready.' : 'Chromium is missing.',
    };
  }

  async openPersistentContext(options: {
    readonly profileDirectory: string;
    readonly executablePath?: string;
    readonly headless: boolean;
  }): Promise<MeetingBrowserContext> {
    this.contextOptions.push(options);
    const context = new FakeMeetingBrowserContext(this);
    this.contexts.push(context);
    return context;
  }
}

function runtimeFor(
  driver: FakeMeetingBrowserDriver,
  participationFactory?: MeetingParticipationFactory,
): CanonicalMeetingBrowserRuntime {
  let sequence = 0;
  return new CanonicalMeetingBrowserRuntime({
    workspacePath: path.join(process.cwd(), 'meeting-runtime-test-workspace'),
    browserDriver: driver,
    ...(participationFactory ? { participationFactory } : {}),
    createId: () => `id-${++sequence}`,
    now: () => new Date('2026-11-28T12:00:00.000Z'),
    sleep: async () => {},
  });
}

class FakeParticipationFactory implements MeetingParticipationFactory {
  startCalls = 0;
  stopCalls = 0;
  readonly readinessModes: Array<'agent' | 'bidi' | undefined> = [];

  readiness(config: Readonly<Record<string, unknown>>, mode?: 'agent' | 'bidi') {
    this.readinessModes.push(mode);
    return config.ready === true
      ? { ready: true, message: 'Realtime test boundary is configured.' }
      : {
          ready: false as const,
          code: 'realtime_credentials_required' as const,
          message: 'Realtime credentials are required.',
        };
  }

  async start(): Promise<MeetingParticipation> {
    this.startCalls += 1;
    return {
      health: () => ({
        providerConnected: true,
        realtimeReady: true,
        audioInputActive: true,
        audioOutputActive: true,
      }),
      stop: async () => {
        this.stopCalls += 1;
      },
    };
  }
}

describe('CanonicalMeetingBrowserRuntime', () => {
  it('owns a persistent transcribe session and captures deduplicated final captions', async () => {
    const driver = new FakeMeetingBrowserDriver();
    const runtime = runtimeFor(driver);
    runtime.configureProvider('google-meet', {
      profileDirectory: 'C:\\meeting-profile',
      headless: true,
    });

    const joined = await runtime.join({
      url: 'https://meet.google.com/abc-defg-hij#ignored',
      transport: 'chrome',
      mode: 'transcribe',
      agentId: 'main',
    });
    expect(joined.session.id).toBe('google-meet:id-1');
    expect(joined.session.chrome?.health?.inCall).toBe(true);
    expect(driver.contextOptions).toEqual([{
      profileDirectory: 'C:\\meeting-profile',
      executablePath: undefined,
      headless: true,
    }]);
    const page = driver.pages[0]!;
    expect(page.initScripts).toHaveLength(1);
    expect(page.grantedOrigins).toEqual([]);

    page.emitCaption({
      sessionId: joined.session.id,
      epoch: 'epoch',
      lineId: 'line-1',
      at: '2026-11-28T12:00:01.000Z',
      speaker: 'Host',
      text: 'First caption',
    });
    page.emitCaption({
      sessionId: joined.session.id,
      epoch: 'epoch',
      lineId: 'line-1',
      text: 'First caption',
    });
    page.onLeave = () => {
      page.emitCaption({
        sessionId: joined.session.id,
        epoch: 'epoch',
        lineId: 'line-2',
        speaker: 'Host',
        text: 'Final caption',
      });
    };

    const left = await runtime.leave(joined.session.id);
    expect(left.browserLeft).toBe(true);
    expect(left.session?.state).toBe('ended');
    const transcript = await runtime.transcript(joined.session.id, { sinceIndex: 0 });
    expect(transcript.lines).toEqual([
      { at: '2026-11-28T12:00:01.000Z', speaker: 'Host', text: 'First caption' },
      { at: '2026-11-28T12:00:00.000Z', speaker: 'Host', text: 'Final caption' },
    ]);
    expect(page.closeCalls).toBe(1);
    await runtime.close();
    expect(driver.contexts[0]?.closeCalls).toBe(1);
    await runtime.close();
    expect(driver.contexts[0]?.closeCalls).toBe(1);
  });

  it('reuses one canonical participant for concurrent identical joins', async () => {
    const driver = new FakeMeetingBrowserDriver();
    const runtime = runtimeFor(driver);
    const request = {
      url: 'https://meet.google.com/abc-defg-hij',
      transport: 'chrome' as const,
      mode: 'transcribe' as const,
      agentId: 'main',
    };
    const [first, second] = await Promise.all([runtime.join(request), runtime.join(request)]);
    expect(second.session.id).toBe(first.session.id);
    expect(driver.pages).toHaveLength(1);
    await runtime.close();
  });

  it('fails closed before launching agent mode without realtime credentials', async () => {
    const driver = new FakeMeetingBrowserDriver();
    const runtime = runtimeFor(driver);
    await expect(runtime.join({
      url: 'https://meet.google.com/abc-defg-hij',
      transport: 'chrome',
      mode: 'agent',
      agentId: 'main',
    })).rejects.toMatchObject({ code: 'realtime_unavailable' });
    expect(driver.contexts).toHaveLength(0);
    await runtime.close();
  });

  it('starts and stops configured realtime participation only after in-call readiness', async () => {
    const driver = new FakeMeetingBrowserDriver();
    const participation = new FakeParticipationFactory();
    const runtime = runtimeFor(driver, participation);
    runtime.configureProvider('google-meet', { realtime: { ready: true } });
    const configuredOnly = await runtime.setupProvider('google-meet', 'status', 'bidi');
    expect(configuredOnly.checks.find((check) => check.id === 'realtime')?.state).toBe('unknown');
    expect(configuredOnly.modes.find((entry) => entry.mode === 'bidi')?.userReady).toBe(false);
    const joined = await runtime.join({
      url: 'https://meet.google.com/abc-defg-hij',
      transport: 'chrome',
      mode: 'bidi',
      agentId: 'main',
    });
    expect(participation.startCalls).toBe(1);
    expect(participation.readinessModes).toContain('bidi');
    expect(driver.pages[0]?.grantedOrigins).toEqual(['https://meet.google.com']);
    const status = await runtime.status(joined.session.id);
    expect(status.session?.chrome?.health).toMatchObject({
      providerConnected: true,
      realtimeReady: true,
      audioInputActive: true,
      audioOutputActive: true,
    });
    const verified = await runtime.setupProvider('google-meet', 'status', 'bidi');
    expect(verified.checks.find((check) => check.id === 'realtime')?.state).toBe('ready');
    expect(verified.modes.find((entry) => entry.mode === 'bidi')?.userReady).toBe(true);
    await runtime.leave(joined.session.id);
    expect(participation.stopCalls).toBe(1);
    await runtime.close();
  });

  it.each(['provider end', 'page close'] as const)(
    'stops realtime and releases the owned page after %s',
    async (scenario) => {
      const driver = new FakeMeetingBrowserDriver();
      const participation = new FakeParticipationFactory();
      const runtime = runtimeFor(driver, participation);
      runtime.configureProvider('google-meet', { realtime: { ready: true } });
      const joined = await runtime.join({
        url: 'https://meet.google.com/abc-defg-hij',
        transport: 'chrome',
        mode: 'bidi',
        agentId: 'main',
      });
      const page = driver.pages[0]!;
      if (scenario === 'provider end') {
        page.healthResults[0] = health({ inCall: false, meetingEnded: true, captioning: false });
      } else {
        page.closeExternally();
      }

      const status = await runtime.status(joined.session.id);
      expect(status.session?.state).toBe('ended');
      expect(status.session?.browserLeft).toBe(true);
      expect(status.session?.chrome?.health).toMatchObject({
        inCall: false,
        providerConnected: false,
        realtimeReady: false,
        audioInputActive: false,
        audioOutputActive: false,
      });
      expect(participation.stopCalls).toBe(1);
      expect(page.isClosed()).toBe(true);
      expect(page.closeCalls).toBe(scenario === 'provider end' ? 1 : 0);

      await runtime.leave(joined.session.id);
      await runtime.close();
      expect(participation.stopCalls).toBe(1);
      expect(page.closeCalls).toBe(scenario === 'provider end' ? 1 : 0);
    },
  );

  it('retries owned-page cleanup after an observed-end close failure', async () => {
    const driver = new FakeMeetingBrowserDriver();
    const participation = new FakeParticipationFactory();
    const runtime = runtimeFor(driver, participation);
    runtime.configureProvider('google-meet', { realtime: { ready: true } });
    const joined = await runtime.join({
      url: 'https://meet.google.com/abc-defg-hij',
      transport: 'chrome',
      mode: 'bidi',
      agentId: 'main',
    });
    const page = driver.pages[0]!;
    page.healthResults[0] = health({ inCall: false, meetingEnded: true });
    page.closeError = new Error('Browser close failed.');

    await expect(runtime.status(joined.session.id)).rejects.toThrow('did not finish cleanly');
    expect(participation.stopCalls).toBe(1);
    expect(page.closeCalls).toBe(1);

    page.closeError = undefined;
    const left = await runtime.leave(joined.session.id);
    expect(left.browserLeft).toBe(true);
    expect(left.session?.state).toBe('ended');
    expect(participation.stopCalls).toBe(1);
    expect(page.closeCalls).toBe(2);
    await runtime.close();
    expect(page.closeCalls).toBe(2);
  });

  it('closes the owned page when login blocks a join', async () => {
    const driver = new FakeMeetingBrowserDriver();
    driver.nextHealth = health({
      inCall: false,
      loginRequired: true,
      joinRequested: false,
      manualAction: { code: 'login_required', message: 'Sign in to Google Meet.' },
    });
    const runtime = runtimeFor(driver);
    await expect(runtime.join({
      url: 'https://meet.google.com/abc-defg-hij',
      transport: 'chrome',
      mode: 'transcribe',
      agentId: 'main',
    })).rejects.toEqual(expect.objectContaining<Partial<MeetingRuntimeError>>({
      code: 'login_required',
    }));
    expect(driver.pages[0]?.isClosed()).toBe(true);
    await runtime.close();
  });

  it('forces page cleanup and preserves the ended state when final caption capture fails', async () => {
    const driver = new FakeMeetingBrowserDriver();
    const runtime = runtimeFor(driver);
    const joined = await runtime.join({
      url: 'https://meet.google.com/abc-defg-hij',
      transport: 'chrome',
      mode: 'transcribe',
      agentId: 'main',
    });
    driver.pages[0]!.flushError = new Error('Caption flush failed.');
    await expect(runtime.leave(joined.session.id)).rejects.toThrow('did not leave cleanly');
    expect(driver.pages[0]?.isClosed()).toBe(true);
    const status = await runtime.status(joined.session.id);
    expect(status.session?.state).toBe('ended');
    await runtime.close();
  });

  it('marks transcription ready only after a real provider caption observation', async () => {
    const driver = new FakeMeetingBrowserDriver();
    const runtime = runtimeFor(driver);
    const joined = await runtime.join({
      url: 'https://meet.google.com/abc-defg-hij',
      transport: 'chrome',
      mode: 'transcribe',
      agentId: 'main',
    });
    const beforeCaption = await runtime.setupProvider('google-meet', 'test', 'transcribe');
    expect(beforeCaption.modes.find((entry) => entry.mode === 'transcribe')?.userReady).toBe(false);
    expect(beforeCaption.checks.find((check) => check.id === 'transcription')?.state).toBe('unknown');

    driver.pages[0]!.emitCaption({
      sessionId: joined.session.id,
      lineId: 'verified-caption',
      text: 'Provider caption evidence',
    });
    const afterCaption = await runtime.setupProvider('google-meet', 'test', 'transcribe');
    expect(afterCaption.checks.find((check) => check.id === 'transcription')?.state).toBe('ready');
    expect(afterCaption.modes.find((entry) => entry.mode === 'transcribe')?.userReady).toBe(true);
    await runtime.close();
  });

  it('separates installation readiness from user configuration during setup', async () => {
    const driver = new FakeMeetingBrowserDriver();
    const runtime = runtimeFor(driver);
    const unverified = await runtime.setupProvider('google-meet', 'status', 'transcribe');
    expect(unverified).toMatchObject({ installed: true, installationReady: true, userReady: false });
    expect(unverified.modes.find((entry) => entry.mode === 'agent')?.userReady).toBe(false);
    expect(unverified.modes.find((entry) => entry.mode === 'transcribe')?.checks).toHaveLength(4);

    driver.nextHealth = health({
      inCall: false,
      loginRequired: true,
      joinRequested: false,
      manualAction: { code: 'login_required', message: 'Sign in to Google Meet.' },
    });
    const tested = await runtime.setupProvider('google-meet', 'test', 'agent');
    expect(tested).toMatchObject({
      installationReady: true,
      userReady: false,
      tested: true,
      retainedPage: true,
    });
    expect(tested.checks.find((check) => check.id === 'login')?.state).toBe('configuration_required');

    driver.browserAvailable = false;
    const unavailable = await runtime.setupProvider('zoom-meetings', 'status', 'transcribe');
    expect(unavailable.installationReady).toBe(false);
    expect(unavailable.userReady).toBe(false);
    await runtime.close();
    expect(driver.pages[0]?.isClosed()).toBe(true);
  });

  it('rejects insecure, credentialed, and lookalike provider URLs', async () => {
    const driver = new FakeMeetingBrowserDriver();
    const runtime = runtimeFor(driver);
    for (const url of [
      'http://meet.google.com/abc-defg-hij',
      'https://user:secret@meet.google.com/abc-defg-hij',
      'https://meet.google.com.evil.invalid/abc-defg-hij',
    ]) {
      await expect(runtime.join({
        url,
        transport: 'chrome',
        mode: 'transcribe',
        agentId: 'main',
      })).rejects.toThrow();
    }
    expect(driver.contexts).toHaveLength(0);
    await runtime.close();
  });
});
