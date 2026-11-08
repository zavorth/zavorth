import { isRecord } from "zavorth/plugin-sdk/string-coerce-runtime";
import type { GatewayBrowserClient } from "../../../../../extensions/workboard/browser/api/gateway.ts";
import type { WorkboardCapability } from "../../../../../extensions/workboard/browser/lib/workboard/capability.ts";
import { normalizeWorkboardChange } from "../../../../../extensions/workboard/browser/lib/workboard/change-payload.ts";
import { normalizeCardsPayload } from "../../../../../extensions/workboard/browser/lib/workboard/normalization.ts";
import { getWorkboardState, invalidateWorkboardLoads } from "../../../../../extensions/workboard/browser/lib/workboard/runtime.ts";
import { WORKBOARD_CHANGED_EVENT, type WorkboardBoardSummary } from "../../../../../extensions/workboard/browser/lib/workboard/types.ts";

export interface CatalogSyncOptions {
  retryDelayMs?: number;
}

export class WorkboardCatalogManager {
  private activeGatewayClient: GatewayBrowserClient | null = null;
  private isConnectionActive = false;
  private isInstanceDisposed = false;
  private scheduledRetryHandle: ReturnType<typeof globalThis.setTimeout> | null = null;
  private inFlightFetchPromise: Promise<boolean> | null = null;
  private hasQueuedInvalidation = false;
  private mutationSequenceGeneration = 0;
  private cachedChangeSignature: ReturnType<typeof normalizeWorkboardChange> = null;
  private readonly retryIntervalDuration: number;

  constructor(
    private readonly catalogSubscriber: (boards: readonly WorkboardBoardSummary[]) => void,
    private readonly capabilityHost: WorkboardCapability,
    options?: CatalogSyncOptions,
  ) {
    this.retryIntervalDuration = options?.retryDelayMs ?? 2_000;
  }

  public synchronizeConnection(gatewayClient: GatewayBrowserClient | null, isConnected: boolean): void {
    if (this.isInstanceDisposed) {
      return;
    }
    const isReconnectingSession = isConnected && !this.isConnectionActive && this.capabilityHost.boardsReady;
    if (this.isConnectionActive !== isConnected || this.activeGatewayClient !== gatewayClient) {
      this.purgeTransientState();
    }
    this.isConnectionActive = isConnected;
    if (!isConnected || !gatewayClient) {
      this.cancelPendingRetry();
      return;
    }
    if (this.activeGatewayClient !== gatewayClient) {
      this.activeGatewayClient = gatewayClient;
      this.capabilityHost.clearCatalog();
      this.broadcastCatalogState([], false);
    }
    this.scheduleRecoverySequence(isReconnectingSession);
  }

  public processGatewayNotification(eventIdentifier: string, eventData?: unknown): void {
    if (eventIdentifier !== WORKBOARD_CHANGED_EVENT || !this.isConnectionActive || !this.activeGatewayClient) {
      return;
    }
    const parsedPayload = normalizeWorkboardChange(eventData);
    if (
      parsedPayload &&
      this.cachedChangeSignature?.epoch === parsedPayload.epoch &&
      (parsedPayload.revision <= this.cachedChangeSignature.revision ||
        (parsedPayload.cardsRevision !== undefined &&
          parsedPayload.cardsRevision === this.cachedChangeSignature.cardsRevision))
    ) {
      return;
    }
    this.cachedChangeSignature = parsedPayload;
    this.scheduleRecoverySequence(true);
  }

  public triggerExplicitRefresh(): void {
    this.purgeTransientState();
    this.scheduleRecoverySequence(true);
  }

  public deleteBoardRecord(targetBoardIdentifier: string): void {
    this.purgeTransientState();
    const currentState = getWorkboardState(this.capabilityHost);
    currentState.boards = currentState.boards.filter((b) => b.id !== targetBoardIdentifier);
    this.broadcastCatalogState(currentState.boards, this.capabilityHost.boardsReady);
    this.scheduleRecoverySequence(true);
  }

  public terminateLifecycle(): void {
    this.isInstanceDisposed = true;
    this.cancelPendingRetry();
    this.purgeTransientState();
    this.capabilityHost.clearCatalog();
  }

  private scheduleRecoverySequence(forceRefresh: boolean): void {
    const client = this.activeGatewayClient;
    if (this.isInstanceDisposed || !client || !this.isConnectionActive) {
      return;
    }
    const capturedGeneration = this.mutationSequenceGeneration;
    void this.executeCatalogFetch(client, forceRefresh).then((wasFetchSuccessful) => {
      if (this.isInstanceDisposed || capturedGeneration !== this.mutationSequenceGeneration) {
        return;
      }
      if (wasFetchSuccessful) {
        this.cancelPendingRetry();
        return;
      }
      if (!forceRefresh && this.capabilityHost.boardsReady) {
        return;
      }
      if (this.scheduledRetryHandle === null) {
        this.scheduledRetryHandle = globalThis.setTimeout(() => {
          this.scheduledRetryHandle = null;
          this.scheduleRecoverySequence(true);
        }, this.retryIntervalDuration);
      }
    });
  }

  private async executeCatalogFetch(client: GatewayBrowserClient, forceRefresh: boolean): Promise<boolean> {
    if (this.inFlightFetchPromise) {
      this.hasQueuedInvalidation ||= forceRefresh;
      return this.inFlightFetchPromise;
    }
    if (!forceRefresh && this.capabilityHost.boardsReady) {
      return false;
    }
    const capturedGeneration = this.mutationSequenceGeneration;
    const execution = Promise.resolve().then(async () => {
      try {
        do {
          this.hasQueuedInvalidation = false;
          const rawResponse = await client.request("workboard.boards.list", {});
          if (
            capturedGeneration !== this.mutationSequenceGeneration ||
            !isRecord(rawResponse) ||
            !Array.isArray(rawResponse.boards)
          ) {
            return false;
          }
          const { boards: normalizedList } = normalizeCardsPayload({ boards: rawResponse.boards });
          getWorkboardState(this.capabilityHost).boards = normalizedList;
          this.broadcastCatalogState(normalizedList, true);
        } while (this.hasQueuedInvalidation);
        return true;
      } catch {
        return false;
      } finally {
        if (this.inFlightFetchPromise === execution) {
          this.inFlightFetchPromise = null;
        }
      }
    });
    this.inFlightFetchPromise = execution;
    return execution;
  }

  private purgeTransientState(): void {
    this.mutationSequenceGeneration += 1;
    this.inFlightFetchPromise = null;
    this.hasQueuedInvalidation = false;
    this.cachedChangeSignature = null;
    invalidateWorkboardLoads(this.capabilityHost);
  }

  private broadcastCatalogState(boards: WorkboardBoardSummary[], isReady: boolean): void {
    this.capabilityHost.setBoardsReady(isReady);
    this.capabilityHost.notify();
    this.catalogSubscriber(boards);
  }

  private cancelPendingRetry(): void {
    if (this.scheduledRetryHandle !== null) {
      globalThis.clearTimeout(this.scheduledRetryHandle);
      this.scheduledRetryHandle = null;
    }
  }
}
