import {
  fetchUnifiedOnboardingSnapshot,
  toUnifiedOnboardingClientError,
} from '../onboarding/onboardingClient';
import type {
  OnboardingJourneySnapshot,
  OnboardingScope,
} from '../onboarding/onboardingTypes';
import { gatewayStatusStore, refreshGatewayStatus, setSidebarOpen } from './LayoutBus';
import { activeSurfaceStore, openSurface } from './SurfaceBus';

const DEFAULT_GATEWAY_POLL_INTERVAL_MS = 15_000;
const DEFAULT_RETRY_DELAY_MS = 2_000;
const MAX_RETRY_DELAY_MS = 30_000;

export type DesktopOnboardingSnapshotFetcher = (
  scope: Partial<OnboardingScope>,
  options: { signal?: AbortSignal },
) => Promise<OnboardingJourneySnapshot>;

export interface DesktopOnboardingAutoOpenOptions {
  readonly scope?: Partial<OnboardingScope>;
  readonly fetchSnapshot?: DesktopOnboardingSnapshotFetcher;
  readonly refreshStatus?: () => Promise<void>;
  readonly openOnboarding?: () => void;
  readonly pollGatewayStatus?: boolean;
  readonly gatewayPollIntervalMs?: number;
  readonly retryDelayMs?: number;
  readonly retryWhenDisconnected?: boolean;
  readonly logger?: Pick<Console, 'info' | 'warn'>;
}

function hasDesktopIpcBridge(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.zavorthDesktop?.ipcInvoke === 'function'
  );
}

/**
 * Starts the Desktop first-run auto-open coordinator.
 *
 * The initial HTTP snapshot is always attempted so standalone web/dev keeps
 * working without IPC. If the Gateway is offline, the coordinator waits for a
 * disconnected -> connected status transition and then retries the snapshot.
 * Any explicit surface change or user interaction permanently cancels the
 * pending auto-open for this shell instance.
 */
export function startDesktopOnboardingAutoOpen(
  options: DesktopOnboardingAutoOpenOptions = {},
): () => void {
  const fetchSnapshot = options.fetchSnapshot ?? fetchUnifiedOnboardingSnapshot;
  const refreshStatus = options.refreshStatus ?? refreshGatewayStatus;
  const openOnboarding =
    options.openOnboarding ??
    (() => {
      setSidebarOpen(false);
      openSurface('onboarding');
    });
  const logger = options.logger ?? console;
  const scope = options.scope ?? { subjectId: 'local-user', workspaceId: 'default' };
  const desktopBridgeAvailable = hasDesktopIpcBridge();
  const shouldPollGateway = options.pollGatewayStatus ?? desktopBridgeAvailable;
  const retryWhenDisconnected = options.retryWhenDisconnected ?? false;
  const gatewayPollIntervalMs = Math.max(
    1_000,
    options.gatewayPollIntervalMs ?? DEFAULT_GATEWAY_POLL_INTERVAL_MS,
  );
  const baseRetryDelayMs = Math.max(0, options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS);

  if (activeSurfaceStore.get() !== 'workspace') {
    return () => {};
  }

  const abortController =
    typeof AbortController !== 'undefined' ? new AbortController() : null;
  let disposed = false;
  let settled = false;
  let cancelledByNavigation = false;
  let queryInFlight = false;
  let awaitingGateway = false;
  let gatewayConnected = gatewayStatusStore.get().connected;
  let pendingConnectionRetry = false;
  let failureReported = false;
  let statusRefreshInFlight = false;
  let retryDelayMs = baseRetryDelayMs;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let statusTimer: ReturnType<typeof setInterval> | null = null;

  const canOpen = (): boolean =>
    !disposed &&
    !settled &&
    !cancelledByNavigation &&
    activeSurfaceStore.get() === 'workspace';

  const clearRetryTimer = (): void => {
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const clearStatusTimer = (): void => {
    if (statusTimer !== null) {
      clearInterval(statusTimer);
      statusTimer = null;
    }
  };

  const reportFailure = (error: unknown): void => {
    if (failureReported) return;
    failureReported = true;

    const safeError = toUnifiedOnboardingClientError(error);
    const details = {
      kind: safeError.kind,
      status: safeError.status,
    };
    const message =
      '[DesktopOnboardingAutoOpen] Unified onboarding is temporarily unavailable; waiting for the Gateway.';

    if (safeError.kind === 'network') {
      logger.info(message, details);
      return;
    }
    logger.warn(message, details);
  };

  const cancelPendingOpen = (): void => {
    if (disposed || settled) return;
    cancelledByNavigation = true;
    awaitingGateway = false;
    clearRetryTimer();
    clearStatusTimer();
  };

  function scheduleRetry(delayMs: number): void {
    if (disposed || settled || cancelledByNavigation || retryTimer !== null) return;

    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (disposed || settled || cancelledByNavigation) return;
      if (!gatewayConnected && !retryWhenDisconnected) return;
      void runSnapshotQuery();
    }, Math.max(0, delayMs));
  }

  async function pollGatewayStatus(): Promise<void> {
    if (
      disposed ||
      settled ||
      !awaitingGateway ||
      queryInFlight ||
      statusRefreshInFlight
    ) {
      return;
    }

    statusRefreshInFlight = true;
    try {
      await refreshStatus();
    } catch (error: unknown) {
      reportFailure(error);
    } finally {
      statusRefreshInFlight = false;
    }
  }

  function startStatusPolling(): void {
    if (!shouldPollGateway || statusTimer !== null || disposed || settled) return;

    statusTimer = setInterval(() => {
      void pollGatewayStatus();
    }, gatewayPollIntervalMs);
    void pollGatewayStatus();
  }

  async function runSnapshotQuery(): Promise<void> {
    if (!canOpen() || queryInFlight) return;
    queryInFlight = true;

    let snapshot: OnboardingJourneySnapshot;
    try {
      snapshot = await fetchSnapshot(
        scope,
        abortController ? { signal: abortController.signal } : {},
      );
    } catch (error: unknown) {
      if (disposed || abortController?.signal.aborted) return;

      awaitingGateway = true;
      reportFailure(error);

      const retryImmediately = pendingConnectionRetry;
      pendingConnectionRetry = false;
      if (retryImmediately) {
        scheduleRetry(0);
      } else if (gatewayConnected || retryWhenDisconnected) {
        scheduleRetry(retryDelayMs);
      }
      retryDelayMs = Math.min(retryDelayMs * 2, MAX_RETRY_DELAY_MS);
      startStatusPolling();
      return;
    } finally {
      queryInFlight = false;
    }

    if (!canOpen()) return;

    settled = true;
    awaitingGateway = false;
    pendingConnectionRetry = false;
    clearRetryTimer();
    clearStatusTimer();

    const snapshotWithCompletion = snapshot as OnboardingJourneySnapshot & {
      completedAt?: string | null;
    };
    const hasStartedOrCompleted =
      Boolean(snapshot.startedAt) ||
      Boolean(snapshotWithCompletion.completedAt) ||
      snapshot.status === 'ready';

    if (!hasStartedOrCompleted) {
      openOnboarding();
    }
  }

  const unsubscribeSurface = activeSurfaceStore.listen((surface) => {
    if (surface !== 'workspace') {
      cancelPendingOpen();
    }
  });

  const unsubscribeGateway = gatewayStatusStore.listen((status) => {
    const wasConnected = gatewayConnected;
    gatewayConnected = status.connected;
    if (wasConnected === status.connected) return;

    if (status.connected) {
      retryDelayMs = baseRetryDelayMs;
      clearRetryTimer();
      if (queryInFlight) {
        pendingConnectionRetry = true;
        return;
      }
      void runSnapshotQuery();
      return;
    }

    clearRetryTimer();
  });

  const handleExplicitInteraction = (): void => {
    if (activeSurfaceStore.get() === 'workspace') {
      cancelPendingOpen();
    }
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('pointerdown', handleExplicitInteraction, true);
    document.addEventListener('keydown', handleExplicitInteraction, true);
  }

  void runSnapshotQuery();

  return () => {
    if (disposed) return;
    disposed = true;
    clearRetryTimer();
    clearStatusTimer();
    unsubscribeSurface();
    unsubscribeGateway();
    if (typeof document !== 'undefined') {
      document.removeEventListener('pointerdown', handleExplicitInteraction, true);
      document.removeEventListener('keydown', handleExplicitInteraction, true);
    }
    abortController?.abort();
  };
}
