// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveOnboardingBaseUrlAsync } from '../src/core/onboarding/onboardingClient';

function stubWindow(options: {
  protocol?: string;
  bridge?: { ipcInvoke: ReturnType<typeof vi.fn> };
} = {}) {
  vi.stubGlobal('window', {
    location: { protocol: options.protocol ?? 'http:' },
    zavorthDesktop: options.bridge,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('resolveOnboardingBaseUrlAsync', () => {
  it('falls back to the local gateway when the packaged renderer is file://', async () => {
    stubWindow({ protocol: 'file:' });

    await expect(resolveOnboardingBaseUrlAsync()).resolves.toBe('http://127.0.0.1:20128');
  });

  it('keeps root-relative URLs in http(s) web contexts', async () => {
    stubWindow({ protocol: 'https:' });

    await expect(resolveOnboardingBaseUrlAsync()).resolves.toBe('');
  });

  it('prefers a live gateway status over the file:// default', async () => {
    stubWindow({
      protocol: 'file:',
      bridge: { ipcInvoke: vi.fn(async () => ({ url: 'ws://127.0.0.1:41000/ws' })) },
    });

    await expect(resolveOnboardingBaseUrlAsync()).resolves.toBe('http://127.0.0.1:41000');
  });

  it('still falls back to the local gateway when status IPC rejects', async () => {
    stubWindow({
      protocol: 'file:',
      bridge: {
        ipcInvoke: vi.fn(async () => {
          throw new Error('bridge unavailable');
        }),
      },
    });

    await expect(resolveOnboardingBaseUrlAsync()).resolves.toBe('http://127.0.0.1:20128');
  });

  it('keeps an explicit base URL above every fallback', async () => {
    stubWindow({ protocol: 'file:' });

    await expect(resolveOnboardingBaseUrlAsync('http://gateway.example:9000')).resolves.toBe(
      'http://gateway.example:9000',
    );
  });
});
