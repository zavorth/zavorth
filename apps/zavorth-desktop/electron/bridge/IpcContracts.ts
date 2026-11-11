export interface SystemInfo {
  readonly platform: string;
  readonly arch: string;
  readonly version: string;
  readonly workspaceRoot: string;
}

export interface DevServerCandidate {
  readonly port: number;
  readonly url: string;
  readonly detectedAt: number;
  readonly status: 'active' | 'probing' | 'idle';
}

export interface TitleBarOverlayPayload {
  readonly color: string;
  readonly symbolColor: string;
  readonly height: number;
}

export interface AgentExecutionStreamChunk {
  readonly sessionId: string;
  readonly type: 'text-delta' | 'thought-delta' | 'tool-call' | 'tool-result' | 'error' | 'finish';
  readonly content: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface ProjectRecord {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly createdAt: number;
}

export interface OpenDirectoryResult {
  readonly canceled: boolean;
  readonly path?: string;
  readonly name?: string;
}

export interface RuntimeStateSnapshotPayload {
  readonly model: {
    readonly id: string;
    readonly label: string;
    readonly provider: string;
    readonly connected: boolean;
    readonly connectedModelIds: readonly string[];
  };
  readonly effort: {
    readonly level: string;
    readonly requestedLevel?: string;
    readonly effectiveLevel?: string;
  };
  readonly workspace: {
    readonly id: string;
    readonly label: string;
    readonly path: string | null;
  };
  readonly permissionsMode: string;
}

export interface SetModelPayload {
  readonly modelId: string;
  readonly label?: string;
  readonly providerId: string;
  /** The Gateway session that owns the selection. */
  readonly sessionKey?: string;
}

export interface SetEffortPayload {
  readonly level: string;
  /** The Gateway session that owns the thinking level. */
  readonly sessionKey?: string;
}

export interface SetWorkspacePayload {
  readonly workspaceId: string;
  readonly workspaceName: string;
  readonly workspacePath?: string;
}

export interface SetPermissionPayload {
  readonly mode: string;
  /** The Gateway session that owns the selection. */
  readonly sessionKey?: string;
}

/** A session as the gateway owns it. */
export interface GatewaySessionSummary {
  readonly key: string;
  readonly title: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly permissionMode?: string | undefined;
  readonly model?: string | undefined;
  readonly thinkingLevel?: string | undefined;
  readonly running: boolean;
}

/** What the desktop asks the gateway for when it opens a session. */
export interface GatewaySessionCreatePayload {
  readonly title?: string | undefined;
  readonly model?: string | undefined;
  readonly thinkingLevel?: string | undefined;
  readonly permissionMode?: string | undefined;
}

export interface TerminalExecutePayload {
  readonly command: string;
  readonly cwd?: string;
}

export interface TerminalExecuteResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly durationMs: number;
}

export interface GatewayPromptDispatchPayload {
  readonly sessionId: string;
  readonly prompt: string;
  readonly modelId?: string;
  readonly effort?: string;
  readonly permissionsMode?: string;
  readonly workspacePath?: string;
  readonly elementContext?: {
    readonly selector: string;
    readonly text: string;
    readonly outerHtml?: string;
  };
}

export interface GatewayStatusPayload {
  readonly connected: boolean;
  readonly url: string;
  readonly activePort: number;
  readonly mode: 'live-gateway' | 'sovereign-local' | 'disconnected';
}

export interface FileTreeNode {
  readonly name: string;
  readonly path: string;
  readonly relativePath: string;
  readonly isDirectory: boolean;
  readonly extension?: string;
  readonly children?: readonly FileTreeNode[];
  readonly size?: number;
}

export interface WorkspaceReadTreePayload {
  readonly rootPath?: string;
  readonly maxDepth?: number;
}

export interface WorkspaceReadFilePayload {
  readonly filePath: string;
  readonly rootPath?: string;
}

export interface ReadFileResult {
  readonly path: string;
  readonly relativePath: string;
  readonly content: string;
  readonly language: string;
  readonly size: number;
}

export interface WorkspaceDiffHunk {
  readonly oldLine: number;
  readonly newLine: number;
  readonly type: 'add' | 'del' | 'context';
  readonly content: string;
}

export interface WorkspaceDiffItem {
  readonly file: string;
  readonly additions: number;
  readonly deletions: number;
  readonly hunks: readonly WorkspaceDiffHunk[];
}

export interface WorkspaceGetDiffPayload {
  readonly cwd?: string;
}

export interface WorkspaceGetDiffResult {
  readonly branch: string;
  readonly files: readonly WorkspaceDiffItem[];
  readonly totalAdditions: number;
  readonly totalDeletions: number;
}

export interface TerminalStartPayload {
  readonly cwd?: string;
  readonly cols?: number;
  readonly rows?: number;
}

export interface TerminalStartResult {
  readonly sessionId: string;
  readonly shell: string;
  readonly cwd: string;
}

export interface TerminalWritePayload {
  readonly sessionId: string;
  readonly data: string;
}

export interface TerminalResizePayload {
  readonly sessionId: string;
  readonly cols: number;
  readonly rows: number;
}

export interface TerminalClosePayload {
  readonly sessionId: string;
}

export interface SavedMessageRecord {
  readonly id: string;
  readonly sessionId: string;
  readonly role: 'user' | 'assistant' | 'system' | 'tool';
  readonly content: string;
  readonly timestamp: number;
  readonly thoughts?: string;
  readonly toolCallsJson?: string;
}

export interface SavedSessionRecord {
  readonly id: string;
  readonly projectId?: string;
  readonly title: string;
  readonly isPinned: boolean;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly modelId?: string;
  readonly cwd?: string;
  readonly messages: readonly SavedMessageRecord[];
}

export interface SessionSavePayload {
  readonly session: SavedSessionRecord;
}

export interface SessionDeletePayload {
  readonly sessionId: string;
}

export interface SessionUpdateMetaPayload {
  readonly sessionId: string;
  readonly title?: string;
  readonly isPinned?: boolean;
  readonly projectId?: string;
}

export type MarketplaceTab = 'plugins' | 'skills';
export type SkillFilterGroup = 'all' | 'personal' | 'system';
export type PluginSection = 'channels' | 'integrations' | 'infrastructure' | 'search' | 'core';

export interface MarketplaceItemPayload {
  readonly id: string;
  readonly name: string;
  readonly category: MarketplaceTab;
  readonly section: PluginSection | 'installed';
  readonly brandIcon: string;
  readonly description: string;
  readonly installed: boolean;
  readonly version?: string;
  readonly author?: string;
  readonly filterGroup?: 'personal' | 'system';
  readonly capabilities?: readonly string[];
  readonly status?: 'active' | 'inactive' | 'error' | 'installing';
}

export interface MarketplaceTogglePayload {
  readonly id: string;
  readonly name: string;
  readonly enable: boolean;
  readonly category: MarketplaceTab;
}

export interface MarketplaceAddCustomPayload {
  readonly type: 'mcp' | 'plugin' | 'skill';
  readonly name: string;
  readonly description: string;
  readonly command?: string;
}

export interface MarketplaceOperationResult {
  readonly success: boolean;
  readonly error?: string;
}

export const IPC_CHANNELS = {
  SYSTEM_GET_INFO: 'zavorth:system:get-info',
  WINDOW_SET_TITLE_BAR_OVERLAY: 'zavorth:window:set-title-bar-overlay',
  AGENT_DISPATCH_PROMPT: 'zavorth:agent:dispatch',
  AGENT_STREAM_EVENT: 'zavorth:agent:stream',
  GATEWAY_CANCEL_PROMPT: 'zavorth:gateway:cancel',
  GATEWAY_GET_STATUS: 'zavorth:gateway:status',
  DEVSERVER_LIST: 'zavorth:devserver:list',
  WORKSPACE_LIST_PROJECTS: 'zavorth:workspace:list-projects',
  WORKSPACE_OPEN_DIALOG: 'zavorth:workspace:open-dialog',
  WORKSPACE_ADD_PROJECT: 'zavorth:workspace:add-project',
  WORKSPACE_DELETE_PROJECT: 'zavorth:workspace:delete-project',
  WORKSPACE_OPEN_EXPLORER: 'zavorth:workspace:open-explorer',
  WORKSPACE_READ_TREE: 'zavorth:workspace:read-tree',
  WORKSPACE_READ_FILE: 'zavorth:workspace:read-file',
  WORKSPACE_GET_DIFF: 'zavorth:workspace:get-diff',
  RUNTIME_GET_STATE: 'zavorth:runtime:get-state',
  RUNTIME_SET_MODEL: 'zavorth:runtime:set-model',
  RUNTIME_SET_EFFORT: 'zavorth:runtime:set-effort',
  RUNTIME_SET_WORKSPACE: 'zavorth:runtime:set-workspace',
  RUNTIME_SET_PERMISSION: 'zavorth:runtime:set-permission',
  TERMINAL_EXECUTE: 'zavorth:terminal:execute',
  TERMINAL_START: 'zavorth:terminal:start',
  TERMINAL_WRITE: 'zavorth:terminal:write',
  TERMINAL_RESIZE: 'zavorth:terminal:resize',
  TERMINAL_CLOSE: 'zavorth:terminal:close',
  SESSION_LIST_ALL: 'zavorth:session:list-all',
  SESSION_SAVE: 'zavorth:session:save',
  SESSION_DELETE: 'zavorth:session:delete',
  SESSION_UPDATE_META: 'zavorth:session:update-meta',
  SESSION_GATEWAY_LIST: 'zavorth:session:gateway-list',
  SESSION_GATEWAY_CREATE: 'zavorth:session:gateway-create',
  MARKETPLACE_LIST_PLUGINS: 'zavorth:marketplace:list-plugins',
  MARKETPLACE_TOGGLE_PLUGIN: 'zavorth:marketplace:toggle-plugin',
  MARKETPLACE_LIST_SKILLS: 'zavorth:marketplace:list-skills',
  MARKETPLACE_TOGGLE_SKILL: 'zavorth:marketplace:toggle-skill',
  MARKETPLACE_ADD_CUSTOM: 'zavorth:marketplace:add-custom',
  LOCALE_GET: 'zavorth:locale:get',
  LOCALE_SET: 'zavorth:locale:set',
  LOCALE_TRANSLATE: 'zavorth:locale:translate',
  VOICE_START: 'zavorth:voice:start',
  VOICE_STOP: 'zavorth:voice:stop',
  VOICE_TOGGLE: 'zavorth:voice:toggle',
  VOICE_FRAME: 'zavorth:voice:frame',
  VOICE_FRAME_END: 'zavorth:voice:frame-end',
  VOICE_EVENT: 'zavorth:voice:event',
  VOICE_COMMAND: 'zavorth:voice:command',
  VOICE_CONSENT_READ: 'zavorth:voice:consent:read',
  VOICE_CONSENT_GRANT: 'zavorth:voice:consent:grant',
  ISLAND_HOTKEYS_GET: 'zavorth:island:hotkeys:get',
  ISLAND_HOTKEYS_SET: 'zavorth:island:hotkeys:set',
} as const;

/** The locale the operator chose, or `null` when the system decides. */
export type LocalePreferencePayload = string | null;

/** A request for the runtime to translate the entries that are still missing. */
export interface LocaleTranslateRequest {
  readonly locale: string;
  readonly entries: Readonly<Record<string, string>>;
}

/** The answer of the runtime: the entries it could translate. */
export interface LocaleTranslateResponse {
  readonly locale: string;
  readonly translations: Readonly<Record<string, string>>;
}

/** How a dictation ended. */
export type VoiceDictationOutcomeStatus =
  | 'completed'
  | 'copied'
  | 'empty-transcript'
  | 'consent-denied'
  | 'provider-unavailable'
  | 'failed';

/** What the main process asks the renderer to do with the microphone. */
export type VoiceDictationCommand = 'start' | 'stop';

/**
 * The phase of a dictation.
 *
 * The phases carry **codes and content**, never sentences: the copy belongs
 * to the surface that shows them, and a surface that speaks many languages
 * cannot show an English sentence the runtime happened to write.
 */
export type VoiceDictationPhaseEvent =
  | { phase: 'listening' }
  | { phase: 'waveform'; energy: number }
  | { phase: 'capture-ended' }
  | { phase: 'transcript'; text: string }
  | {
      phase: 'result';
      status: VoiceDictationOutcomeStatus;
      transcript: string | null;
      error: string | null;
      /** The capabilities whose grant was missing when the consent refused it. */
      pendingConsentScopes: readonly string[];
    };

/** The state of one capability's grant. */
export type VoiceConsentStatus = 'pending' | 'accepted' | 'revoked';

/** One capability and what the operator granted for it. */
export interface VoiceConsentCapability {
  readonly scope: string;
  readonly status: VoiceConsentStatus;
  readonly updatedAt: string | null;
}

/** What the operator granted, capability by capability. */
export interface VoiceConsentReadiness {
  readonly capabilities: readonly VoiceConsentCapability[];
}

/**
 * The global shortcuts the island owns, with the combos it ships.
 *
 * The registry is the truth: a shortcut that has no handler is never
 * registered, and a shortcut that does not exist is never offered. The
 * action list follows the registry, so adding a verb to the island is one
 * row here and nothing else.
 */
export const ISLAND_HOTKEY_REGISTRY = {
  // The dictation **alternates**: the first press opens the capture and the
  // second one ends it. The global shortcut cannot tell a press from a
  // hold, so the action is honest about what it can do.
  'island.dictate': [
    'CommandOrControl+Shift+D',
    'CommandOrControl+Alt+D',
    'F9',
  ],
} as const;

/** The named global shortcuts the island owns. */
export type IslandHotkeyAction = keyof typeof ISLAND_HOTKEY_REGISTRY;

/** One action row of the hotkey contract. */
export interface IslandHotkeyActionState {
  readonly action: IslandHotkeyAction;
  readonly label: string;
  /** The built-in candidates, kept for display and reset. */
  readonly defaults: readonly string[];
  /** The persisted override, or null when the action runs on the defaults. */
  readonly override: string | null;
  /** The exclusive effective combos the controller tries to register. */
  readonly effective: readonly string[];
  /** The combos currently registered with the operating system. */
  readonly registered: readonly string[];
  /** The effective combos another application already owns. */
  readonly taken: readonly string[];
}

/** The live truth of the hotkey registry. */
export interface IslandHotkeysState {
  readonly actions: readonly IslandHotkeyActionState[];
}

/** Why a hotkey could not be set. */
export type IslandHotkeySetError =
  | 'unknown_action'
  | 'invalid_accelerator'
  | 'registration_failed';

/** The answer of a hotkey change. */
export interface IslandHotkeySetResult {
  readonly ok: boolean;
  readonly error?: IslandHotkeySetError;
  readonly effective?: readonly string[];
  readonly registered?: readonly string[];
  readonly taken?: readonly string[];
}
