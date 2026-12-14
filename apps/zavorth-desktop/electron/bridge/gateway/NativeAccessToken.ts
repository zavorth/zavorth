import type { NativeTokenSet } from './NativeOAuth.js';

export interface NativeAccessTokenOptions {
  readonly forceRefresh?: boolean;
  readonly rejectedAccessToken?: string;
}

export interface NativeAccessTokenCoordinatorDeps {
  readonly clearTokens: (baseUrl: string) => void;
  readonly isRefreshAuthRejection: (error: unknown) => boolean;
  readonly loadTokens: (baseUrl: string) => NativeTokenSet | null;
  readonly normalizeBaseUrl: (baseUrl: string) => string;
  readonly nowSeconds?: () => number;
  readonly refreshTokens: (baseUrl: string, tokens: NativeTokenSet) => Promise<NativeTokenSet>;
  readonly storeTokens: (baseUrl: string, tokens: NativeTokenSet) => void;
  readonly tokenNeedsRefresh: (tokens: NativeTokenSet, nowSeconds: number) => boolean;
}

export class NativeAuthChangedError extends Error {
  constructor() {
    super('Authentication changed while the request was in progress. Try again.');
    this.name = 'NativeAuthChangedError';
  }
}

export interface INativeAccessTokenCoordinator {
  ensure(rawBaseUrl: string, options?: NativeAccessTokenOptions): Promise<string | null>;
  beginLogin(rawBaseUrl: string): () => boolean;
  storeTokens(rawBaseUrl: string, tokens: NativeTokenSet): void;
  clearTokens(rawBaseUrl: string): void;
}

/**
 * Single-flight refresh coordinator per gateway: concurrent callers share
 * one refresh, auth/login epochs invalidate stale flights (a login or an
 * explicit store/clear during refresh surfaces NativeAuthChangedError
 * instead of resurrecting the old identity), and a refresh auth rejection
 * clears the stored set exactly once.
 */
export class NativeAccessTokenFlightCoordinator implements INativeAccessTokenCoordinator {
  private readonly pendingRefreshFlights = new Map<string, Promise<string | null>>();
  private readonly authenticationEpochs = new Map<string, number>();
  private readonly loginEpochs = new Map<string, number>();

  constructor(private readonly dependencies: NativeAccessTokenCoordinatorDeps) {}

  private getAuthEpoch(baseUrl: string): number {
    return this.authenticationEpochs.get(baseUrl) ?? 0;
  }

  public beginLogin(rawBaseUrl: string): () => boolean {
    const canonicalBaseUrl = this.dependencies.normalizeBaseUrl(rawBaseUrl);
    const currentEpoch = (this.loginEpochs.get(canonicalBaseUrl) ?? 0) + 1;
    this.loginEpochs.set(canonicalBaseUrl, currentEpoch);

    return () => this.loginEpochs.get(canonicalBaseUrl) === currentEpoch;
  }

  private triggerExplicitStateInvalidation(baseUrl: string): void {
    this.beginLogin(baseUrl);
    this.authenticationEpochs.set(baseUrl, this.getAuthEpoch(baseUrl) + 1);
    this.pendingRefreshFlights.delete(baseUrl);
  }

  public async ensure(rawBaseUrl: string, options: NativeAccessTokenOptions = {}): Promise<string | null> {
    const canonicalBaseUrl = this.dependencies.normalizeBaseUrl(rawBaseUrl);
    const activeFlight = this.pendingRefreshFlights.get(canonicalBaseUrl);

    if (activeFlight) {
      return activeFlight;
    }

    const currentTokens = this.dependencies.loadTokens(canonicalBaseUrl);
    if (!currentTokens) {
      return null;
    }

    const currentTimestampSeconds = this.dependencies.nowSeconds?.() ?? Math.floor(Date.now() / 1000);

    const isTargetTokenMatchingRejection =
      !options.rejectedAccessToken || options.rejectedAccessToken === currentTokens.accessToken;

    const requiresForcedRefresh = Boolean(options.forceRefresh && isTargetTokenMatchingRejection);
    const requiresExpirationRefresh = this.dependencies.tokenNeedsRefresh(currentTokens, currentTimestampSeconds);

    if (!requiresForcedRefresh && !requiresExpirationRefresh) {
      return currentTokens.accessToken;
    }

    if (!currentTokens.refreshToken) {
      this.dependencies.clearTokens(canonicalBaseUrl);
      return null;
    }

    const expectedEpochAtStart = this.getAuthEpoch(canonicalBaseUrl);
    const verifyEpochUnchanged = (): void => {
      if (this.getAuthEpoch(canonicalBaseUrl) !== expectedEpochAtStart) {
        throw new NativeAuthChangedError();
      }
    };

    const refreshExecutionPromise = (async (): Promise<string | null> => {
      let renewedTokenSet: NativeTokenSet;

      try {
        renewedTokenSet = await this.dependencies.refreshTokens(canonicalBaseUrl, currentTokens);
      } catch (rotationError: unknown) {
        verifyEpochUnchanged();

        if (this.dependencies.isRefreshAuthRejection(rotationError)) {
          this.dependencies.clearTokens(canonicalBaseUrl);
          return null;
        }

        throw rotationError;
      }

      verifyEpochUnchanged();
      this.dependencies.storeTokens(canonicalBaseUrl, renewedTokenSet);
      return renewedTokenSet.accessToken;
    })();

    this.pendingRefreshFlights.set(canonicalBaseUrl, refreshExecutionPromise);

    try {
      return await refreshExecutionPromise;
    } finally {
      if (this.pendingRefreshFlights.get(canonicalBaseUrl) === refreshExecutionPromise) {
        this.pendingRefreshFlights.delete(canonicalBaseUrl);
      }
    }
  }

  public storeTokens(rawBaseUrl: string, tokens: NativeTokenSet): void {
    const canonicalBaseUrl = this.dependencies.normalizeBaseUrl(rawBaseUrl);
    this.triggerExplicitStateInvalidation(canonicalBaseUrl);
    this.dependencies.storeTokens(canonicalBaseUrl, tokens);
  }

  public clearTokens(rawBaseUrl: string): void {
    const canonicalBaseUrl = this.dependencies.normalizeBaseUrl(rawBaseUrl);
    this.triggerExplicitStateInvalidation(canonicalBaseUrl);
    this.dependencies.clearTokens(canonicalBaseUrl);
  }
}

export function createNativeAccessTokenCoordinator(
  deps: NativeAccessTokenCoordinatorDeps,
): INativeAccessTokenCoordinator {
  return new NativeAccessTokenFlightCoordinator(deps);
}
