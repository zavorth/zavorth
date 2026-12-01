// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  activeSurfaceStore,
  closeSurface,
  openSurface,
  previousSurfaceStore,
} from '../src/core/shell/SurfaceBus';
import { gatewayStatusStore } from '../src/core/shell/LayoutBus';
import {
  startDesktopOnboardingAutoOpen,
  type DesktopOnboardingSnapshotFetcher,
} from '../src/core/shell/DesktopOnboardingAutoOpen';
import type { OnboardingJourneySnapshot } from '../src/core/onboarding/onboardingTypes';
import {
  hasExplicitDesktopSurfaceDeepLink,
  shouldAutoOpenDesktopOnboarding,
} from '../src/presentation/shell/WorkspaceShell';

function createSnapshotFixture(
  overrides: Partial<OnboardingJourneySnapshot> = {},
): OnboardingJourneySnapshot {
  return {
    contractVersion: 'zavorth-onboarding-journey/1',
    scope: { subjectId: 'local-user', workspaceId: 'default' },
    revision: 0,
    generatedAt: '2026-11-23T00:00:00.000Z',
    startedAt: null,
    surface: 'desktop',
    locale: 'en',
    status: 'in_progress',
    currentStep: 'installation',
    steps: [],
    drafts: {
      provider: null,
      security: null,
      channels: null,
      personalization: null,
      firstMission: null,
    },
    provider: {
      ready: false,
      status: 'missing_auth',
      activeProvider: null,
      activeModel: null,
      readyProviderCount: 0,
      evidenceRefs: [],
    },
    personalization: {
      ready: false,
      identityName: null,
      missingFields: [],
      evidenceRefs: [],
    },
    firstMissionReceipt: null,
    availableActions: [],
    ...overrides,
  };
}

async function flushPromises(rounds = 6): Promise<void> {
  for (let index = 0; index < rounds; index += 1) {
    await Promise.resolve();
  }
}

describe('Desktop onboarding auto-open', () => {
  const stops: Array<() => void> = [];

  beforeEach(() => {
    localStorage.clear();
    activeSurfaceStore.set('workspace');
    previousSurfaceStore.set('workspace');
    gatewayStatusStore.set({
      connected: false,
      url: '',
      activePort: 0,
      mode: 'disconnected',
    });
  });

  afterEach(() => {
    for (const stop of stops.splice(0)) {
      stop();
    }
    localStorage.clear();
    vi.restoreAllMocks();
  });

  function startCoordinator(
    fetchSnapshot: DesktopOnboardingSnapshotFetcher,
  ): () => void {
    const stop = startDesktopOnboardingAutoOpen({
      fetchSnapshot,
      pollGatewayStatus: false,
      retryWhenDisconnected: false,
      logger: {
        info: vi.fn(),
        warn: vi.fn(),
      },
    });
    stops.push(stop);
    return stop;
  }

  it('retries when the Gateway becomes connected and opens a not-started journey', async () => {
    const fetchSnapshot = vi.fn<DesktopOnboardingSnapshotFetcher>();
    fetchSnapshot.mockRejectedValueOnce(new TypeError('offline'));
    fetchSnapshot.mockResolvedValueOnce(createSnapshotFixture());
    startCoordinator(fetchSnapshot);

    await flushPromises();
    expect(fetchSnapshot).toHaveBeenCalledTimes(1);
    expect(activeSurfaceStore.get()).toBe('workspace');

    gatewayStatusStore.set({
      connected: true,
      url: 'ws://127.0.0.1:18789',
      activePort: 18789,
      mode: 'live-gateway',
    });
    await flushPromises();

    expect(fetchSnapshot).toHaveBeenCalledTimes(2);
    expect(activeSurfaceStore.get()).toBe('onboarding');
  });

  it('does not auto-open a journey that was already started', async () => {
    const fetchSnapshot = vi.fn<DesktopOnboardingSnapshotFetcher>();
    fetchSnapshot.mockRejectedValueOnce(new TypeError('offline'));
    fetchSnapshot.mockResolvedValueOnce(
      createSnapshotFixture({ startedAt: '2026-11-23T00:01:00.000Z' }),
    );
    startCoordinator(fetchSnapshot);

    await flushPromises();
    gatewayStatusStore.set({
      connected: true,
      url: 'ws://127.0.0.1:18789',
      activePort: 18789,
      mode: 'live-gateway',
    });
    await flushPromises();

    expect(fetchSnapshot).toHaveBeenCalledTimes(2);
    expect(activeSurfaceStore.get()).toBe('workspace');
  });

  it('does not retry after explicit navigation returns to the Workspace', async () => {
    const fetchSnapshot = vi.fn<DesktopOnboardingSnapshotFetcher>();
    fetchSnapshot.mockRejectedValue(new TypeError('offline'));
    startCoordinator(fetchSnapshot);

    await flushPromises();
    expect(fetchSnapshot).toHaveBeenCalledTimes(1);

    openSurface('onboarding');
    closeSurface();
    expect(activeSurfaceStore.get()).toBe('workspace');

    gatewayStatusStore.set({
      connected: true,
      url: 'ws://127.0.0.1:18789',
      activePort: 18789,
      mode: 'live-gateway',
    });
    await flushPromises();

    expect(fetchSnapshot).toHaveBeenCalledTimes(1);
    expect(activeSurfaceStore.get()).toBe('workspace');
  });

  it('does not retry after the user opens another surface and returns', async () => {
    const fetchSnapshot = vi.fn<DesktopOnboardingSnapshotFetcher>();
    fetchSnapshot.mockRejectedValue(new TypeError('offline'));
    startCoordinator(fetchSnapshot);

    await flushPromises();
    openSurface('marketplace');
    openSurface('workspace');

    gatewayStatusStore.set({
      connected: true,
      url: 'ws://127.0.0.1:18789',
      activePort: 18789,
      mode: 'live-gateway',
    });
    await flushPromises();

    expect(fetchSnapshot).toHaveBeenCalledTimes(1);
    expect(activeSurfaceStore.get()).toBe('workspace');
  });

  it('aborts and ignores a snapshot that resolves after disposal', async () => {
    let requestSignal: AbortSignal | undefined;
    let resolveSnapshot: ((snapshot: OnboardingJourneySnapshot) => void) | undefined;
    const fetchSnapshot = vi.fn<DesktopOnboardingSnapshotFetcher>(
      (_scope, options) =>
        new Promise<OnboardingJourneySnapshot>((resolve) => {
          requestSignal = options.signal;
          resolveSnapshot = resolve;
        }),
    );
    const stop = startCoordinator(fetchSnapshot);

    await flushPromises();
    expect(requestSignal?.aborted).toBe(false);

    stop();
    expect(requestSignal?.aborted).toBe(true);

    resolveSnapshot?.(createSnapshotFixture());
    await flushPromises();

    expect(activeSurfaceStore.get()).toBe('workspace');
  });

  it('blocks auto-open for explicit surface and settings deep links', () => {
    expect(hasExplicitDesktopSurfaceDeepLink('?surface=marketplace')).toBe(true);
    expect(hasExplicitDesktopSurfaceDeepLink('?settings=general')).toBe(true);
    expect(hasExplicitDesktopSurfaceDeepLink('?tab=general')).toBe(true);
    expect(hasExplicitDesktopSurfaceDeepLink('?onboarding=1')).toBe(true);
    expect(hasExplicitDesktopSurfaceDeepLink('?from=notification')).toBe(false);

    expect(
      shouldAutoOpenDesktopOnboarding('', 'workspace', false),
    ).toBe(true);
    expect(
      shouldAutoOpenDesktopOnboarding('?surface=marketplace', 'workspace', false),
    ).toBe(false);
    expect(
      shouldAutoOpenDesktopOnboarding('?tab=general', 'workspace', false),
    ).toBe(false);
    expect(
      shouldAutoOpenDesktopOnboarding('', 'marketplace', false),
    ).toBe(false);
    expect(
      shouldAutoOpenDesktopOnboarding('', 'workspace', true),
    ).toBe(false);
  });
});
