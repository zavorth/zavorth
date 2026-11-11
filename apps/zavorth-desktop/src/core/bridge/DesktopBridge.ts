import {
  IPC_CHANNELS,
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
  type VoiceConsentReadiness,
  type VoiceDictationCommand,
  type VoiceDictationPhaseEvent,
} from '../../../electron/bridge/IpcContracts.js';

export type {
  VoiceConsentCapability,
  VoiceConsentReadiness,
  VoiceConsentStatus,
  VoiceDictationCommand,
  VoiceDictationOutcomeStatus,
  VoiceDictationPhaseEvent,
} from '../../../electron/bridge/IpcContracts.js';

/**
 * The voice dictation, as the renderer reaches it.
 *
 * The renderer owns the microphone and the main process owns the decision:
 * the renderer sends frames and receives phases, and it never decides what a
 * phase means. The port carries exactly the operations the renderer needs —
 * a shortcut without a caller is a promise nobody keeps.
 */
export interface DesktopVoiceApi {
  /** Opens the capture, or ends the one that is open. */
  readonly toggle: () => Promise<boolean>;
  /** Ends the capture of the open session. */
  readonly stop: () => Promise<boolean>;
  /** Delivers one captured frame of raw PCM. */
  readonly pushFrame: (bytes: Uint8Array) => void;
  /** Announces that no more frames will arrive. */
  readonly endCapture: () => void;
  /** Subscribes to the phases of the dictation. */
  readonly onEvent: (callback: (event: VoiceDictationPhaseEvent) => void) => () => void;
  /** Subscribes to the commands about the microphone. */
  readonly onCommand: (callback: (command: VoiceDictationCommand) => void) => () => void;
  /** Grants one capability and returns what the operator granted. */
  readonly grantConsent: (scope: string) => Promise<VoiceConsentReadiness>;
}

export interface DesktopBridge {
  readonly isElectron: boolean;
  readonly platform: string;
  /**
   * Sends one message to the main process.
   *
   * It answers `null` when this host does not own the bridge: a browser
   * that opens the desktop has no main process to answer, and pretending
   * otherwise would make every caller defend against a type that lied.
   * The caller decides what an absent answer means.
   */
  readonly sendIpc: <TResult = unknown, TPayload = unknown>(
    channel: string,
    payload?: TPayload
  ) => Promise<TResult | null>;
  readonly onIpc: <TPayload = unknown>(
    channel: string,
    callback: (payload: TPayload) => void
  ) => () => void;

  // Terminal API
  readonly terminalStart: (payload?: TerminalStartPayload) => Promise<TerminalStartResult | null>;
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

  /**
   * The voice dictation.
   *
   * It is `null` on a host that does not own a microphone: the surface asks
   * the bridge, it never reaches for Electron by itself, and a host that
   * cannot dictate says so instead of pretending.
   */
  readonly voice: DesktopVoiceApi | null;
}

class SovereignDesktopBridge implements DesktopBridge {
  readonly isElectron: boolean;
  readonly platform: string;
  readonly voice: DesktopVoiceApi | null;

  constructor() {
    this.isElectron = typeof window !== 'undefined' && Boolean(window.zavorthDesktop);
    this.platform = window.zavorthDesktop?.platform ?? 'web';
    this.voice = window.zavorthDesktop?.voice ?? null;
  }

  async sendIpc<TResult = unknown, TPayload = unknown>(
    channel: string,
    payload?: TPayload
  ): Promise<TResult | null> {
    if (this.isElectron && window.zavorthDesktop) {
      return (await window.zavorthDesktop.sendIpc(channel, payload)) as TResult;
    }
    return null;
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
  async terminalStart(payload?: TerminalStartPayload): Promise<TerminalStartResult | null> {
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
    return result ?? [];
  }

  async sessionSave(session: SavedSessionRecord): Promise<{ success: boolean }> {
    return (
      (await this.sendIpc<{ success: boolean }, SessionSavePayload>(IPC_CHANNELS.SESSION_SAVE, {
        session,
      })) ?? { success: false }
    );
  }

  async sessionDelete(sessionId: string): Promise<{ success: boolean }> {
    return (
      (await this.sendIpc<{ success: boolean }, SessionDeletePayload>(
        IPC_CHANNELS.SESSION_DELETE,
        { sessionId }
      )) ?? { success: false }
    );
  }

  async sessionUpdateMeta(payload: SessionUpdateMetaPayload): Promise<{ success: boolean }> {
    return (
      (await this.sendIpc<{ success: boolean }, SessionUpdateMetaPayload>(
        IPC_CHANNELS.SESSION_UPDATE_META,
        payload
      )) ?? { success: false }
    );
  }

  // Gateway Session Methods
  async sessionGatewayList(): Promise<readonly GatewaySessionSummary[]> {
    const result = await this.sendIpc<readonly GatewaySessionSummary[]>(
      IPC_CHANNELS.SESSION_GATEWAY_LIST
    );
    return result ?? [];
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
    return result ?? [];
  }

  async marketplaceTogglePlugin(
    payload: MarketplaceTogglePayload
  ): Promise<MarketplaceOperationResult> {
    const result = await this.sendIpc<MarketplaceOperationResult, MarketplaceTogglePayload>(
      IPC_CHANNELS.MARKETPLACE_TOGGLE_PLUGIN,
      payload
    );
    return result ?? { success: false, error: 'IPC call failed' };
  }

  async marketplaceListSkills(): Promise<readonly MarketplaceItemPayload[]> {
    const result = await this.sendIpc<readonly MarketplaceItemPayload[]>(
      IPC_CHANNELS.MARKETPLACE_LIST_SKILLS
    );
    return result ?? [];
  }

  async marketplaceToggleSkill(
    payload: MarketplaceTogglePayload
  ): Promise<MarketplaceOperationResult> {
    const result = await this.sendIpc<MarketplaceOperationResult, MarketplaceTogglePayload>(
      IPC_CHANNELS.MARKETPLACE_TOGGLE_SKILL,
      payload
    );
    return result ?? { success: false, error: 'IPC call failed' };
  }

  async marketplaceAddCustom(
    payload: MarketplaceAddCustomPayload
  ): Promise<MarketplaceOperationResult> {
    const result = await this.sendIpc<MarketplaceOperationResult, MarketplaceAddCustomPayload>(
      IPC_CHANNELS.MARKETPLACE_ADD_CUSTOM,
      payload
    );
    return result ?? { success: false, error: 'IPC call failed' };
  }
}

export const desktopBridge: DesktopBridge = new SovereignDesktopBridge();
