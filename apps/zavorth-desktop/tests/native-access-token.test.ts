// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  NativeAccessTokenFlightCoordinator,
  NativeAuthChangedError,
  type NativeAccessTokenCoordinatorDeps,
} from '../electron/bridge/gateway/NativeAccessToken.js';
import type { NativeTokenSet } from '../electron/bridge/gateway/NativeOAuth.js';

const BASE = 'https://gw.example.com';
const tokens = (accessToken: string, expiresAt = 4102444800): NativeTokenSet => ({
  accessToken,
  refreshToken: 'rt-1',
  expiresAt,
  provider: 'portal',
  userId: 'u-1',
});

function makeDeps(overrides: Partial<NativeAccessTokenCoordinatorDeps> = {}) {
  let stored: NativeTokenSet | null = tokens('at-old', 100);
  const deps: NativeAccessTokenCoordinatorDeps = {
    loadTokens: () => stored,
    storeTokens: (_baseUrl, next) => {
      stored = next;
    },
    clearTokens: () => {
      stored = null;
    },
    normalizeBaseUrl: (raw) => raw.replace(/\/+$/, ''),
    tokenNeedsRefresh: (current, now) => now >= current.expiresAt - 60,
    isRefreshAuthRejection: (error) => error instanceof Error && /^401:/.test(error.message),
    refreshTokens: vi.fn(async () => tokens('at-new')),
    nowSeconds: () => 1000,
    ...overrides,
  };
  return { deps, getStored: () => stored };
}

describe('NativeAccessTokenFlightCoordinator', () => {
  it('returns the current token when fresh and no flight is needed', async () => {
    const { deps } = makeDeps({ loadTokens: () => tokens('at-fresh') });
    const coordinator = new NativeAccessTokenFlightCoordinator(deps);
    await expect(coordinator.ensure(BASE)).resolves.toBe('at-fresh');
    expect(deps.refreshTokens).not.toHaveBeenCalled();
  });

  it('coalesces concurrent refreshes into one flight', async () => {
    let release: (() => void) | null = null;
    const refreshTokens = vi.fn(
      async () =>
        new Promise<NativeTokenSet>((resolve) => {
          release = () => resolve(tokens('at-new'));
        }),
    );
    const { deps } = makeDeps({ refreshTokens });
    const coordinator = new NativeAccessTokenFlightCoordinator(deps);
    const first = coordinator.ensure(BASE);
    const second = coordinator.ensure(BASE);
    release?.();
    await expect(first).resolves.toBe('at-new');
    await expect(second).resolves.toBe('at-new');
    expect(refreshTokens).toHaveBeenCalledTimes(1);
  });

  it('auth rejection on refresh clears tokens and returns null', async () => {
    const { deps, getStored } = makeDeps({
      refreshTokens: vi.fn(async () => {
        throw new Error('401: refresh rejected');
      }),
    });
    const coordinator = new NativeAccessTokenFlightCoordinator(deps);
    await expect(coordinator.ensure(BASE)).resolves.toBeNull();
    expect(getStored()).toBeNull();
  });

  it('epoch change mid-refresh surfaces NativeAuthChangedError and stores nothing new', async () => {
    let release: (() => void) | null = null;
    const refreshTokens = vi.fn(
      async () =>
        new Promise<NativeTokenSet>((resolve) => {
          release = () => resolve(tokens('at-new'));
        }),
    );
    const { deps } = makeDeps({ refreshTokens });
    const coordinator = new NativeAccessTokenFlightCoordinator(deps);
    const flight = coordinator.ensure(BASE);
    coordinator.storeTokens(BASE, tokens('at-manual'));
    release?.();
    await expect(flight).rejects.toBeInstanceOf(NativeAuthChangedError);
  });

  it('forced refresh is skipped when the rejected token is no longer current', async () => {
    const { deps } = makeDeps({ loadTokens: () => tokens('at-fresh') });
    const coordinator = new NativeAccessTokenFlightCoordinator(deps);
    await expect(
      coordinator.ensure(BASE, { forceRefresh: true, rejectedAccessToken: 'some-other-token' }),
    ).resolves.toBe('at-fresh');
    expect(deps.refreshTokens).not.toHaveBeenCalled();
  });

  it('missing refresh token clears and returns null', async () => {
    const stale = { ...tokens('at-old', 100), refreshToken: '' };
    const { deps, getStored } = makeDeps({ loadTokens: () => stale });
    const coordinator = new NativeAccessTokenFlightCoordinator(deps);
    await expect(coordinator.ensure(BASE)).resolves.toBeNull();
    expect(getStored()).toBeNull();
  });

  it('beginLogin checkpoints invalidate older flights', async () => {
    const { deps } = makeDeps();
    const coordinator = new NativeAccessTokenFlightCoordinator(deps);
    const checkpoint = coordinator.beginLogin(BASE);
    expect(checkpoint()).toBe(true);
    coordinator.beginLogin(BASE);
    expect(checkpoint()).toBe(false);
  });
});
