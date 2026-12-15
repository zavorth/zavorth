import { rendererLogger } from '../logging/rendererLogger.js';
import {
  IPC_CHANNELS,
  CRON_IPC_CHANNELS,
  type TerminalStartPayload,
  type TerminalStartResult,
  type TerminalWritePayload,
  type TerminalResizePayload,
  type TerminalClosePayload,
  type OpenInTerminalRequest,
  type OpenInTerminalResult,
  type SavedSessionRecord,
  type SessionSavePayload,
  type SessionDeletePayload,
  type SessionUpdateMetaPayload,
  type GatewaySessionCreatePayload,
  type GatewaySessionSummary,
  type MarketplaceItemPayload,
  type MarketplaceTogglePayload,
  type MarketplaceAddCustomPayload,
  type MarketplaceOperationResult,
  type MarketplaceToolPermissionPayload,
  type MarketplaceToolPermissionsMap,
  type HarnessProviderSummary,
  type HarnessProviderSavePayload,
  type HarnessProviderTestResult,
  type CronJob,
  type CronJobCreatePayload,
  type CronJobUpdates,
  type CronDeliveryTarget,
  type CronBudgetOverview,
  type DevServerCandidate,
  type DevServerListPayload,
  type WorkspaceReadFilePayload,
  type ReadFileResult,
  type WorkspaceWriteFilePayload,
  type WriteFileResult,
  type WorkspaceSearchContentPayload,
  type WorkspaceSearchMatch,
  type WorkspaceGitOpPayload,
  type WorkspaceGitOpResult,
  type StudioRollbackPayload,
  type StudioRollbackResult,
  type WindowMaterial,
  type DesktopNotificationPayload,
  type WindowActiveTasksPayload,
  type ShellOpenPathResult,
  type FaviconResolveResult,
  type BrowserReaderResult,
} from '../contracts/IpcContracts.js';

/** Raised when renderer code invokes an Electron IPC operation outside Electron. */
export class BridgeUnavailableError extends Error {
  readonly code = 'BRIDGE_UNAVAILABLE' as const;
  readonly channel: string;
  readonly operation: string;

  constructor(channel: string, operation?: string) {
    super(
      operation
        ? `Desktop IPC bridge unavailable for ${operation} (${channel})`
        : `Desktop IPC bridge unavailable for channel: ${channel}`,
    );
    this.name = 'BridgeUnavailableError';
    this.channel = channel;
    this.operation = operation ?? channel;
  }
}

type DesktopPreloadApi = NonNullable<Window['zavorthDesktop']>;
type RawIpcListener = (...args: unknown[]) => void;

export interface DesktopBridge {
  readonly isElectron: boolean;
  readonly platform: string;
  readonly ipcInvoke: <TResult = unknown, TPayload = unknown>(
    channel: string,
    payload?: TPayload,
  ) => Promise<TResult>;
  readonly ipcSend: <TPayload = unknown>(channel: string, payload?: TPayload) => Promise<void>;
  readonly ipcOn: <TPayload = unknown>(
    channel: string,
    callback: (payload: TPayload) => void,
  ) => () => void;
  readonly ipcOff: <TPayload = unknown>(
    channel: string,
    callback: (payload: TPayload) => void,
  ) => void;

  readonly sendIpc: <TResult = unknown, TPayload = unknown>(
    channel: string,
    payload?: TPayload,
  ) => Promise<TResult>;
  readonly onIpc: <TPayload = unknown>(
    channel: string,
    callback: (payload: TPayload) => void,
  ) => () => void;

  // Terminal API
  readonly terminalStart: (payload?: TerminalStartPayload) => Promise<TerminalStartResult>;
  readonly terminalWrite: (payload: TerminalWritePayload) => Promise<void>;
  readonly terminalResize: (payload: TerminalResizePayload) => Promise<void>;
  readonly terminalClose: (payload: TerminalClosePayload) => Promise<void>;
  readonly terminalAttach: (sessionId: string) => Promise<void>;
  readonly openInTerminal: (request: OpenInTerminalRequest) => Promise<OpenInTerminalResult>;
  readonly petOverlayOpen: (request: unknown) => Promise<{ ok: boolean; bounds?: { x: number; y: number; width: number; height: number } }>;
  readonly onTerminalData: (sessionId: string, callback: (data: string) => void) => () => void;
  readonly onTerminalExit: (sessionId: string, callback: (exitCode: number) => void) => () => void;

  // Workspace OS & Git API
  readonly readWorkspaceFile: (payload: WorkspaceReadFilePayload) => Promise<ReadFileResult>;
  readonly workspaceWriteFile: (payload: WorkspaceWriteFilePayload) => Promise<WriteFileResult>;
  readonly searchWorkspaceContent: (
    payload: WorkspaceSearchContentPayload,
  ) => Promise<readonly WorkspaceSearchMatch[]>;
  readonly devServerList: (payload?: DevServerListPayload) => Promise<readonly DevServerCandidate[]>;
  readonly workspaceGitOp: (payload: WorkspaceGitOpPayload) => Promise<WorkspaceGitOpResult>;
  readonly studioRollback: (payload: StudioRollbackPayload) => Promise<StudioRollbackResult>;

  // Session SQLite API
  readonly sessionListAll: () => Promise<readonly SavedSessionRecord[]>;
  readonly sessionSave: (session: SavedSessionRecord) => Promise<{ success: boolean }>;
  readonly sessionDelete: (sessionId: string) => Promise<{ success: boolean }>;
  readonly sessionUpdateMeta: (payload: SessionUpdateMetaPayload) => Promise<{ success: boolean }>;

  // Gateway session API
  readonly sessionGatewayList: () => Promise<readonly GatewaySessionSummary[]>;
  readonly sessionGatewayCreate: (
    payload: GatewaySessionCreatePayload,
  ) => Promise<{ key: string }>;

  // Marketplace API
  readonly marketplaceListPlugins: () => Promise<readonly MarketplaceItemPayload[]>;
  readonly marketplaceTogglePlugin: (
    payload: MarketplaceTogglePayload,
  ) => Promise<MarketplaceOperationResult>;
  readonly marketplaceListSkills: () => Promise<readonly MarketplaceItemPayload[]>;
  readonly marketplaceToggleSkill: (
    payload: MarketplaceTogglePayload,
  ) => Promise<MarketplaceOperationResult>;
  readonly marketplaceAddCustom: (
    payload: MarketplaceAddCustomPayload,
  ) => Promise<MarketplaceOperationResult>;
  readonly marketplaceListToolPermissions: () => Promise<MarketplaceToolPermissionsMap>;
  readonly marketplaceSetToolPermission: (
    payload: MarketplaceToolPermissionPayload,
  ) => Promise<MarketplaceOperationResult>;

  // Providers Harness API
  readonly providersSync: () => Promise<readonly HarnessProviderSummary[]>;
  readonly providersSave: (
    payload: HarnessProviderSavePayload,
  ) => Promise<MarketplaceOperationResult>;
  readonly providersDelete: (id: string) => Promise<MarketplaceOperationResult>;
  readonly providersTest: (payload: {
    id: string;
    baseUrl?: string;
    apiKey?: string;
    defaultModel?: string;
  }) => Promise<HarnessProviderTestResult>;

  // Cron API
  readonly cronListJobs: () => Promise<readonly CronJob[]>;
  readonly cronGetJob: (jobId: string) => Promise<CronJob>;
  readonly cronCreateJob: (payload: CronJobCreatePayload) => Promise<CronJob>;
  readonly cronUpdateJob: (jobId: string, updates: CronJobUpdates) => Promise<CronJob>;
  readonly cronPauseJob: (jobId: string) => Promise<CronJob>;
  readonly cronResumeJob: (jobId: string) => Promise<CronJob>;
  readonly cronTriggerJob: (jobId: string) => Promise<CronJob>;
  readonly cronDeleteJob: (jobId: string) => Promise<{ ok: boolean }>;
  readonly cronDeliveryTargets: () => Promise<readonly CronDeliveryTarget[]>;
  readonly cronBudget: () => Promise<CronBudgetOverview>;

  // Native Desktop Finish API
  readonly setWindowMaterial: (material: WindowMaterial) => Promise<void>;
  readonly showDesktopNotification: (payload: DesktopNotificationPayload) => Promise<void>;
  readonly syncCloseGuard: (payload: WindowActiveTasksPayload) => Promise<void>;
  readonly openFileExternal: (filePath: string) => Promise<ShellOpenPathResult>;
  readonly openExternalUrl: (url: string) => Promise<ShellOpenPathResult>;
  readonly resolveFavicon: (urlOrOrigin: string) => Promise<FaviconResolveResult>;
  readonly fetchBrowserReader: (url: string) => Promise<BrowserReaderResult>;
  readonly saveSessionAttachment: (payload: {
    readonly sessionId?: string;
    readonly filename: string;
    readonly content: string;
  }) => Promise<{ readonly ok: boolean; readonly filePath?: string; readonly error?: string }>;
  readonly convertOfficeToPdf: (filePath: string) => Promise<{
    readonly ok: boolean;
    readonly pdfBase64?: string;
    readonly engine?: 'libreoffice';
    readonly cached?: boolean;
    readonly reason?: string;
  }>;
  readonly getLoginItem: () => Promise<{ readonly openAtLogin: boolean }>;
  readonly setLoginItem: (openAtLogin: boolean) => Promise<{ readonly openAtLogin: boolean }>;
  readonly getKeepAwake: () => Promise<{ readonly active: boolean }>;
  readonly setKeepAwake: (enabled: boolean) => Promise<{ readonly active: boolean }>;
  readonly setWindowIndicator: (payload: {
    readonly badgeCount?: number;
    readonly progress?: number;
  }) => Promise<void>;
}

function getPreloadApi(): DesktopPreloadApi | null {
  if (typeof window === 'undefined') {
    return null;
  }
  return window.zavorthDesktop ?? null;
}

class SovereignDesktopBridge implements DesktopBridge {
  readonly #channelListeners = new Map<string, Map<object, Set<RawIpcListener>>>();
  #wakeLockSentinel: WakeLockSentinel | null = null;
  #indicatorBaseTitle: string | null = null;

  get isElectron(): boolean {
    return getPreloadApi() !== null;
  }

  get platform(): string {
    return getPreloadApi()?.platform ?? 'web';
  }

  #requirePreloadApi(channel: string, operation?: string): DesktopPreloadApi {
    const api = getPreloadApi();
    if (!api) {
      throw new BridgeUnavailableError(channel, operation);
    }
    return api;
  }

  #trackWrapper(channel: string, callback: object, wrapper: RawIpcListener): void {
    let byCallback = this.#channelListeners.get(channel);
    if (!byCallback) {
      byCallback = new Map();
      this.#channelListeners.set(channel, byCallback);
    }
    let wrappers = byCallback.get(callback);
    if (!wrappers) {
      wrappers = new Set();
      byCallback.set(callback, wrappers);
    }
    wrappers.add(wrapper);
  }

  #untrackWrapper(channel: string, callback: object, wrapper: RawIpcListener): void {
    const byCallback = this.#channelListeners.get(channel);
    const wrappers = byCallback?.get(callback);
    if (!wrappers) return;
    wrappers.delete(wrapper);
    if (wrappers.size === 0) {
      byCallback?.delete(callback);
    }
    if (byCallback && byCallback.size === 0) {
      this.#channelListeners.delete(channel);
    }
  }

  async ipcInvoke<TResult = unknown, TPayload = unknown>(
    channel: string,
    payload?: TPayload,
  ): Promise<TResult> {
    const api = this.#requirePreloadApi(channel, 'ipcInvoke');
    if (typeof api.ipcInvoke !== 'function') {
      throw new BridgeUnavailableError(channel, 'ipcInvoke');
    }
    const result = await api.ipcInvoke(channel, payload);
    return result as TResult;
  }

  async ipcSend<TPayload = unknown>(channel: string, payload?: TPayload): Promise<void> {
    const api = this.#requirePreloadApi(channel, 'ipcSend');
    if (typeof api.ipcSend !== 'function') {
      throw new BridgeUnavailableError(channel, 'ipcSend');
    }
    if (payload === undefined) {
      await api.ipcSend(channel);
      return;
    }
    await api.ipcSend(channel, payload);
  }

  ipcOn<TPayload = unknown>(
    channel: string,
    callback: (payload: TPayload) => void,
  ): () => void {
    const api = getPreloadApi();
    if (!api || typeof api.ipcOn !== 'function') {
      return () => {};
    }
    const wrapper: RawIpcListener = (data: unknown) => {
      callback(data as TPayload);
    };
    this.#trackWrapper(channel, callback, wrapper);
    const unsubscribe = api.ipcOn(channel, wrapper);
    return () => {
      unsubscribe();
      this.#untrackWrapper(channel, callback, wrapper);
    };
  }

  ipcOff<TPayload = unknown>(
    channel: string,
    callback: (payload: TPayload) => void,
  ): void {
    const api = getPreloadApi();
    const byCallback = this.#channelListeners.get(channel);
    const wrappers = byCallback?.get(callback);
    if (!wrappers) {
      if (api && typeof api.ipcOff === 'function') {
        api.ipcOff(channel, callback as unknown as RawIpcListener);
      }
      return;
    }
    for (const wrapper of [...wrappers]) {
      if (api && typeof api.ipcOff === 'function') {
        api.ipcOff(channel, wrapper);
      }
      this.#untrackWrapper(channel, callback, wrapper);
    }
  }

  async sendIpc<TResult = unknown, TPayload = unknown>(
    channel: string,
    payload?: TPayload,
  ): Promise<TResult> {
    return this.ipcInvoke<TResult, TPayload>(channel, payload);
  }

  onIpc<TPayload = unknown>(
    channel: string,
    callback: (payload: TPayload) => void,
  ): () => void {
    return this.ipcOn<TPayload>(channel, callback);
  }

  // Terminal Methods
  async terminalStart(payload?: TerminalStartPayload): Promise<TerminalStartResult> {
    return this.ipcInvoke<TerminalStartResult, TerminalStartPayload>(
      IPC_CHANNELS.TERMINAL_START,
      payload,
    );
  }

  async terminalWrite(payload: TerminalWritePayload): Promise<void> {
    await this.ipcInvoke<void, TerminalWritePayload>(IPC_CHANNELS.TERMINAL_WRITE, payload);
  }

  async terminalResize(payload: TerminalResizePayload): Promise<void> {
    await this.ipcInvoke<void, TerminalResizePayload>(IPC_CHANNELS.TERMINAL_RESIZE, payload);
  }

  async terminalClose(payload: TerminalClosePayload): Promise<void> {
    await this.ipcInvoke<void, TerminalClosePayload>(IPC_CHANNELS.TERMINAL_CLOSE, payload);
  }

  /** Flush output the PTY produced before this renderer subscribed. */
  async terminalAttach(sessionId: string): Promise<void> {
    await this.ipcInvoke<void, { readonly sessionId: string }>(IPC_CHANNELS.TERMINAL_ATTACH, { sessionId });
  }

  /** Open a session in the user's own terminal emulator (external TUI). */
  async openInTerminal(request: OpenInTerminalRequest): Promise<OpenInTerminalResult> {
    return this.ipcInvoke<OpenInTerminalResult, OpenInTerminalRequest>(IPC_CHANNELS.OPEN_IN_TERMINAL, request);
  }

  /** Open (or raise) the pet overlay surface. */
  async petOverlayOpen(
    request: unknown,
  ): Promise<{ ok: boolean; bounds?: { x: number; y: number; width: number; height: number } }> {
    return this.ipcInvoke(IPC_CHANNELS.PET_OVERLAY_OPEN, request) as Promise<{
      ok: boolean;
      bounds?: { x: number; y: number; width: number; height: number };
    }>;
  }

  onTerminalData(sessionId: string, callback: (data: string) => void): () => void {
    return this.ipcOn<string>(`zavorth:terminal:data:${sessionId}`, callback);
  }

  onTerminalExit(sessionId: string, callback: (exitCode: number) => void): () => void {
    return this.ipcOn<number>(`zavorth:terminal:exit:${sessionId}`, callback);
  }

  // Workspace OS & Git Methods
  async readWorkspaceFile(payload: WorkspaceReadFilePayload): Promise<ReadFileResult> {
    const result = await this.ipcInvoke<ReadFileResult | null, WorkspaceReadFilePayload>(
      IPC_CHANNELS.WORKSPACE_READ_FILE,
      payload,
    );
    if (!result) {
      throw new Error(`Unable to read workspace file: ${payload.filePath}`);
    }
    return result;
  }

  async workspaceWriteFile(payload: WorkspaceWriteFilePayload): Promise<WriteFileResult> {
    return this.ipcInvoke<WriteFileResult, WorkspaceWriteFilePayload>(
      IPC_CHANNELS.WORKSPACE_WRITE_FILE,
      payload,
    );
  }

  async searchWorkspaceContent(
    payload: WorkspaceSearchContentPayload,
  ): Promise<readonly WorkspaceSearchMatch[]> {
    const result = await this.ipcInvoke<
      readonly WorkspaceSearchMatch[],
      WorkspaceSearchContentPayload
    >(IPC_CHANNELS.WORKSPACE_SEARCH_CONTENT, payload);
    return Array.isArray(result) ? result : [];
  }

  async devServerList(payload?: DevServerListPayload): Promise<readonly DevServerCandidate[]> {
    if (!this.isElectron) return [];
    const result = await this.ipcInvoke<readonly DevServerCandidate[], DevServerListPayload>(
      IPC_CHANNELS.DEVSERVER_LIST,
      payload,
    );
    return Array.isArray(result) ? result : [];
  }

  async workspaceGitOp(payload: WorkspaceGitOpPayload): Promise<WorkspaceGitOpResult> {
    return this.ipcInvoke<WorkspaceGitOpResult, WorkspaceGitOpPayload>(
      IPC_CHANNELS.WORKSPACE_GIT_OP,
      payload,
    );
  }

  async studioRollback(payload: StudioRollbackPayload): Promise<StudioRollbackResult> {
    return this.ipcInvoke<StudioRollbackResult, StudioRollbackPayload>(
      IPC_CHANNELS.STUDIO_ROLLBACK,
      payload,
    );
  }

  // Session SQLite Methods
  async sessionListAll(): Promise<readonly SavedSessionRecord[]> {
    if (!this.isElectron) return [];
    const result = await this.ipcInvoke<readonly SavedSessionRecord[]>(IPC_CHANNELS.SESSION_LIST_ALL);
    return Array.isArray(result) ? result : [];
  }

  async sessionSave(session: SavedSessionRecord): Promise<{ success: boolean }> {
    const result = await this.ipcInvoke<{ success: boolean }, SessionSavePayload>(
      IPC_CHANNELS.SESSION_SAVE,
      { session },
    );
    return result ?? { success: false };
  }

  async sessionDelete(sessionId: string): Promise<{ success: boolean }> {
    const result = await this.ipcInvoke<{ success: boolean }, SessionDeletePayload>(
      IPC_CHANNELS.SESSION_DELETE,
      { sessionId },
    );
    return result ?? { success: false };
  }

  async sessionUpdateMeta(payload: SessionUpdateMetaPayload): Promise<{ success: boolean }> {
    const result = await this.ipcInvoke<{ success: boolean }, SessionUpdateMetaPayload>(
      IPC_CHANNELS.SESSION_UPDATE_META,
      payload,
    );
    return result ?? { success: false };
  }

  // Gateway Session Methods
  async sessionGatewayList(): Promise<readonly GatewaySessionSummary[]> {
    if (!this.isElectron) return [];
    const result = await this.ipcInvoke<readonly GatewaySessionSummary[]>(
      IPC_CHANNELS.SESSION_GATEWAY_LIST,
    );
    return Array.isArray(result) ? result : [];
  }

  async sessionGatewayCreate(payload: GatewaySessionCreatePayload): Promise<{ key: string }> {
    const result = await this.ipcInvoke<{ key: string }, GatewaySessionCreatePayload>(
      IPC_CHANNELS.SESSION_GATEWAY_CREATE,
      payload,
    );
    if (!result?.key) {
      throw new Error('Failed to create gateway session');
    }
    return result;
  }

  // Marketplace API Implementation
  async marketplaceListPlugins(): Promise<readonly MarketplaceItemPayload[]> {
    if (!this.isElectron) return [];
    const result = await this.ipcInvoke<readonly MarketplaceItemPayload[]>(
      IPC_CHANNELS.MARKETPLACE_LIST_PLUGINS,
    );
    return Array.isArray(result) ? result : [];
  }

  async marketplaceTogglePlugin(
    payload: MarketplaceTogglePayload,
  ): Promise<MarketplaceOperationResult> {
    const result = await this.ipcInvoke<MarketplaceOperationResult, MarketplaceTogglePayload>(
      IPC_CHANNELS.MARKETPLACE_TOGGLE_PLUGIN,
      payload,
    );
    return result ?? { success: false, error: 'IPC call failed' };
  }

  async marketplaceListSkills(): Promise<readonly MarketplaceItemPayload[]> {
    if (!this.isElectron) return [];
    const result = await this.ipcInvoke<readonly MarketplaceItemPayload[]>(
      IPC_CHANNELS.MARKETPLACE_LIST_SKILLS,
    );
    return Array.isArray(result) ? result : [];
  }

  async marketplaceToggleSkill(
    payload: MarketplaceTogglePayload,
  ): Promise<MarketplaceOperationResult> {
    const result = await this.ipcInvoke<MarketplaceOperationResult, MarketplaceTogglePayload>(
      IPC_CHANNELS.MARKETPLACE_TOGGLE_SKILL,
      payload,
    );
    return result ?? { success: false, error: 'IPC call failed' };
  }

  async marketplaceAddCustom(
    payload: MarketplaceAddCustomPayload,
  ): Promise<MarketplaceOperationResult> {
    const result = await this.ipcInvoke<MarketplaceOperationResult, MarketplaceAddCustomPayload>(
      IPC_CHANNELS.MARKETPLACE_ADD_CUSTOM,
      payload,
    );
    return result ?? { success: false, error: 'IPC call failed' };
  }

  async marketplaceListToolPermissions(): Promise<MarketplaceToolPermissionsMap> {
    if (!this.isElectron) return {};
    const result = await this.ipcInvoke<MarketplaceToolPermissionsMap>(
      IPC_CHANNELS.MARKETPLACE_LIST_TOOL_PERMISSIONS,
    );
    return result ?? {};
  }

  async marketplaceSetToolPermission(
    payload: MarketplaceToolPermissionPayload,
  ): Promise<MarketplaceOperationResult> {
    const result = await this.ipcInvoke<MarketplaceOperationResult, MarketplaceToolPermissionPayload>(
      IPC_CHANNELS.MARKETPLACE_SET_TOOL_PERMISSION,
      payload,
    );
    return result ?? { success: false, error: 'IPC call failed' };
  }

  async providersSync(): Promise<readonly HarnessProviderSummary[]> {
    if (!this.isElectron) return [];
    const result = await this.ipcInvoke<readonly HarnessProviderSummary[]>(IPC_CHANNELS.PROVIDERS_SYNC);
    return Array.isArray(result) ? result : [];
  }

  async providersSave(payload: HarnessProviderSavePayload): Promise<MarketplaceOperationResult> {
    const result = await this.ipcInvoke<MarketplaceOperationResult, HarnessProviderSavePayload>(
      IPC_CHANNELS.PROVIDERS_SAVE,
      payload,
    );
    return result ?? { success: false, error: 'IPC call failed' };
  }

  async providersDelete(id: string): Promise<MarketplaceOperationResult> {
    const result = await this.ipcInvoke<MarketplaceOperationResult, { id: string }>(
      IPC_CHANNELS.PROVIDERS_DELETE,
      { id },
    );
    return result ?? { success: false, error: 'IPC call failed' };
  }

  async providersTest(payload: {
    id: string;
    baseUrl?: string;
    apiKey?: string;
    defaultModel?: string;
  }): Promise<HarnessProviderTestResult> {
    const result = await this.ipcInvoke<HarnessProviderTestResult, typeof payload>(
      IPC_CHANNELS.PROVIDERS_TEST,
      payload,
    );
    return result ?? { ok: false, error: 'IPC call failed' };
  }

  private readRuntimeEnv(name: string): string {
    const globalEnv = globalThis as unknown as {
      __ZAVORTH_ENV__?: Record<string, string | undefined>;
      window?: {
        __ZAVORTH_ENV__?: Record<string, string | undefined>;
        __ZAVORTH_SESSION_TOKEN__?: string;
      };
    };
    const fromWindow = typeof window !== 'undefined' ? globalEnv.window?.__ZAVORTH_ENV__?.[name] : undefined;
    const fromGlobal = globalEnv.__ZAVORTH_ENV__?.[name];
    const fromProcess = typeof process !== 'undefined' ? process.env?.[name] : undefined;
    return String(fromWindow ?? fromGlobal ?? fromProcess ?? '').trim();
  }

  // Cron API Implementation
  private async gatewayHttpFallback<T>(endpointPath: string, init?: RequestInit): Promise<T | null> {
    if (this.isElectron || typeof fetch === 'undefined') return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 750);
    try {
      const wsOrHttp = this.readRuntimeEnv('VITE_ZAVORTH_GATEWAY_URL');
      const base = wsOrHttp ? new URL(wsOrHttp.replace(/^ws/, 'http')).origin : 'http://127.0.0.1:20128';
      const w = typeof window !== 'undefined'
        ? (window as unknown as { __ZAVORTH_SESSION_TOKEN__?: string })
        : undefined;
      const token = String(
        w?.__ZAVORTH_SESSION_TOKEN__ || this.readRuntimeEnv('VITE_ZAVORTH_GATEWAY_TOKEN'),
      ).trim();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch(`${base}${endpointPath}`, {
        ...init,
        signal: controller.signal,
        headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) },
      });
      if (!res.ok) return null;
      return (await res.json()) as T;
    } catch (error: unknown) {
      rendererLogger.warn(`[DesktopBridge] Browser gateway fallback failed for ${endpointPath}:`, error);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async cronListJobs(): Promise<readonly CronJob[]> {
    if (this.isElectron) {
      const result = await this.ipcInvoke<readonly CronJob[]>(CRON_IPC_CHANNELS.LIST);
      return Array.isArray(result) ? result : [];
    }
    return (await this.gatewayHttpFallback<readonly CronJob[]>('/api/cron/jobs')) || [];
  }

  async cronGetJob(jobId: string): Promise<CronJob> {
    if (this.isElectron) {
      const result = await this.ipcInvoke<CronJob, { jobId: string }>(CRON_IPC_CHANNELS.GET, { jobId });
      if (!result) throw new Error(`Cron job not found: ${jobId}`);
      return result;
    }
    const fallback = await this.gatewayHttpFallback<CronJob>(`/api/cron/jobs/${encodeURIComponent(jobId)}`);
    if (!fallback) throw new BridgeUnavailableError(CRON_IPC_CHANNELS.GET, 'cronGetJob');
    return fallback;
  }

  async cronCreateJob(payload: CronJobCreatePayload): Promise<CronJob> {
    if (this.isElectron) {
      const result = await this.ipcInvoke<CronJob, CronJobCreatePayload>(
        CRON_IPC_CHANNELS.CREATE,
        payload,
      );
      if (!result) throw new Error('Failed to create cron job');
      return result;
    }
    const fallback = await this.gatewayHttpFallback<CronJob>('/api/cron/jobs', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!fallback) throw new BridgeUnavailableError(CRON_IPC_CHANNELS.CREATE, 'cronCreateJob');
    return fallback;
  }

  async cronUpdateJob(jobId: string, updates: CronJobUpdates): Promise<CronJob> {
    if (this.isElectron) {
      const result = await this.ipcInvoke<CronJob, { jobId: string; updates: CronJobUpdates }>(
        CRON_IPC_CHANNELS.UPDATE,
        { jobId, updates },
      );
      if (!result) throw new Error(`Failed to update cron job: ${jobId}`);
      return result;
    }
    const fallback = await this.gatewayHttpFallback<CronJob>(
      `/api/cron/jobs/${encodeURIComponent(jobId)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ updates }),
      },
    );
    if (!fallback) throw new BridgeUnavailableError(CRON_IPC_CHANNELS.UPDATE, 'cronUpdateJob');
    return fallback;
  }

  async cronPauseJob(jobId: string): Promise<CronJob> {
    if (this.isElectron) {
      const result = await this.ipcInvoke<CronJob, { jobId: string }>(CRON_IPC_CHANNELS.PAUSE, {
        jobId,
      });
      if (!result) throw new Error(`Failed to pause cron job: ${jobId}`);
      return result;
    }
    const fallback = await this.gatewayHttpFallback<CronJob>(
      `/api/cron/jobs/${encodeURIComponent(jobId)}/pause`,
      { method: 'POST' },
    );
    if (!fallback) throw new BridgeUnavailableError(CRON_IPC_CHANNELS.PAUSE, 'cronPauseJob');
    return fallback;
  }

  async cronResumeJob(jobId: string): Promise<CronJob> {
    if (this.isElectron) {
      const result = await this.ipcInvoke<CronJob, { jobId: string }>(CRON_IPC_CHANNELS.RESUME, {
        jobId,
      });
      if (!result) throw new Error(`Failed to resume cron job: ${jobId}`);
      return result;
    }
    const fallback = await this.gatewayHttpFallback<CronJob>(
      `/api/cron/jobs/${encodeURIComponent(jobId)}/resume`,
      { method: 'POST' },
    );
    if (!fallback) throw new BridgeUnavailableError(CRON_IPC_CHANNELS.RESUME, 'cronResumeJob');
    return fallback;
  }

  async cronTriggerJob(jobId: string): Promise<CronJob> {
    if (this.isElectron) {
      const result = await this.ipcInvoke<CronJob, { jobId: string }>(CRON_IPC_CHANNELS.TRIGGER, {
        jobId,
      });
      if (!result) throw new Error(`Failed to trigger cron job: ${jobId}`);
      return result;
    }
    const fallback = await this.gatewayHttpFallback<CronJob>(
      `/api/cron/jobs/${encodeURIComponent(jobId)}/trigger`,
      { method: 'POST' },
    );
    if (!fallback) throw new BridgeUnavailableError(CRON_IPC_CHANNELS.TRIGGER, 'cronTriggerJob');
    return fallback;
  }

  async cronDeleteJob(jobId: string): Promise<{ ok: boolean }> {
    if (this.isElectron) {
      const result = await this.ipcInvoke<{ ok: boolean }, { jobId: string }>(
        CRON_IPC_CHANNELS.DELETE,
        { jobId },
      );
      return result ?? { ok: false };
    }
    const fallback = await this.gatewayHttpFallback<{ ok: boolean }>(
      `/api/cron/jobs/${encodeURIComponent(jobId)}`,
      { method: 'DELETE' },
    );
    if (!fallback) throw new BridgeUnavailableError(CRON_IPC_CHANNELS.DELETE, 'cronDeleteJob');
    return fallback;
  }

  async cronDeliveryTargets(): Promise<readonly CronDeliveryTarget[]> {
    if (this.isElectron) {
      const result = await this.ipcInvoke<readonly CronDeliveryTarget[]>(
        CRON_IPC_CHANNELS.DELIVERY_TARGETS,
      );
      return Array.isArray(result) ? result : [];
    }
    const res = await this.gatewayHttpFallback<{ targets: CronDeliveryTarget[] }>(
      '/api/cron/delivery-targets',
    );
    return res?.targets || [];
  }

  async cronBudget(): Promise<CronBudgetOverview> {
    if (this.isElectron) {
      const result = await this.ipcInvoke<CronBudgetOverview>(CRON_IPC_CHANNELS.BUDGET);
      if (!result) {
        throw new Error('Failed to read cron budget');
      }
      return result;
    }
    const fallback = await this.gatewayHttpFallback<CronBudgetOverview>('/api/cron/budget');
    if (!fallback) throw new BridgeUnavailableError(CRON_IPC_CHANNELS.BUDGET, 'cronBudget');
    return fallback;
  }

  async setWindowMaterial(material: WindowMaterial): Promise<void> {
    if (!this.isElectron) return;
    await this.ipcInvoke<void, WindowMaterial>(IPC_CHANNELS.WINDOW_SET_MATERIAL, material);
  }

  async showDesktopNotification(payload: DesktopNotificationPayload): Promise<void> {
    if (this.isElectron) {
      await this.ipcInvoke<void, DesktopNotificationPayload>(IPC_CHANNELS.NOTIFY_SHOW, payload);
      return;
    }
    // Browser equivalent: the Notification API (permission-gated by design).
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const permission = Notification.permission === 'default'
        ? await Notification.requestPermission()
        : Notification.permission;
      if (permission === 'granted') {
        new Notification(payload.title, { body: payload.body });
      }
    } catch (error) {
      rendererLogger.debug('Browser notification unavailable', error);
    }
  }

  async syncCloseGuard(payload: WindowActiveTasksPayload): Promise<void> {
    if (!this.isElectron) return;
    await this.ipcInvoke<void, WindowActiveTasksPayload>(
      IPC_CHANNELS.WINDOW_SET_ACTIVE_TASKS,
      payload,
    );
  }

  async openFileExternal(filePath: string): Promise<ShellOpenPathResult> {
    const trimmed = String(filePath ?? '').trim();
    if (!trimmed) {
      return { ok: false, error: 'Missing file path' };
    }
    if (this.isElectron) {
      const result = await this.ipcInvoke<ShellOpenPathResult, { path: string }>(
        IPC_CHANNELS.SHELL_OPEN_PATH,
        { path: trimmed },
      );
      return result ?? { ok: false, error: 'IPC call failed' };
    }
    return { ok: false, error: 'External file open requires the desktop runtime' };
  }

  async openExternalUrl(url: string): Promise<ShellOpenPathResult> {
    let parsed: URL;
    try {
      parsed = new URL(String(url ?? '').trim());
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { ok: false, error: `Unsupported URL protocol: ${parsed.protocol}` };
      }
    } catch {
      return { ok: false, error: 'Invalid URL' };
    }

    if (this.isElectron) {
      const result = await this.ipcInvoke<ShellOpenPathResult, { url: string }>(
        IPC_CHANNELS.SHELL_OPEN_EXTERNAL,
        { url: parsed.toString() },
      );
      return result ?? { ok: false, error: 'IPC call failed' };
    }

    if (typeof window !== 'undefined') {
      window.open(parsed.toString(), '_blank', 'noopener,noreferrer');
      return { ok: true };
    }
    return { ok: false, error: 'No window available' };
  }

  async resolveFavicon(urlOrOrigin: string): Promise<FaviconResolveResult> {
    let parsed: URL;
    try {
      parsed = new URL(String(urlOrOrigin ?? '').trim());
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { ok: false, origin: '', dataUrl: null };
      }
    } catch {
      return { ok: false, origin: '', dataUrl: null };
    }

    if (this.isElectron) {
      const result = await this.ipcInvoke<FaviconResolveResult, { url: string }>(
        IPC_CHANNELS.FAVICON_RESOLVE,
        { url: parsed.origin },
      );
      return result ?? { ok: false, origin: parsed.origin, dataUrl: null };
    }
    // Browser equivalent: fetch /favicon.ico same-origin style and inline it.
    // Cross-origin failures (CORS) degrade honestly to no favicon.
    try {
      const res = await fetch(`${parsed.origin}/favicon.ico`);
      if (!res.ok) return { ok: false, origin: parsed.origin, dataUrl: null };
      const blob = await res.blob();
      if (!blob.type.startsWith('image/')) return { ok: false, origin: parsed.origin, dataUrl: null };
      const dataUrl = await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
      return dataUrl
        ? { ok: true, origin: parsed.origin, dataUrl }
        : { ok: false, origin: parsed.origin, dataUrl: null };
    } catch {
      return { ok: false, origin: parsed.origin, dataUrl: null };
    }
  }

  async fetchBrowserReader(url: string): Promise<BrowserReaderResult> {
    const trimmed = String(url ?? '').trim();
    if (!trimmed) {
      return {
        ok: false,
        url: trimmed,
        finalUrl: trimmed,
        host: '',
        statusCode: 0,
        frameBlocked: false,
        title: 'Invalid URL',
        paragraphs: [],
        links: [],
        error: 'Empty URL',
      };
    }

    if (this.isElectron) {
      const result = await this.ipcInvoke<BrowserReaderResult, { url: string }>(
        IPC_CHANNELS.BROWSER_FETCH_READER,
        { url: trimmed },
      );
      if (result) return result;
    }

    if (typeof fetch === 'function') {
      try {
        const res = await fetch(`/api/browser/reader?url=${encodeURIComponent(trimmed)}`);
        if (res.ok) {
          return (await res.json()) as BrowserReaderResult;
        }
      } catch (err: unknown) {
        return {
          ok: false,
          url: trimmed,
          finalUrl: trimmed,
          host: '',
          statusCode: 0,
          frameBlocked: false,
          title: trimmed,
          paragraphs: [],
          links: [],
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }

    return {
      ok: false,
      url: trimmed,
      finalUrl: trimmed,
      host: '',
      statusCode: 0,
      frameBlocked: false,
      title: trimmed,
      paragraphs: [],
      links: [],
      error: 'Reader service unavailable',
    };
  }

  async saveSessionAttachment(payload: {
    readonly sessionId?: string;
    readonly filename: string;
    readonly content: string;
  }): Promise<{ readonly ok: boolean; readonly filePath?: string; readonly error?: string }> {
    if (!this.isElectron) {
      return { ok: false, error: 'Electron IPC unavailable' };
    }
    const result = await this.ipcInvoke<
      { ok: boolean; filePath?: string; error?: string },
      { sessionId?: string; filename: string; content: string }
    >(IPC_CHANNELS.ATTACHMENT_SAVE_SESSION_FILE, {
      sessionId: payload.sessionId,
      filename: payload.filename,
      content: payload.content,
    });
    return result ?? { ok: false, error: 'IPC call returned empty result' };
  }

  async convertOfficeToPdf(filePath: string): Promise<{
    readonly ok: boolean;
    readonly pdfBase64?: string;
    readonly engine?: 'libreoffice';
    readonly cached?: boolean;
    readonly reason?: string;
  }> {
    if (!this.isElectron || !filePath.trim()) {
      return { ok: false, reason: 'Electron IPC unavailable' };
    }
    const result = await this.ipcInvoke<
      { ok: boolean; pdfBase64?: string; engine?: 'libreoffice'; cached?: boolean; reason?: string },
      { filePath: string }
    >(IPC_CHANNELS.STUDIO_CONVERT_OFFICE_PDF, { filePath: filePath.trim() });
    return result ?? { ok: false, reason: 'IPC call returned empty result' };
  }

  async getLoginItem(): Promise<{ readonly openAtLogin: boolean }> {
    if (!this.isElectron) return { openAtLogin: false };
    try {
      const res = await this.ipcInvoke<{ openAtLogin: boolean }>(IPC_CHANNELS.SYSTEM_LOGIN_ITEM_GET);
      return { openAtLogin: Boolean(res?.openAtLogin) };
    } catch {
      return { openAtLogin: false };
    }
  }

  async setLoginItem(openAtLogin: boolean): Promise<{ readonly openAtLogin: boolean }> {
    if (!this.isElectron) return { openAtLogin: false };
    try {
      const res = await this.ipcInvoke<{ openAtLogin: boolean }, { openAtLogin: boolean }>(
        IPC_CHANNELS.SYSTEM_LOGIN_ITEM_SET,
        { openAtLogin },
      );
      return { openAtLogin: Boolean(res?.openAtLogin) };
    } catch {
      return { openAtLogin: false };
    }
  }

  async getKeepAwake(): Promise<{ readonly active: boolean }> {
    if (!this.isElectron) return { active: this.#wakeLockSentinel !== null };
    try {
      const res = await this.ipcInvoke<{ active: boolean }>(IPC_CHANNELS.SYSTEM_KEEP_AWAKE_STATUS);
      return { active: Boolean(res?.active) };
    } catch {
      return { active: false };
    }
  }

  async setKeepAwake(enabled: boolean): Promise<{ readonly active: boolean }> {
    if (!this.isElectron) {
      // Browser equivalent: the Wake Lock API keeps the screen awake while held.
      try {
        if (enabled) {
          if (!this.#wakeLockSentinel && 'wakeLock' in navigator) {
            this.#wakeLockSentinel = await navigator.wakeLock.request('screen');
          }
        } else {
          await this.#wakeLockSentinel?.release();
          this.#wakeLockSentinel = null;
        }
      } catch (error) {
        rendererLogger.debug('Browser wake lock unavailable', error);
        this.#wakeLockSentinel = null;
      }
      return { active: this.#wakeLockSentinel !== null };
    }
    try {
      const res = await this.ipcInvoke<{ active: boolean }, { enabled: boolean }>(
        IPC_CHANNELS.SYSTEM_KEEP_AWAKE_SET,
        { enabled },
      );
      return { active: Boolean(res?.active) };
    } catch {
      return { active: false };
    }
  }

  async setWindowIndicator(payload: {
    readonly badgeCount?: number;
    readonly progress?: number;
  }): Promise<void> {
    if (!this.isElectron) {
      // Browser equivalent: badge count in the document title (progress has
      // no browser surface and is intentionally dropped).
      if (typeof document !== 'undefined') {
        const base = this.#indicatorBaseTitle ?? (this.#indicatorBaseTitle = document.title.replace(/^\((\d+)\)\s*/, ''));
        const count = Math.max(0, Math.floor(payload.badgeCount ?? 0));
        document.title = count > 0 ? `(${count}) ${base}` : base;
      }
      return;
    }
    try {
      await this.ipcInvoke<{ ok: boolean }, { badgeCount?: number; progress?: number }>(
        IPC_CHANNELS.SYSTEM_WINDOW_INDICATOR_SET,
        payload,
      );
    } catch (error) { rendererLogger.debug('Ignore outside Electron window lifecycle', error); }
  }
}

export const desktopBridge: DesktopBridge = new SovereignDesktopBridge();
