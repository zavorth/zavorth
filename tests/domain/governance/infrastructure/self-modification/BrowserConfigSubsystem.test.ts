import {
  createDefaultBrowserRuntimeConfig,
  type BrowserProvisionAction,
  type BrowserProvisionResult,
  type BrowserRuntimeConfig,
  type BrowserRuntimeConfigStorePort,
  type BrowserRuntimeControlPort,
  type BrowserRuntimeStatus,
} from '../../../../../src/domain/browser/BrowserRuntimeContract.js';
import { BrowserConfigSubsystem } from '../../../../../src/domain/governance/infrastructure/self-modification/subsystems/BrowserConfigSubsystem.js';

class FakeRuntime implements BrowserRuntimeControlPort {
  public config: BrowserRuntimeConfig;
  public statusValue: BrowserRuntimeStatus = {
    backend: 'managed',
    source: 'managed',
    available: true,
    executablePath: 'C:/playwright/chromium.exe',
    version: 'Chromium 140',
    liveSessions: 0,
    maxLiveBrowsers: 3,
  };
  public provisioned: BrowserProvisionAction[] = [];
  public failProvision = false;

  constructor(config: BrowserRuntimeConfig) {
    this.config = config;
  }

  public async status(): Promise<BrowserRuntimeStatus> {
    return this.statusValue;
  }

  public async provision(action: BrowserProvisionAction): Promise<BrowserProvisionResult> {
    this.provisioned.push(action);
    if (this.failProvision) {
      return { action, changed: false, success: false, message: 'download failed' };
    }
    return { action, changed: true, success: true, message: 'ready' };
  }

  public configure(config: BrowserRuntimeConfig): void {
    this.config = config;
  }

  public getConfig(): BrowserRuntimeConfig {
    return this.config;
  }

  public liveSessionCount(): number {
    return this.statusValue.liveSessions;
  }

  public lastStatus(): BrowserRuntimeStatus | null {
    return this.statusValue;
  }
}

class FakeStore implements BrowserRuntimeConfigStorePort {
  public saved: BrowserRuntimeConfig[] = [];

  public load(): BrowserRuntimeConfig {
    return createDefaultBrowserRuntimeConfig('C:/zavorth');
  }

  public save(config: BrowserRuntimeConfig): void {
    this.saved.push(config);
  }
}

function createSubsystem() {
  const runtime = new FakeRuntime(createDefaultBrowserRuntimeConfig('C:/zavorth'));
  const store = new FakeStore();
  const subsystem = new BrowserConfigSubsystem({ runtime, store });
  return { subsystem, runtime, store };
}

describe('BrowserConfigSubsystem', () => {
  it('describes runtime configuration and a strict change schema', () => {
    const { subsystem } = createSubsystem();
    const description = subsystem.describe();

    expect(subsystem.sensitivity).toBe('critical');
    expect(description.state).toMatchObject({
      backend: 'auto',
      launchMode: 'headless',
      maxLiveBrowsers: 3,
      idleTimeoutMs: 600_000,
      liveSessions: 0,
    });
    expect(description.changeSchema).toMatchObject({ additionalProperties: false });
    expect(description.summary).toContain('shared browser runtime');
  });

  it('rejects invalid fields, unsafe endpoints, and incomplete cloud configuration', () => {
    const { subsystem } = createSubsystem();

    expect(subsystem.validate({ operation: 'set', backend: 'nope' }).ok).toBe(false);
    expect(subsystem.validate({ operation: 'set', backend: 'attached-cdp' }).ok).toBe(false);
    expect(subsystem.validate({
      operation: 'set',
      backend: 'attached-cdp',
      cdpEndpoint: 'http://10.0.0.5:9222',
    }).ok).toBe(false);
    expect(subsystem.validate({ operation: 'set', backend: 'cloud' }).ok).toBe(false);
    expect(subsystem.validate({ operation: 'set', maxLiveBrowsers: 0 }).ok).toBe(false);
    expect(subsystem.validate({ operation: 'set', spareSessionIds: ['a', 'a'] }).ok).toBe(false);
    expect(subsystem.validate({ operation: 'install', backend: 'managed' }).ok).toBe(false);
    expect(subsystem.validate({ operation: 'install' }).ok).toBe(true);
  });

  it('applies and persists a configuration change', () => {
    const { subsystem, runtime, store } = createSubsystem();

    const result = subsystem.apply({
      operation: 'set',
      backend: 'attached-cdp',
      cdpEndpoint: 'http://localhost:9222',
      launchMode: 'headed',
    });

    expect(result).toMatchObject({ success: true });
    expect(runtime.config).toMatchObject({
      backend: 'attached-cdp',
      cdpEndpoint: 'http://localhost:9222',
      launchMode: 'headed',
    });
    expect(store.saved).toHaveLength(1);
  });

  it('clears an optional executable path with an empty string', () => {
    const { subsystem, runtime } = createSubsystem();
    runtime.config = {
      ...runtime.config,
      executablePath: 'C:/custom/chrome.exe',
    };

    subsystem.apply({ operation: 'set', executablePath: '' });

    expect(runtime.config.executablePath).toBeUndefined();
  });

  it('routes install and repair to explicit provisioning', async () => {
    const { subsystem, runtime } = createSubsystem();

    const install = await subsystem.apply({ operation: 'install' });
    const repair = await subsystem.apply({ operation: 'repair' });

    expect(install).toMatchObject({ action: 'install', success: true });
    expect(repair).toMatchObject({ action: 'repair', success: true });
    expect(runtime.provisioned).toEqual(['install', 'repair']);
  });

  it('surfaces provisioning failures instead of reporting success', async () => {
    const { subsystem, runtime } = createSubsystem();
    runtime.failProvision = true;

    await expect(subsystem.apply({ operation: 'install' })).rejects.toThrow('download failed');
  });

  it('restores a snapshot through the same validation path', () => {
    const { subsystem, runtime } = createSubsystem();
    runtime.config = { ...runtime.config, launchMode: 'headed', maxLiveBrowsers: 2 };
    const snapshot = subsystem.snapshot();

    runtime.config = createDefaultBrowserRuntimeConfig('C:/zavorth');
    subsystem.restore(snapshot);

    expect(runtime.config).toMatchObject({ launchMode: 'headed', maxLiveBrowsers: 2 });
  });

  it('rolls persistence back when the runtime rejects the new configuration', () => {
    const { subsystem, runtime, store } = createSubsystem();
    const previous = runtime.getConfig();
    let failures = 1;
    const applyConfig = runtime.configure.bind(runtime);
    runtime.configure = (config) => {
      if (failures > 0) {
        failures -= 1;
        throw new Error('runtime rejected the configuration');
      }
      applyConfig(config);
    };

    expect(() => subsystem.apply({ operation: 'set', backend: 'system' }))
      .toThrow('runtime rejected the configuration');
    expect(runtime.getConfig()).toMatchObject({ backend: previous.backend });
    expect(store.saved.at(-1)).toMatchObject({ backend: previous.backend });
  });

  it('reports health from the runtime status', async () => {
    const { subsystem, runtime } = createSubsystem();
    expect(await subsystem.healthcheck()).toBe(true);

    runtime.statusValue = {
      ...runtime.statusValue,
      available: false,
      hint: 'missing',
    };
    expect(await subsystem.healthcheck()).toBe(false);
  });
});
