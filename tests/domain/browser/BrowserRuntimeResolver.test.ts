import path from 'node:path';
import {
  createDefaultBrowserRuntimeConfig,
  type BrowserRuntimeConfig,
} from '../../../src/domain/browser/BrowserRuntimeContract.js';
import {
  parseLoopbackCdpEndpoint,
  resolveBrowserRuntime,
  resolveProfileDirectory,
  validateBrowserRuntimeConfig,
} from '../../../src/domain/browser/BrowserRuntimeResolver.js';

const runtimeRoot = path.resolve('zavorth-browser-runtime');

function config(overrides: Partial<BrowserRuntimeConfig> = {}): BrowserRuntimeConfig {
  return { ...createDefaultBrowserRuntimeConfig(runtimeRoot), ...overrides };
}

const managed = {
  backend: 'managed' as const,
  executablePath: 'C:/playwright/chromium.exe',
  version: 'Chromium 140',
};

const system = {
  backend: 'system' as const,
  executablePath: 'C:/chrome/chrome.exe',
  version: 'Chrome 141',
};

describe('resolveBrowserRuntime', () => {
  it('prefers the managed Chromium in auto mode', () => {
    const resolution = resolveBrowserRuntime({
      config: config(),
      probe: { managed, system },
    });

    expect(resolution).toMatchObject({
      available: true,
      backend: 'managed',
      source: 'managed',
      executablePath: managed.executablePath,
    });
  });

  it('falls back to a system browser in auto mode', () => {
    const resolution = resolveBrowserRuntime({
      config: config(),
      probe: { managed: null, system },
    });

    expect(resolution).toMatchObject({ available: true, backend: 'system', source: 'system' });
  });

  it('does not fall back when an explicit backend is unavailable', () => {
    const resolution = resolveBrowserRuntime({
      config: config({ backend: 'managed' }),
      probe: { managed: null, system },
    });

    expect(resolution.available).toBe(false);
    if (!resolution.available) {
      expect(resolution.backend).toBe('managed');
      expect(resolution.hint).toContain('install');
    }
  });

  it('uses a configured executable before the managed install', () => {
    const resolution = resolveBrowserRuntime({
      config: config({ executablePath: 'D:/custom/chromium.exe' }),
      probe: { managed, system },
      fileExists: (candidate) => candidate === 'D:/custom/chromium.exe',
    });

    expect(resolution).toMatchObject({
      available: true,
      backend: 'system',
      source: 'configured',
      executablePath: 'D:/custom/chromium.exe',
    });
  });

  it('fails closed when a configured executable is missing', () => {
    const resolution = resolveBrowserRuntime({
      config: config({ executablePath: 'D:/missing/chromium.exe' }),
      probe: { managed, system },
      fileExists: () => false,
    });

    expect(resolution.available).toBe(false);
    if (!resolution.available) {
      expect(resolution.hint).toContain('does not exist');
    }
  });

  it('requires a registered cloud provider', () => {
    const missing = resolveBrowserRuntime({
      config: config({ backend: 'cloud', cloudProviderId: 'browserbase' }),
      cloudProviderIds: [],
    });
    expect(missing.available).toBe(false);

    const registered = resolveBrowserRuntime({
      config: config({ backend: 'cloud', cloudProviderId: 'browserbase' }),
      cloudProviderIds: ['browserbase'],
    });
    expect(registered).toMatchObject({ available: true, backend: 'cloud', source: 'cloud' });
  });
});

describe('parseLoopbackCdpEndpoint', () => {
  it.each([
    'http://127.0.0.1:9222',
    'http://localhost:9222',
    'ws://[::1]:9222/devtools/browser/abc',
  ])('accepts loopback endpoint %s', (endpoint) => {
    expect(parseLoopbackCdpEndpoint(endpoint).ok).toBe(true);
  });

  it.each([
    'http://192.168.1.10:9222',
    'http://example.com:9222',
    'ftp://127.0.0.1:9222',
    'http://user:secret@127.0.0.1:9222',
    'not-a-url',
  ])('rejects unsafe endpoint %s', (endpoint) => {
    expect(parseLoopbackCdpEndpoint(endpoint).ok).toBe(false);
  });
});

describe('resolveProfileDirectory', () => {
  it('sanitizes profile keys and keeps them under the root', () => {
    const root = path.resolve('browser-profiles-fixture');
    expect(resolveProfileDirectory(root, 'Meeting Main')).toBe(path.join(root, 'Meeting_Main'));
    expect(resolveProfileDirectory(root, '../../escape')).toBe(path.join(root, '.._.._escape'));
    expect(resolveProfileDirectory(root, 'CON')).toBe(path.join(root, '_CON'));
    expect(resolveProfileDirectory(root, 'research.')).toBe(path.join(root, 'research'));
  });

  it('rejects empty and dot-only keys', () => {
    expect(() => resolveProfileDirectory('C:/root', '')).toThrow('Invalid browser profile key');
    expect(() => resolveProfileDirectory('C:/root', '..')).toThrow('Invalid browser profile key');
    expect(() => resolveProfileDirectory('C:/root', '...')).toThrow('Invalid browser profile key');
  });
});

describe('validateBrowserRuntimeConfig', () => {
  it('accepts the default configuration', () => {
    expect(validateBrowserRuntimeConfig(config())).toEqual([]);
  });

  it('rejects invalid limits and incomplete attached or cloud configuration', () => {
    const errors = validateBrowserRuntimeConfig(config({
      backend: 'attached-cdp',
      maxLiveBrowsers: 0,
      idleTimeoutMs: 10,
      memoryPressureMb: -1,
      spareSessionIds: ['a', 'a'],
    }));
    expect(errors.join(' ')).toContain('maxLiveBrowsers');
    expect(errors.join(' ')).toContain('idleTimeoutMs');
    expect(errors.join(' ')).toContain('memoryPressureMb');
    expect(errors.join(' ')).toContain('duplicate');
    expect(errors.join(' ')).toContain('cdpEndpoint');

    const cloudErrors = validateBrowserRuntimeConfig(config({ backend: 'cloud' }));
    expect(cloudErrors.join(' ')).toContain('cloudProviderId');
  });
});
