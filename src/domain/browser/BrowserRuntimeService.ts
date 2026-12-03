import os from 'node:os';
import path from 'node:path';
import { logger } from '../../logger.js';
import {
  BrowserCapacityError,
  BrowserConfigurationError,
  BrowserRuntimeError,
  BrowserSessionConflictError,
  BrowserUnavailableError,
  type BrowserCloudProviderPort,
  type BrowserLaunchMode,
  type BrowserLauncherPort,
  type BrowserProbePort,
  type BrowserProbeResult,
  type BrowserProvisionAction,
  type BrowserProvisionResult,
  type BrowserProvisionerPort,
  type BrowserRuntimeConfig,
  type BrowserRuntimeResolution,
  type BrowserRuntimeStatus,
  type BrowserSessionHandle,
  type BrowserSessionRequest,
} from './BrowserRuntimeContract.js';
import { decideBrowserEvictions, type BrowserSessionSnapshot } from './BrowserRuntimeEviction.js';
import {
  resolveBrowserRuntime,
  resolveProfileDirectory,
  validateBrowserRuntimeConfig,
} from './BrowserRuntimeResolver.js';

export interface BrowserRuntimeServiceOptions<TBrowser> {
  readonly config: BrowserRuntimeConfig;
  readonly probe: BrowserProbePort;
  readonly launcher: BrowserLauncherPort<TBrowser>;
  readonly provisioner?: BrowserProvisionerPort;
  readonly cloudProviders?: readonly BrowserCloudProviderPort[];
  readonly memoryProbe?: () => number | undefined;
  readonly humanControlProbe?: () => boolean;
  readonly now?: () => number;
}

export interface BrowserSessionLease<TBrowser> {
  readonly handle: BrowserSessionHandle;
  readonly browser: TBrowser;
}

interface LiveBrowserSession<TBrowser> {
  readonly handle: BrowserSessionHandle;
  readonly browser: TBrowser;
  readonly cloudProvider?: BrowserCloudProviderPort;
  lastUsedAt: number;
}

interface NormalizedSessionRequest {
  readonly sessionId: string;
  readonly profileKey: string;
  readonly purpose: string;
  readonly launchMode: BrowserLaunchMode;
  readonly profileDirectory?: string;
  readonly locale?: string;
}

const MAX_IDENTIFIER_LENGTH = 128;
const MAX_PURPOSE_LENGTH = 256;
const MAX_PROFILE_PATH_LENGTH = 2_048;
const LOCALE_PATTERN = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/u;

/**
 * Single owner of browser detection, launch, attachment, profiles, and
 * eviction. Consumers ask this service for a browser instead of importing
 * Playwright themselves.
 *
 * Launches are serialized so capacity accounting cannot be raced by two
 * concurrent callers. A session owns one browser, one profile key, and one
 * launch mode chosen at creation; changing any of those requires releasing the
 * session first.
 */
export class BrowserRuntimeService<TBrowser = unknown> {
  private config: BrowserRuntimeConfig;
  private readonly probe: BrowserProbePort;
  private readonly launcher: BrowserLauncherPort<TBrowser>;
  private readonly provisioner?: BrowserProvisionerPort;
  private readonly cloudProviders: Map<string, BrowserCloudProviderPort>;
  private readonly memoryProbe: () => number | undefined;
  private readonly humanControlProbe?: () => boolean;
  private readonly now: () => number;
  private readonly sessions = new Map<string, LiveBrowserSession<TBrowser>>();
  private readonly pinnedSessionIds = new Set<string>();
  private launchQueue: Promise<void> = Promise.resolve();
  private cachedStatus: BrowserRuntimeStatus | null = null;
  private disposed = false;

  constructor(options: BrowserRuntimeServiceOptions<TBrowser>) {
    this.config = copyConfig(options.config);
    const errors = validateBrowserRuntimeConfig(this.config);
    if (errors.length > 0) {
      throw new BrowserConfigurationError('Invalid browser runtime configuration', errors);
    }

    this.probe = options.probe;
    this.launcher = options.launcher;
    this.provisioner = options.provisioner;
    this.cloudProviders = new Map(
      (options.cloudProviders ?? []).map((provider) => [provider.id, provider]),
    );
    this.memoryProbe = options.memoryProbe ?? (() => os.freemem() / (1024 * 1024));
    this.humanControlProbe = options.humanControlProbe;
    this.now = options.now ?? Date.now;
  }

  /** Read-only health and resolution; never installs or launches. */
  public async status(): Promise<BrowserRuntimeStatus> {
    const resolution = await this.resolve();
    const status: BrowserRuntimeStatus = {
      backend: resolution.backend,
      source: resolution.source,
      available: resolution.available,
      ...(resolution.available && resolution.executablePath
        ? { executablePath: resolution.executablePath }
        : {}),
      ...(resolution.available && resolution.version ? { version: resolution.version } : {}),
      ...(resolution.available === false ? { hint: resolution.hint } : {}),
      liveSessions: this.sessions.size,
      maxLiveBrowsers: this.config.maxLiveBrowsers,
    };
    this.cachedStatus = status;
    return status;
  }

  /** Launches or reuses the browser owned by one session. */
  public ensure(request: BrowserSessionRequest): Promise<BrowserSessionLease<TBrowser>> {
    return this.withLaunchLock(() => this.ensureLocked(request));
  }

  /** Closes one session and returns whether every close step succeeded. */
  public async release(sessionId: string): Promise<boolean> {
    const record = this.sessions.get(sessionId);
    if (!record) return false;
    const closed = await this.closeRecord(record);
    this.sessions.delete(sessionId);
    this.pinnedSessionIds.delete(sessionId);
    return closed;
  }

  /** Protects an active session (for example a live meeting) from eviction. */
  public pin(sessionId: string): boolean {
    if (!this.sessions.has(sessionId)) return false;
    this.pinnedSessionIds.add(sessionId);
    return true;
  }

  public unpin(sessionId: string): void {
    this.pinnedSessionIds.delete(sessionId);
  }

  /** Read-only snapshot of live sessions; never exposes the browser object. */
  public listSessions(): readonly BrowserSessionHandle[] {
    return [...this.sessions.values()].map((record) => toHandle(record));
  }

  /** Closes sessions idle beyond the configured timeout and returns their IDs. */
  public async releaseIdle(now = this.now()): Promise<string[]> {
    const freeMemoryMb = this.memoryProbe();
    const decisions = decideBrowserEvictions(this.snapshots(), this.config, {
      now,
      ...(freeMemoryMb !== undefined ? { freeMemoryMb } : {}),
    });
    const sessionIds = uniqueSessionIds(
      decisions.filter((decision) => decision.reason === 'idle'),
    );
    for (const sessionId of sessionIds) {
      await this.release(sessionId);
    }
    return sessionIds;
  }

  /** Explicit, approval-gated provisioning. Never called by `status` or `ensure`. */
  public provision(action: BrowserProvisionAction): Promise<BrowserProvisionResult> {
    return this.withLaunchLock(async () => {
      this.assertNotDisposed();
      if (!this.provisioner) {
        throw new BrowserUnavailableError(
          'No browser provisioner is configured for this runtime.',
          'Configure a managed browser backend or install the Playwright Chromium outside Zavorth.',
        );
      }
      const result = await this.provisioner.provision(action);
      if (result.success) this.cachedStatus = null;
      return result;
    });
  }

  public configure(config: BrowserRuntimeConfig): void {
    const errors = validateBrowserRuntimeConfig(config);
    if (errors.length > 0) {
      throw new BrowserConfigurationError('Invalid browser runtime configuration', errors);
    }
    this.config = copyConfig(config);
    this.cachedStatus = null;
  }

  public getConfig(): BrowserRuntimeConfig {
    return copyConfig(this.config);
  }

  public liveSessionCount(): number {
    return this.sessions.size;
  }

  public lastStatus(): BrowserRuntimeStatus | null {
    return this.cachedStatus;
  }

  /** Closes every owned session. Attached browsers are disconnected, not closed. */
  public async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    for (const sessionId of [...this.sessions.keys()]) {
      await this.release(sessionId);
    }
  }

  private async ensureLocked(request: BrowserSessionRequest): Promise<BrowserSessionLease<TBrowser>> {
    this.assertNotDisposed();
    const normalized = this.normalizeRequest(request);
    const existing = this.sessions.get(normalized.sessionId);
    if (existing) {
      if (existing.handle.profileKey !== normalized.profileKey) {
        throw new BrowserSessionConflictError(
          normalized.sessionId,
          existing.handle.profileKey,
          normalized.profileKey,
        );
      }
      if (
        normalized.profileDirectory
        && !samePath(existing.handle.profileDirectory, normalized.profileDirectory)
      ) {
        throw new BrowserSessionConflictError(
          normalized.sessionId,
          existing.handle.profileDirectory,
          normalized.profileDirectory,
        );
      }
      if (existing.handle.launchMode !== normalized.launchMode) {
        throw new BrowserRuntimeError(
          'BROWSER_SESSION_CONFLICT',
          `Browser session "${normalized.sessionId}" was launched in ${existing.handle.launchMode} mode and cannot switch to ${normalized.launchMode}.`,
          'Release the session before changing its launch mode.',
        );
      }
      existing.lastUsedAt = this.now();
      return { handle: toHandle(existing), browser: existing.browser };
    }

    const now = this.now();
    await this.evict(now, 1);
    if (this.sessions.size >= this.config.maxLiveBrowsers) {
      throw new BrowserCapacityError(this.config.maxLiveBrowsers);
    }

    const resolution = await this.resolve();
    if (resolution.available === false) {
      throw new BrowserUnavailableError(`The browser runtime is unavailable: ${resolution.hint}`, resolution.hint);
    }

    const profileDirectory = normalized.profileDirectory
      ?? resolveProfileDirectory(this.config.profileRoot, normalized.profileKey);
    let cdpEndpoint = resolution.cdpEndpoint;
    let cloudProvider: BrowserCloudProviderPort | undefined;

    if (resolution.backend === 'cloud') {
      const providerId = resolution.cloudProviderId ?? '';
      cloudProvider = this.cloudProviders.get(providerId);
      if (!cloudProvider) {
        throw new BrowserUnavailableError(
          `Cloud browser provider "${providerId}" is not registered.`,
          'Register the cloud provider or select another browser backend.',
        );
      }
      try {
        const cloudSession = await cloudProvider.createSession(normalized);
        cdpEndpoint = cloudSession.cdpEndpoint;
      } catch (error) {
        throw new BrowserUnavailableError(
          `Cloud browser provider "${providerId}" could not create a session: ${errorMessage(error)}`,
        );
      }
    }

    const handle: BrowserSessionHandle = {
      sessionId: normalized.sessionId,
      profileKey: normalized.profileKey,
      purpose: normalized.purpose,
      backend: resolution.backend,
      profileDirectory,
      owned: resolution.backend !== 'attached-cdp',
      launchedAt: now,
      lastUsedAt: now,
      launchMode: normalized.launchMode,
    };

    try {
      const browser = await this.launcher.launch({
        ...handle,
        ...(resolution.executablePath ? { executablePath: resolution.executablePath } : {}),
        ...(cdpEndpoint ? { cdpEndpoint } : {}),
        ...(normalized.locale ? { locale: normalized.locale } : {}),
      });
      const record: LiveBrowserSession<TBrowser> = {
        handle,
        browser,
        ...(cloudProvider ? { cloudProvider } : {}),
        lastUsedAt: now,
      };
      this.sessions.set(handle.sessionId, record);
      return { handle: toHandle(record), browser };
    } catch (error) {
      if (cloudProvider) {
        try {
          await cloudProvider.closeSession(normalized.sessionId);
        } catch (closeError) {
          logger.warn('[BrowserRuntime] Failed to close a cloud session after a launch failure', {
            sessionId: normalized.sessionId,
            error: errorMessage(closeError),
          });
        }
      }
      throw new BrowserRuntimeError(
        'BROWSER_LAUNCH_FAILED',
        `The browser session "${normalized.sessionId}" could not start: ${errorMessage(error)}`,
      );
    }
  }

  private async evict(now: number, reserveSlots = 0): Promise<string[]> {
    const freeMemoryMb = this.memoryProbe();
    const decisions = decideBrowserEvictions(this.snapshots(), this.config, {
      now,
      ...(freeMemoryMb !== undefined ? { freeMemoryMb } : {}),
      ...(reserveSlots > 0 ? { reserveSlots } : {}),
    });
    const sessionIds = uniqueSessionIds(decisions);
    for (const sessionId of sessionIds) {
      await this.release(sessionId);
    }
    return sessionIds;
  }

  private snapshots(): BrowserSessionSnapshot[] {
    const humanControlled = this.isHumanControlled();
    return [...this.sessions.values()].map((record) => ({
      sessionId: record.handle.sessionId,
      launchedAt: record.handle.launchedAt,
      lastUsedAt: record.lastUsedAt,
      launching: false,
      humanControlled,
      pinned: this.pinnedSessionIds.has(record.handle.sessionId),
    }));
  }

  private async resolve(): Promise<BrowserRuntimeResolution> {
    const needsProbe = !this.config.executablePath
      && (this.config.backend === 'auto'
        || this.config.backend === 'managed'
        || this.config.backend === 'system');

    let probe: BrowserProbeResult | undefined;
    if (needsProbe) {
      try {
        probe = await this.probe.probe({
          ...(this.config.channel ? { channel: this.config.channel } : {}),
        });
      } catch (error) {
        const backend = this.config.backend === 'auto' ? null : this.config.backend;
        return {
          available: false,
          backend,
          source: backend,
          hint: `Browser detection failed: ${errorMessage(error)}`,
        };
      }
    }

    return resolveBrowserRuntime({
      config: this.config,
      ...(probe ? { probe } : {}),
      cloudProviderIds: [...this.cloudProviders.keys()],
    });
  }

  private normalizeRequest(request: BrowserSessionRequest): NormalizedSessionRequest {
    const errors: string[] = [];
    const sessionId = request.sessionId?.trim() ?? '';
    const profileKey = request.profileKey?.trim() ?? '';
    const purpose = request.purpose?.trim() ?? '';
    const launchMode = request.launchMode ?? this.config.launchMode;
    const profileDirectory = normalizeProfileDirectory(request.profileDirectory, errors);
    const locale = normalizeLocale(request.locale, errors);

    if (!sessionId || sessionId.length > MAX_IDENTIFIER_LENGTH) {
      errors.push(`sessionId must be a non-empty string of at most ${MAX_IDENTIFIER_LENGTH} characters.`);
    }
    if (!profileKey || profileKey.length > MAX_IDENTIFIER_LENGTH) {
      errors.push(`profileKey must be a non-empty string of at most ${MAX_IDENTIFIER_LENGTH} characters.`);
    }
    if (!purpose || purpose.length > MAX_PURPOSE_LENGTH) {
      errors.push(`purpose must be a non-empty string of at most ${MAX_PURPOSE_LENGTH} characters.`);
    }
    if (launchMode !== 'headless' && launchMode !== 'headed') {
      errors.push('launchMode must be headless or headed.');
    }

    if (errors.length > 0) {
      throw new BrowserConfigurationError('Invalid browser session request', errors);
    }

    return {
      sessionId,
      profileKey,
      purpose,
      launchMode,
      ...(profileDirectory ? { profileDirectory } : {}),
      ...(locale ? { locale } : {}),
    };
  }

  private isHumanControlled(): boolean {
    if (!this.humanControlProbe) return false;
    try {
      return this.humanControlProbe();
    } catch {
      // A corrupt or unreadable takeover lease must protect the browser.
      return true;
    }
  }

  private async closeRecord(record: LiveBrowserSession<TBrowser>): Promise<boolean> {
    let closed = true;
    try {
      await this.launcher.close(record.handle, record.browser);
    } catch (error) {
      closed = false;
      logger.warn('[BrowserRuntime] Failed to close a browser session', {
        sessionId: record.handle.sessionId,
        error: errorMessage(error),
      });
    }

    if (record.cloudProvider) {
      try {
        await record.cloudProvider.closeSession(record.handle.sessionId);
      } catch (error) {
        closed = false;
        logger.warn('[BrowserRuntime] Failed to close a cloud browser session', {
          sessionId: record.handle.sessionId,
          error: errorMessage(error),
        });
      }
    }

    return closed;
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new BrowserRuntimeError(
        'BROWSER_RUNTIME_DISPOSED',
        'The browser runtime has been disposed and cannot start new sessions.',
      );
    }
  }

  private async withLaunchLock<T>(operation: () => Promise<T>): Promise<T> {
    const previous = this.launchQueue;
    let releaseQueue: () => void = () => {};
    this.launchQueue = new Promise<void>((resolve) => {
      releaseQueue = resolve;
    });
    await previous;
    try {
      return await operation();
    } finally {
      releaseQueue();
    }
  }
}

function copyConfig(config: BrowserRuntimeConfig): BrowserRuntimeConfig {
  return { ...config, spareSessionIds: [...config.spareSessionIds] };
}

function toHandle<TBrowser>(record: LiveBrowserSession<TBrowser>): BrowserSessionHandle {
  return { ...record.handle, lastUsedAt: record.lastUsedAt };
}

function uniqueSessionIds(decisions: readonly { readonly sessionIds: readonly string[] }[]): string[] {
  return [...new Set(decisions.flatMap((decision) => decision.sessionIds))];
}

function samePath(left: string, right: string): boolean {
  const normalize = (value: string): string => {
    const resolved = path.resolve(value);
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  };
  return normalize(left) === normalize(right);
}

function normalizeProfileDirectory(value: string | undefined, errors: string[]): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > MAX_PROFILE_PATH_LENGTH) {
    errors.push(`profileDirectory must be at most ${MAX_PROFILE_PATH_LENGTH} characters.`);
    return undefined;
  }
  if (trimmed.includes('\0')) {
    errors.push('profileDirectory must not contain null bytes.');
    return undefined;
  }
  const resolved = path.resolve(trimmed);
  if (resolved === path.parse(resolved).root) {
    errors.push('profileDirectory must not be a filesystem root.');
    return undefined;
  }
  return resolved;
}

function normalizeLocale(value: string | undefined, errors: string[]): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > 35 || !LOCALE_PATTERN.test(trimmed)) {
    errors.push('locale must be a BCP-47 language tag such as "en" or "pt".');
    return undefined;
  }
  return trimmed;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
