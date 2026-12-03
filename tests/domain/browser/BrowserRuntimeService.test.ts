import os from 'node:os';
import path from 'node:path';
import {
  BrowserCapacityError,
  BrowserSessionConflictError,
  BrowserUnavailableError,
  createDefaultBrowserRuntimeConfig,
  type BrowserCloudProviderPort,
  type BrowserCloudSession,
  type BrowserExecutable,
  type BrowserLaunchRequest,
  type BrowserLauncherPort,
  type BrowserProbePort,
  type BrowserProbeResult,
  type BrowserProvisionAction,
  type BrowserProvisionResult,
  type BrowserProvisionerPort,
  type BrowserRuntimeConfig,
  type BrowserSessionHandle,
  type BrowserSessionRequest,
} from '../../../src/domain/browser/BrowserRuntimeContract.js';
import {
  BrowserRuntimeService,
  type BrowserRuntimeServiceOptions,
} from '../../../src/domain/browser/BrowserRuntimeService.js';

const PROJECT_ROOT = path.join(os.tmpdir(), 'zavorth-browser-runtime-tests');
const MANAGED: BrowserExecutable = {
  backend: 'managed',
  executablePath: path.join(PROJECT_ROOT, 'playwright', 'chromium.exe'),
  version: 'Chromium 140',
};
const SYSTEM: BrowserExecutable = {
  backend: 'system',
  executablePath: path.join(PROJECT_ROOT, 'chrome', 'chrome.exe'),
  version: 'Chrome 141',
};

class FakeProbe implements BrowserProbePort {
  public managed: BrowserExecutable | null = MANAGED;
  public system: BrowserExecutable | null = null;
  public calls = 0;

  public async probe(): Promise<BrowserProbeResult> {
    this.calls += 1;
    return { managed: this.managed, system: this.system };
  }
}

class FakeLauncher implements BrowserLauncherPort<string> {
  public launched: BrowserLaunchRequest[] = [];
  public closed: string[] = [];
  public failNext = false;

  public async launch(request: BrowserLaunchRequest): Promise<string> {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('launch failed');
    }
    this.launched.push(request);
    return `browser:${request.sessionId}`;
  }

  public async close(handle: BrowserSessionHandle): Promise<void> {
    this.closed.push(handle.sessionId);
  }
}

class FakeCloudProvider implements BrowserCloudProviderPort {
  public readonly id = 'browserbase';
  public created: BrowserSessionRequest[] = [];
  public closed: string[] = [];

  public async createSession(request: BrowserSessionRequest): Promise<BrowserCloudSession> {
    this.created.push(request);
    return { cdpEndpoint: 'https://cloud.example/cdp' };
  }

  public async closeSession(sessionId: string): Promise<void> {
    this.closed.push(sessionId);
  }
}

class FakeProvisioner implements BrowserProvisionerPort {
  public actions: BrowserProvisionAction[] = [];

  public async provision(action: BrowserProvisionAction): Promise<BrowserProvisionResult> {
    this.actions.push(action);
    return { action, changed: true, success: true, message: 'ready' };
  }
}

function makeConfig(overrides: Partial<BrowserRuntimeConfig> = {}): BrowserRuntimeConfig {
  return {
    ...createDefaultBrowserRuntimeConfig(PROJECT_ROOT),
    maxLiveBrowsers: 3,
    idleTimeoutMs: 1000,
    recentGraceMs: 0,
    memoryPressureMb: 0,
    ...overrides,
  };
}

function createService(overrides: Partial<BrowserRuntimeServiceOptions<string>> = {}) {
  const probe = new FakeProbe();
  const launcher = new FakeLauncher();
  let now = 10_000;
  const service = new BrowserRuntimeService<string>({
    config: makeConfig(),
    probe,
    launcher,
    memoryProbe: () => 4096,
    now: () => now,
    ...overrides,
  });
  return {
    service,
    probe,
    launcher,
    setNow: (value: number) => {
      now = value;
    },
  };
}

function request(sessionId: string, profileKey = 'meeting'): BrowserSessionRequest {
  return { sessionId, profileKey, purpose: 'Meeting' };
}

describe('BrowserRuntimeService', () => {
  it('launches one managed browser and returns an owned handle', async () => {
    const { service, launcher } = createService();
    const lease = await service.ensure(request('s1'));

    expect(lease.handle).toMatchObject({
      sessionId: 's1',
      profileKey: 'meeting',
      backend: 'managed',
      owned: true,
      launchMode: 'headless',
      profileDirectory: path.join(PROJECT_ROOT, 'data', 'runtime', 'browser-profiles', 'meeting'),
    });
    expect(launcher.launched).toHaveLength(1);
    expect(launcher.launched[0]?.executablePath).toBe(MANAGED.executablePath);
    expect(lease.browser).toBe('browser:s1');
  });

  it('reuses the browser for the same session and refreshes last use', async () => {
    const { service, launcher, setNow } = createService();
    const first = await service.ensure(request('s1'));
    setNow(11_000);
    const second = await service.ensure(request('s1'));

    expect(second.browser).toBe(first.browser);
    expect(second.handle.lastUsedAt).toBe(11_000);
    expect(launcher.launched).toHaveLength(1);
  });

  it('rejects switching a live session to another profile', async () => {
    const { service } = createService();
    await service.ensure(request('s1', 'meeting'));

    await expect(service.ensure(request('s1', 'research'))).rejects.toBeInstanceOf(
      BrowserSessionConflictError,
    );
  });

  it('rejects switching a live session to another explicit profile directory', async () => {
    const { service } = createService();
    await service.ensure({
      ...request('s1'),
      profileDirectory: path.join(PROJECT_ROOT, 'profiles', 'first'),
    });

    await expect(service.ensure({
      ...request('s1'),
      profileDirectory: path.join(PROJECT_ROOT, 'profiles', 'second'),
    })).rejects.toBeInstanceOf(BrowserSessionConflictError);
  });

  it('rejects changing the launch mode of a live session', async () => {
    const { service } = createService();
    await service.ensure({ ...request('s1'), launchMode: 'headless' });

    await expect(service.ensure({ ...request('s1'), launchMode: 'headed' }))
      .rejects.toMatchObject({
        code: 'BROWSER_SESSION_CONFLICT',
      });
  });

  it('releases a session exactly once', async () => {
    const { service, launcher } = createService();
    await service.ensure(request('s1'));

    expect(await service.release('s1')).toBe(true);
    expect(await service.release('s1')).toBe(false);
    expect(launcher.closed).toEqual(['s1']);
    expect(service.liveSessionCount()).toBe(0);
  });

  it('evicts the least recently used session before launching at capacity', async () => {
    const { service, launcher } = createService({
      config: makeConfig({ maxLiveBrowsers: 1 }),
    });
    await service.ensure(request('s1'));
    await service.ensure(request('s2'));

    expect(launcher.closed).toEqual(['s1']);
    expect(service.liveSessionCount()).toBe(1);
  });

  it('fails closed when every session at capacity is protected', async () => {
    const { service, launcher } = createService({
      config: makeConfig({ maxLiveBrowsers: 1, spareSessionIds: ['s1'] }),
    });
    await service.ensure(request('s1'));

    await expect(service.ensure(request('s2'))).rejects.toBeInstanceOf(BrowserCapacityError);
    expect(launcher.closed).toEqual([]);
  });

  it('keeps a pinned session through capacity and idle eviction', async () => {
    const { service, launcher, setNow } = createService({
      config: makeConfig({ maxLiveBrowsers: 1 }),
    });
    await service.ensure(request('s1'));

    expect(service.pin('missing')).toBe(false);
    expect(service.pin('s1')).toBe(true);
    await expect(service.ensure(request('s2'))).rejects.toBeInstanceOf(BrowserCapacityError);

    setNow(12_000);
    expect(await service.releaseIdle()).toEqual([]);
    expect(launcher.closed).toEqual([]);

    service.unpin('s1');
    await expect(service.ensure(request('s2'))).resolves.toBeDefined();
    expect(launcher.closed).toEqual(['s1']);
  });

  it('honors an explicit profile directory and locale', async () => {
    const { service, launcher } = createService();
    const profileDirectory = path.join(
      PROJECT_ROOT,
      'data',
      'runtime',
      'browser-profiles',
      'meeting-google',
    );
    const lease = await service.ensure({
      ...request('s1'),
      profileDirectory,
      locale: 'pt-BR',
      launchMode: 'headed',
    });

    expect(lease.handle).toMatchObject({ profileDirectory, launchMode: 'headed' });
    expect(launcher.launched[0]).toMatchObject({
      profileDirectory,
      locale: 'pt-BR',
      launchMode: 'headed',
    });
  });

  it('lists session handles without exposing the browser object', async () => {
    const { service } = createService();
    await service.ensure(request('s1'));

    const sessions = service.listSessions();
    expect(sessions).toEqual([
      expect.objectContaining({ sessionId: 's1', profileKey: 'meeting', purpose: 'Meeting' }),
    ]);
    expect(sessions[0]).not.toHaveProperty('browser');
  });

  it('reports an actionable error when no browser is available', async () => {
    const { service, probe, launcher } = createService();
    probe.managed = null;
    probe.system = null;

    await expect(service.ensure(request('s1'))).rejects.toBeInstanceOf(BrowserUnavailableError);
    expect(launcher.launched).toEqual([]);
  });

  it('does not fall back from an explicit managed backend to a system browser', async () => {
    const { service, probe, launcher } = createService({
      config: makeConfig({ backend: 'managed' }),
    });
    probe.managed = null;
    probe.system = SYSTEM;

    await expect(service.ensure(request('s1'))).rejects.toBeInstanceOf(BrowserUnavailableError);
    expect(launcher.launched).toEqual([]);
  });

  it('attaches to a loopback CDP endpoint without owning the browser', async () => {
    const { service, launcher } = createService({
      config: makeConfig({ backend: 'attached-cdp', cdpEndpoint: 'http://127.0.0.1:9222' }),
    });
    const lease = await service.ensure(request('s1'));

    expect(lease.handle.owned).toBe(false);
    expect(launcher.launched[0]?.cdpEndpoint).toBe('http://127.0.0.1:9222/');
    expect(await service.release('s1')).toBe(true);
    expect(launcher.closed).toEqual(['s1']);
  });

  it('creates and closes a cloud session through its provider', async () => {
    const cloud = new FakeCloudProvider();
    const { service, launcher } = createService({
      config: makeConfig({ backend: 'cloud', cloudProviderId: 'browserbase' }),
      cloudProviders: [cloud],
    });
    const lease = await service.ensure(request('s1'));

    expect(lease.handle).toMatchObject({ backend: 'cloud', owned: true });
    expect(cloud.created).toHaveLength(1);
    expect(launcher.launched[0]?.cdpEndpoint).toBe('https://cloud.example/cdp');

    await service.release('s1');
    expect(launcher.closed).toEqual(['s1']);
    expect(cloud.closed).toEqual(['s1']);
  });

  it('closes the cloud session when the browser fails to launch', async () => {
    const cloud = new FakeCloudProvider();
    const { service, launcher } = createService({
      config: makeConfig({ backend: 'cloud', cloudProviderId: 'browserbase' }),
      cloudProviders: [cloud],
    });
    launcher.failNext = true;

    await expect(service.ensure(request('s1'))).rejects.toMatchObject({
      code: 'BROWSER_LAUNCH_FAILED',
    });
    expect(cloud.closed).toEqual(['s1']);
    expect(service.liveSessionCount()).toBe(0);
  });

  it('releases idle sessions but never while a human holds control', async () => {
    let humanControlled = false;
    const { service, launcher, setNow } = createService({
      humanControlProbe: () => humanControlled,
    });
    await service.ensure(request('s1'));
    setNow(12_000);

    humanControlled = true;
    expect(await service.releaseIdle()).toEqual([]);
    expect(launcher.closed).toEqual([]);

    humanControlled = false;
    expect(await service.releaseIdle()).toEqual(['s1']);
    expect(launcher.closed).toEqual(['s1']);
  });

  it('provisions only when explicitly asked', async () => {
    const provisioner = new FakeProvisioner();
    const { service } = createService({ provisioner });

    const result = await service.provision('repair');

    expect(result).toMatchObject({ action: 'repair', success: true });
    expect(provisioner.actions).toEqual(['repair']);
  });

  it('reports status without launching', async () => {
    const { service, launcher } = createService();
    const status = await service.status();

    expect(status).toMatchObject({
      available: true,
      backend: 'managed',
      source: 'managed',
      liveSessions: 0,
      maxLiveBrowsers: 3,
    });
    expect(launcher.launched).toEqual([]);
  });

  it('disposes every session and refuses new ones', async () => {
    const { service, launcher } = createService();
    await service.ensure(request('s1'));
    await service.ensure(request('s2'));

    await service.dispose();

    expect(launcher.closed.sort()).toEqual(['s1', 's2']);
    await expect(service.ensure(request('s3'))).rejects.toMatchObject({
      code: 'BROWSER_RUNTIME_DISPOSED',
    });
  });
});
