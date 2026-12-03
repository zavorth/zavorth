import path from 'node:path';

/** Backends the shared browser runtime can own or attach to. */
export type BrowserBackendKind = 'managed' | 'system' | 'attached-cdp' | 'cloud';

/** Configured backend preference. `auto` selects managed, then system. */
export type BrowserBackendPreference = BrowserBackendKind | 'auto';

export type BrowserLaunchMode = 'headless' | 'headed';

export type BrowserProvisionAction = 'install' | 'repair';

export type BrowserChannel = 'chrome' | 'edge' | 'brave' | 'chromium';

/** Where a resolved browser came from. */
export type BrowserResolutionSource = 'configured' | 'managed' | 'system' | 'attached-cdp' | 'cloud';

export interface BrowserRuntimeConfig {
  readonly backend: BrowserBackendPreference;
  readonly executablePath?: string;
  readonly channel?: BrowserChannel;
  readonly launchMode: BrowserLaunchMode;
  readonly profileRoot: string;
  readonly cdpEndpoint?: string;
  readonly cloudProviderId?: string;
  readonly maxLiveBrowsers: number;
  readonly idleTimeoutMs: number;
  /** Free-memory threshold in MB; zero or undefined disables memory-pressure eviction. */
  readonly memoryPressureMb?: number;
  readonly spareSessionIds: readonly string[];
  /** Sessions used within this window are never evicted. */
  readonly recentGraceMs: number;
}

export interface BrowserExecutable {
  readonly backend: 'managed' | 'system';
  readonly executablePath: string;
  readonly version?: string;
}

export interface BrowserProbeResult {
  readonly managed: BrowserExecutable | null;
  readonly system: BrowserExecutable | null;
}

export interface BrowserProbePort {
  probe(options?: { readonly channel?: BrowserChannel }): Promise<BrowserProbeResult>;
}

export interface BrowserResolvedRuntime {
  readonly available: true;
  readonly backend: BrowserBackendKind;
  readonly source: BrowserResolutionSource;
  readonly executablePath?: string;
  readonly version?: string;
  readonly cdpEndpoint?: string;
  readonly cloudProviderId?: string;
}

export interface BrowserUnavailableRuntime {
  readonly available: false;
  readonly backend: BrowserBackendKind | null;
  readonly source: BrowserResolutionSource | null;
  readonly hint: string;
}

export type BrowserRuntimeResolution = BrowserResolvedRuntime | BrowserUnavailableRuntime;

export interface BrowserSessionRequest {
  readonly sessionId: string;
  /** Stable purpose key; each key owns an isolated profile directory. */
  readonly profileKey: string;
  readonly purpose: string;
  readonly launchMode?: BrowserLaunchMode;
  /**
   * Explicit isolated profile directory. Consumers with an existing governed
   * profile location (Meeting) pass it so logins survive the runtime migration.
   */
  readonly profileDirectory?: string;
  /** Locale hint for the browser context; the Meeting driver pins en. */
  readonly locale?: string;
}

export interface BrowserSessionHandle {
  readonly sessionId: string;
  readonly profileKey: string;
  readonly purpose: string;
  readonly backend: BrowserBackendKind;
  readonly profileDirectory: string;
  /** False for attached browsers, which remain owned by the external process. */
  readonly owned: boolean;
  readonly launchedAt: number;
  readonly lastUsedAt: number;
  readonly launchMode: BrowserLaunchMode;
}

export interface BrowserLaunchRequest extends BrowserSessionHandle {
  readonly executablePath?: string;
  readonly cdpEndpoint?: string;
  readonly locale?: string;
}

export interface BrowserLauncherPort<TBrowser = unknown> {
  launch(request: BrowserLaunchRequest): Promise<TBrowser>;
  close(handle: BrowserSessionHandle, browser: TBrowser): Promise<void>;
}

export interface BrowserProvisionResult {
  readonly action: BrowserProvisionAction;
  readonly changed: boolean;
  readonly success: boolean;
  readonly executablePath?: string;
  readonly message: string;
}

export interface BrowserProvisionerPort {
  provision(action: BrowserProvisionAction): Promise<BrowserProvisionResult>;
}

export interface BrowserCloudSession {
  readonly cdpEndpoint: string;
}

/** A remote browser provider that exposes a loopback-reachable CDP endpoint. */
export interface BrowserCloudProviderPort {
  readonly id: string;
  createSession(request: BrowserSessionRequest): Promise<BrowserCloudSession>;
  closeSession(sessionId: string): Promise<void>;
}

export interface BrowserRuntimeStatus {
  readonly backend: BrowserBackendKind | null;
  readonly source: BrowserResolutionSource | null;
  readonly available: boolean;
  readonly executablePath?: string;
  readonly version?: string;
  readonly hint?: string;
  readonly liveSessions: number;
  readonly maxLiveBrowsers: number;
}

/** Read/write surface used by the governed `browser` subsystem. */
export interface BrowserRuntimeControlPort {
  status(): Promise<BrowserRuntimeStatus>;
  provision(action: BrowserProvisionAction): Promise<BrowserProvisionResult>;
  configure(config: BrowserRuntimeConfig): void;
  getConfig(): BrowserRuntimeConfig;
  liveSessionCount(): number;
  lastStatus(): BrowserRuntimeStatus | null;
}

export interface BrowserRuntimeConfigStorePort {
  load(): BrowserRuntimeConfig;
  save(config: BrowserRuntimeConfig): void;
}

export function createDefaultBrowserRuntimeConfig(projectRoot = process.cwd()): BrowserRuntimeConfig {
  return {
    backend: 'auto',
    launchMode: 'headless',
    profileRoot: path.resolve(projectRoot, 'data', 'runtime', 'browser-profiles'),
    maxLiveBrowsers: 3,
    idleTimeoutMs: 10 * 60 * 1000,
    spareSessionIds: [],
    recentGraceMs: 30 * 1000,
  };
}

export class BrowserRuntimeError extends Error {
  public readonly code: string;
  public readonly hint?: string;

  constructor(code: string, message: string, hint?: string) {
    super(message);
    this.name = 'BrowserRuntimeError';
    this.code = code;
    if (hint) this.hint = hint;
  }
}

export class BrowserUnavailableError extends BrowserRuntimeError {
  constructor(message: string, hint?: string) {
    super('BROWSER_UNAVAILABLE', message, hint);
    this.name = 'BrowserUnavailableError';
  }
}

export class BrowserConfigurationError extends BrowserRuntimeError {
  constructor(message: string, errors: readonly string[]) {
    super('BROWSER_CONFIGURATION_INVALID', `${message}: ${errors.join('; ')}`);
    this.name = 'BrowserConfigurationError';
  }
}

export class BrowserSessionConflictError extends BrowserRuntimeError {
  constructor(sessionId: string, activeProfileKey: string, requestedProfileKey: string) {
    super(
      'BROWSER_SESSION_CONFLICT',
      `Session "${sessionId}" already owns the browser profile "${activeProfileKey}" and cannot switch to "${requestedProfileKey}" without releasing it.`,
    );
    this.name = 'BrowserSessionConflictError';
  }
}

export class BrowserCapacityError extends BrowserRuntimeError {
  constructor(maxLiveBrowsers: number) {
    super(
      'BROWSER_CAPACITY_EXHAUSTED',
      `The browser runtime already has ${maxLiveBrowsers} live sessions and none can be evicted safely.`,
      'Release a browser session or raise maxLiveBrowsers before launching another one.',
    );
    this.name = 'BrowserCapacityError';
  }
}
