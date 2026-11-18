import {
  IPC_CHANNELS,
  CRON_IPC_CHANNELS,
  type TerminalStartPayload,
  type TerminalStartResult,
  type TerminalWritePayload,
  type TerminalResizePayload,
  type TerminalClosePayload,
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
} from '../../../electron/bridge/IpcContracts.js';

export interface DesktopBridge {
  readonly isElectron: boolean;
  readonly platform: string;
  readonly sendIpc: <TResult = unknown, TPayload = unknown>(
    channel: string,
    payload?: TPayload
  ) => Promise<TResult>;
  readonly onIpc: <TPayload = unknown>(
    channel: string,
    callback: (payload: TPayload) => void
  ) => () => void;

  // Terminal API
  readonly terminalStart: (payload?: TerminalStartPayload) => Promise<TerminalStartResult>;
  readonly terminalWrite: (payload: TerminalWritePayload) => Promise<void>;
  readonly terminalResize: (payload: TerminalResizePayload) => Promise<void>;
  readonly terminalClose: (payload: TerminalClosePayload) => Promise<void>;
  readonly onTerminalData: (sessionId: string, callback: (data: string) => void) => () => void;
  readonly onTerminalExit: (sessionId: string, callback: (exitCode: number) => void) => () => void;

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
  readonly marketplaceTogglePlugin: (payload: MarketplaceTogglePayload) => Promise<MarketplaceOperationResult>;
  readonly marketplaceListSkills: () => Promise<readonly MarketplaceItemPayload[]>;
  readonly marketplaceToggleSkill: (payload: MarketplaceTogglePayload) => Promise<MarketplaceOperationResult>;
  readonly marketplaceAddCustom: (payload: MarketplaceAddCustomPayload) => Promise<MarketplaceOperationResult>;
  readonly marketplaceListToolPermissions: () => Promise<MarketplaceToolPermissionsMap>;
  readonly marketplaceSetToolPermission: (payload: MarketplaceToolPermissionPayload) => Promise<MarketplaceOperationResult>;

  // Providers Harness API
  readonly providersSync: () => Promise<readonly HarnessProviderSummary[]>;
  readonly providersSave: (payload: HarnessProviderSavePayload) => Promise<MarketplaceOperationResult>;
  readonly providersDelete: (id: string) => Promise<MarketplaceOperationResult>;
  readonly providersTest: (payload: { id: string; baseUrl?: string; apiKey?: string; defaultModel?: string }) => Promise<HarnessProviderTestResult>;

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
}

class SovereignDesktopBridge implements DesktopBridge {
  readonly isElectron: boolean;
  readonly platform: string;

  constructor() {
    this.isElectron = typeof window !== 'undefined' && Boolean(window.zavorthDesktop);
    this.platform = typeof window !== 'undefined' ? (window.zavorthDesktop?.platform ?? 'web') : 'web';
  }

  async sendIpc<TResult = unknown, TPayload = unknown>(
    channel: string,
    payload?: TPayload
  ): Promise<TResult> {
    if (this.isElectron && window.zavorthDesktop) {
      return (await window.zavorthDesktop.sendIpc(channel, payload)) as TResult;
    }
    return null as unknown as TResult;
  }

  onIpc<TPayload = unknown>(
    channel: string,
    callback: (payload: TPayload) => void
  ): () => void {
    if (this.isElectron && window.zavorthDesktop) {
      return window.zavorthDesktop.onIpc(channel, (data) => callback(data as TPayload));
    }
    return () => {};
  }

  // Terminal Methods
  async terminalStart(payload?: TerminalStartPayload): Promise<TerminalStartResult> {
    return this.sendIpc<TerminalStartResult, TerminalStartPayload>(
      IPC_CHANNELS.TERMINAL_START,
      payload
    );
  }

  async terminalWrite(payload: TerminalWritePayload): Promise<void> {
    await this.sendIpc<void, TerminalWritePayload>(IPC_CHANNELS.TERMINAL_WRITE, payload);
  }

  async terminalResize(payload: TerminalResizePayload): Promise<void> {
    await this.sendIpc<void, TerminalResizePayload>(IPC_CHANNELS.TERMINAL_RESIZE, payload);
  }

  async terminalClose(payload: TerminalClosePayload): Promise<void> {
    await this.sendIpc<void, TerminalClosePayload>(IPC_CHANNELS.TERMINAL_CLOSE, payload);
  }

  onTerminalData(sessionId: string, callback: (data: string) => void): () => void {
    return this.onIpc<string>(`zavorth:terminal:data:${sessionId}`, callback);
  }

  onTerminalExit(sessionId: string, callback: (exitCode: number) => void): () => void {
    return this.onIpc<number>(`zavorth:terminal:exit:${sessionId}`, callback);
  }

  // Session SQLite Methods
  async sessionListAll(): Promise<readonly SavedSessionRecord[]> {
    const result = await this.sendIpc<readonly SavedSessionRecord[]>(IPC_CHANNELS.SESSION_LIST_ALL);
    return result || [];
  }

  async sessionSave(session: SavedSessionRecord): Promise<{ success: boolean }> {
    return (
      (await this.sendIpc<{ success: boolean }, SessionSavePayload>(IPC_CHANNELS.SESSION_SAVE, {
        session,
      })) || { success: false }
    );
  }

  async sessionDelete(sessionId: string): Promise<{ success: boolean }> {
    return (
      (await this.sendIpc<{ success: boolean }, SessionDeletePayload>(
        IPC_CHANNELS.SESSION_DELETE,
        { sessionId }
      )) || { success: false }
    );
  }

  async sessionUpdateMeta(payload: SessionUpdateMetaPayload): Promise<{ success: boolean }> {
    return (
      (await this.sendIpc<{ success: boolean }, SessionUpdateMetaPayload>(
        IPC_CHANNELS.SESSION_UPDATE_META,
        payload
      )) || { success: false }
    );
  }

  // Gateway Session Methods
  async sessionGatewayList(): Promise<readonly GatewaySessionSummary[]> {
    const result = await this.sendIpc<readonly GatewaySessionSummary[]>(
      IPC_CHANNELS.SESSION_GATEWAY_LIST
    );
    return result || [];
  }

  async sessionGatewayCreate(payload: GatewaySessionCreatePayload): Promise<{ key: string }> {
    const result = await this.sendIpc<{ key: string }, GatewaySessionCreatePayload>(
      IPC_CHANNELS.SESSION_GATEWAY_CREATE,
      payload
    );
    return result ?? { key: '' };
  }

  // Marketplace API Implementation
  async marketplaceListPlugins(): Promise<readonly MarketplaceItemPayload[]> {
    const result = await this.sendIpc<readonly MarketplaceItemPayload[]>(
      IPC_CHANNELS.MARKETPLACE_LIST_PLUGINS
    );
    return result || [];
  }

  async marketplaceTogglePlugin(
    payload: MarketplaceTogglePayload
  ): Promise<MarketplaceOperationResult> {
    const result = await this.sendIpc<MarketplaceOperationResult, MarketplaceTogglePayload>(
      IPC_CHANNELS.MARKETPLACE_TOGGLE_PLUGIN,
      payload
    );
    return result || { success: false, error: 'IPC call failed' };
  }

  async marketplaceListSkills(): Promise<readonly MarketplaceItemPayload[]> {
    const result = await this.sendIpc<readonly MarketplaceItemPayload[]>(
      IPC_CHANNELS.MARKETPLACE_LIST_SKILLS
    );
    return result || [];
  }

  async marketplaceToggleSkill(
    payload: MarketplaceTogglePayload
  ): Promise<MarketplaceOperationResult> {
    const result = await this.sendIpc<MarketplaceOperationResult, MarketplaceTogglePayload>(
      IPC_CHANNELS.MARKETPLACE_TOGGLE_SKILL,
      payload
    );
    return result || { success: false, error: 'IPC call failed' };
  }

  async marketplaceAddCustom(
    payload: MarketplaceAddCustomPayload
  ): Promise<MarketplaceOperationResult> {
    const result = await this.sendIpc<MarketplaceOperationResult, MarketplaceAddCustomPayload>(
      IPC_CHANNELS.MARKETPLACE_ADD_CUSTOM,
      payload
    );
    return result || { success: false, error: 'IPC call failed' };
  }

  async marketplaceListToolPermissions(): Promise<MarketplaceToolPermissionsMap> {
    const result = await this.sendIpc<MarketplaceToolPermissionsMap>(
      IPC_CHANNELS.MARKETPLACE_LIST_TOOL_PERMISSIONS
    );
    return result || {};
  }

  async marketplaceSetToolPermission(
    payload: MarketplaceToolPermissionPayload
  ): Promise<MarketplaceOperationResult> {
    const result = await this.sendIpc<MarketplaceOperationResult, MarketplaceToolPermissionPayload>(
      IPC_CHANNELS.MARKETPLACE_SET_TOOL_PERMISSION,
      payload
    );
    return result || { success: false, error: 'IPC call failed' };
  }

  async providersSync(): Promise<readonly HarnessProviderSummary[]> {
    const result = await this.sendIpc<readonly HarnessProviderSummary[]>(IPC_CHANNELS.PROVIDERS_SYNC);
    return Array.isArray(result) ? result : [];
  }

  async providersSave(payload: HarnessProviderSavePayload): Promise<MarketplaceOperationResult> {
    const result = await this.sendIpc<MarketplaceOperationResult, HarnessProviderSavePayload>(
      IPC_CHANNELS.PROVIDERS_SAVE,
      payload
    );
    return result || { success: false, error: 'IPC call failed' };
  }

  async providersDelete(id: string): Promise<MarketplaceOperationResult> {
    const result = await this.sendIpc<MarketplaceOperationResult, { id: string }>(
      IPC_CHANNELS.PROVIDERS_DELETE,
      { id }
    );
    return result || { success: false, error: 'IPC call failed' };
  }

  async providersTest(payload: {
    id: string;
    baseUrl?: string;
    apiKey?: string;
    defaultModel?: string;
  }): Promise<HarnessProviderTestResult> {
    const result = await this.sendIpc<HarnessProviderTestResult, typeof payload>(
      IPC_CHANNELS.PROVIDERS_TEST,
      payload
    );
    return result || { ok: false, error: 'IPC call failed' };
  }

  // Cron API Implementation
  async cronListJobs(): Promise<readonly CronJob[]> {
    const result = await this.sendIpc<readonly CronJob[]>(CRON_IPC_CHANNELS.LIST);
    return result || [];
  }

  async cronGetJob(jobId: string): Promise<CronJob> {
    const result = await this.sendIpc<CronJob, { jobId: string }>(CRON_IPC_CHANNELS.GET, {
      jobId,
    });
    if (!result) throw new Error(`Cron job not found: ${jobId}`);
    return result;
  }

  async cronCreateJob(payload: CronJobCreatePayload): Promise<CronJob> {
    const result = await this.sendIpc<CronJob, CronJobCreatePayload>(
      CRON_IPC_CHANNELS.CREATE,
      payload
    );
    if (!result) throw new Error('Failed to create cron job');
    return result;
  }

  async cronUpdateJob(jobId: string, updates: CronJobUpdates): Promise<CronJob> {
    const result = await this.sendIpc<CronJob, { jobId: string; updates: CronJobUpdates }>(
      CRON_IPC_CHANNELS.UPDATE,
      { jobId, updates }
    );
    if (!result) throw new Error(`Failed to update cron job: ${jobId}`);
    return result;
  }

  async cronPauseJob(jobId: string): Promise<CronJob> {
    const result = await this.sendIpc<CronJob, { jobId: string }>(CRON_IPC_CHANNELS.PAUSE, {
      jobId,
    });
    if (!result) throw new Error(`Failed to pause cron job: ${jobId}`);
    return result;
  }

  async cronResumeJob(jobId: string): Promise<CronJob> {
    const result = await this.sendIpc<CronJob, { jobId: string }>(CRON_IPC_CHANNELS.RESUME, {
      jobId,
    });
    if (!result) throw new Error(`Failed to resume cron job: ${jobId}`);
    return result;
  }

  async cronTriggerJob(jobId: string): Promise<CronJob> {
    const result = await this.sendIpc<CronJob, { jobId: string }>(CRON_IPC_CHANNELS.TRIGGER, {
      jobId,
    });
    if (!result) throw new Error(`Failed to trigger cron job: ${jobId}`);
    return result;
  }

  async cronDeleteJob(jobId: string): Promise<{ ok: boolean }> {
    const result = await this.sendIpc<{ ok: boolean }, { jobId: string }>(
      CRON_IPC_CHANNELS.DELETE,
      { jobId }
    );
    return result || { ok: false };
  }

  async cronDeliveryTargets(): Promise<readonly CronDeliveryTarget[]> {
    const result = await this.sendIpc<readonly CronDeliveryTarget[]>(
      CRON_IPC_CHANNELS.DELIVERY_TARGETS
    );
    return result || [];
  }

  async cronBudget(): Promise<CronBudgetOverview> {
    const result = await this.sendIpc<CronBudgetOverview>(CRON_IPC_CHANNELS.BUDGET);
    return result ?? { mode: 'observer', frozen: false, dayKey: '', activeLeasesCount: 0, counters: {}, limits: {} };
  }
}

export const desktopBridge: DesktopBridge = new SovereignDesktopBridge();
