/** Operating system the desktop runs on, named for the operator. */
export type SystemPlatform = 'Windows' | 'macOS' | 'Linux' | 'Other';

/** Processor architecture, named for the operator. */
export type SystemArchitecture = '64-bit' | '32-bit' | 'ARM 64-bit' | 'Other';

export interface SystemInfo {
  readonly platform: SystemPlatform;
  readonly architecture: SystemArchitecture;
  readonly electronVersion: string;
  readonly appVersion: string;
}

export interface DevServerCandidate {
  readonly port: number;
  readonly url: string;
  readonly detectedAt: number;
  readonly status: 'active' | 'probing' | 'idle';
}

export interface DevServerListPayload {
  readonly ports?: readonly number[];
  readonly timeoutMs?: number;
}

export interface TitleBarOverlayPayload {
  readonly color: string;
  readonly symbolColor: string;
  readonly height: number;
}

export type WindowMaterial = 'none' | 'mica' | 'acrylic';

export interface DesktopNotificationPayload {
  readonly title: string;
  readonly body: string;
}

export interface WindowActiveTasksPayload {
  readonly hasActiveTasks: boolean;
  readonly confirmOnClose: boolean;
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

/** What the renderer asks the native folder picker to say. */
export interface OpenDirectoryRequest {
  /** The title of the native dialog, in the language the operator reads. */
  readonly title?: string;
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
  /** The Gateway session that owns the workspace change. */
  readonly sessionKey?: string;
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
  readonly deviceId?: string | null;
}

/** Public desktop identity and connection facts safe to cross the IPC boundary. */
export interface GatewayConnectionMetadata {
  readonly clientId: string;
  readonly deviceId: string | null;
  readonly publicKeyBase64Url: string | null;
  readonly platform: string;
  readonly gatewayUrl: string;
  readonly hasToken: boolean;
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
  readonly mtimeMs?: number;
}

export interface WorkspaceWriteFilePayload {
  readonly filePath: string;
  readonly content: string;
  readonly rootPath?: string;
}

export interface WriteFileResult {
  readonly path: string;
  readonly relativePath: string;
  readonly size: number;
  readonly mtimeMs?: number;
}

export interface WorkspaceSearchContentPayload {
  readonly query: string;
  readonly rootPath?: string;
  readonly caseSensitive?: boolean;
  readonly maxResults?: number;
}

export interface WorkspaceSearchMatch {
  readonly path: string;
  readonly relativePath: string;
  readonly line: number;
  readonly column: number;
  readonly preview: string;
}

export type WorkspaceGitOpPayload =
  | { readonly op: 'stage'; readonly cwd?: string; readonly filePath?: string }
  | { readonly op: 'unstage'; readonly cwd?: string; readonly filePath?: string }
  | { readonly op: 'revert'; readonly cwd?: string; readonly filePath?: string }
  | { readonly op: 'commit'; readonly cwd?: string; readonly message: string; readonly scope?: 'staged' | 'all' }
  | { readonly op: 'branches'; readonly cwd?: string; readonly action?: 'list' | 'switch'; readonly branch?: string }
  | {
      readonly op: 'worktree';
      readonly cwd?: string;
      readonly action: 'list' | 'add' | 'remove';
      readonly name?: string;
      readonly branch?: string;
      readonly base?: string;
      readonly existingBranch?: string;
      readonly worktreePath?: string;
      readonly force?: boolean;
    }
  | { readonly op: 'log'; readonly cwd?: string; readonly limit?: number }
  | { readonly op: 'commit-detail'; readonly cwd?: string; readonly sha: string }
  | { readonly op: 'blame'; readonly cwd?: string; readonly filePath: string };

export interface WorkspaceGitBranchInfo {
  readonly name: string;
  readonly checkedOut: boolean;
  readonly isDefault: boolean;
  readonly isRemote: boolean;
  readonly worktreePath: string | null;
}

export interface WorkspaceGitWorktreeInfo {
  readonly path: string;
  readonly branch: string | null;
  readonly isMain: boolean;
  readonly detached: boolean;
  readonly locked: boolean;
}

export interface WorkspaceGitCommit {
  readonly sha: string;
  readonly shortSha: string;
  readonly parents: readonly string[];
  readonly subject: string;
  readonly author: string;
  readonly relativeDate: string;
  readonly refs: readonly string[];
}

export interface WorkspaceGitCommitDetail {
  readonly commit: WorkspaceGitCommit;
  readonly files: readonly WorkspaceDiffItem[];
}

export interface WorkspaceGitBlameLine {
  readonly lineNumber: number;
  readonly sha: string;
  readonly shortSha: string;
  readonly author: string;
  readonly relativeDate: string;
  readonly content: string;
}

export interface WorkspaceGitOpResult {
  readonly ok: boolean;
  readonly op: WorkspaceGitOpPayload['op'];
  readonly branch?: string | null;
  readonly branches?: readonly WorkspaceGitBranchInfo[];
  readonly worktrees?: readonly WorkspaceGitWorktreeInfo[];
  readonly worktree?: {
    readonly path: string;
    readonly branch: string;
    readonly repoRoot: string;
  };
  readonly commitSha?: string;
  readonly commits?: readonly WorkspaceGitCommit[];
  readonly commitDetail?: WorkspaceGitCommitDetail;
  readonly blameLines?: readonly WorkspaceGitBlameLine[];
  readonly error?: string;
}

export interface StudioRollbackPayload {
  readonly filePath: string;
  readonly cwd?: string;
}

export interface StudioRollbackResult {
  readonly ok: boolean;
  readonly filePath: string;
  readonly restoredFrom: 'git-head' | 'removed-untracked';
  readonly error?: string;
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

export interface MarketplaceToolPermissionPayload {
  readonly itemId: string;
  readonly toolId: string;
  readonly state: 'allow' | 'approval' | 'deny';
}

export type MarketplaceToolPermissionsMap = Readonly<
  Record<string, Readonly<Record<string, 'allow' | 'approval' | 'deny'>>>
>;

export interface HarnessProviderSummary {
  readonly id: string;
  readonly name?: string;
  readonly type?: string;
  readonly enabled: boolean;
  readonly hasCredential: boolean;
  readonly baseUrl?: string;
  readonly defaultModel?: string;
  readonly models?: readonly string[];
}

export interface HarnessProviderSavePayload {
  readonly id: string;
  readonly name?: string;
  readonly type?: string;
  readonly enabled: boolean;
  readonly baseUrl?: string;
  readonly apiKey?: string;
  readonly defaultModel?: string;
  readonly models?: readonly string[];
  readonly isCustom?: boolean;
}

export interface HarnessProviderTestResult {
  readonly ok: boolean;
  readonly latencyMs?: number;
  readonly error?: string;
}

export const IPC_CHANNELS = {
  SYSTEM_GET_INFO: 'zavorth:system:get-info',
  WINDOW_SET_TITLE_BAR_OVERLAY: 'zavorth:window:set-title-bar-overlay',
  WINDOW_SET_MATERIAL: 'zavorth:window:set-material',
  WINDOW_SET_ACTIVE_TASKS: 'zavorth:window:set-active-tasks',
  NOTIFY_SHOW: 'zavorth:notify:show',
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
  WORKSPACE_WRITE_FILE: 'zavorth:workspace:write-file',
  WORKSPACE_SEARCH_CONTENT: 'workspace:search-content',
  WORKSPACE_GET_DIFF: 'zavorth:workspace:get-diff',
  WORKSPACE_GIT_OP: 'zavorth:workspace:git-op',
  STUDIO_ROLLBACK: 'studio:rollback',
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
  MARKETPLACE_SET_TOOL_PERMISSION: 'zavorth:marketplace:set-tool-permission',
  MARKETPLACE_LIST_TOOL_PERMISSIONS: 'zavorth:marketplace:list-tool-permissions',
  PROVIDERS_SYNC: 'zavorth:providers:sync',
  PROVIDERS_SAVE: 'zavorth:providers:save',
  PROVIDERS_DELETE: 'zavorth:providers:delete',
  PROVIDERS_TEST: 'zavorth:providers:test',
  LOCALE_GET: 'zavorth:locale:get',
  LOCALE_SET: 'zavorth:locale:set',
  LOCALE_TRANSLATE: 'zavorth:locale:translate',
  SHELL_OPEN_PATH: 'zavorth:shell:open-path',
  SHELL_OPEN_EXTERNAL: 'zavorth:shell:open-external',
  FAVICON_RESOLVE: 'zavorth:favicon:resolve',
  BROWSER_FETCH_READER: 'zavorth:browser:fetch-reader',
  ATTACHMENT_SAVE_SESSION_FILE: 'zavorth:attachment:save-session-file',
  STUDIO_CONVERT_OFFICE_PDF: 'zavorth:studio:convert-office-pdf',
} as const;

export interface SessionAttachmentSavePayload {
  readonly sessionId?: string;
  readonly filename: string;
  readonly content: string;
}

export interface SessionAttachmentSaveResult {
  readonly ok: boolean;
  readonly filePath?: string;
  readonly error?: string;
}

export interface ShellOpenPathResult {
  readonly ok: boolean;
  readonly error?: string;
}

export interface FaviconResolveResult {
  readonly ok: boolean;
  readonly origin: string;
  readonly dataUrl: string | null;
}

export interface BrowserReaderOutgoingLink {
  readonly title: string;
  readonly url: string;
}

export interface BrowserReaderResult {
  readonly ok: boolean;
  readonly url: string;
  readonly finalUrl: string;
  readonly host: string;
  readonly statusCode: number;
  readonly frameBlocked: boolean;
  readonly frameBlockReason?: string;
  readonly title: string;
  readonly description?: string;
  readonly faviconUrl?: string;
  readonly heroImageUrl?: string;
  readonly paragraphs: readonly string[];
  readonly links: readonly BrowserReaderOutgoingLink[];
  readonly error?: string;
}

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

/** Cron job — matches the legacy `src/api/cron.ts` contract. */
export interface CronJob {
  readonly id: string;
  readonly name?: string | null;
  readonly prompt?: string | null;
  readonly schedule?: string | null;
  readonly model?: string | null;
  readonly provider?: string | null;
  readonly deliver?: string | null;
  readonly enabled: boolean;
  readonly state?: string | null;
  readonly last_run_at?: string | null;
  readonly last_error?: string | null;
  readonly next_run_at?: string | null;
  readonly dead_letter_count?: number | null;
  readonly no_agent?: boolean;
  readonly script?: string | null;
}

export interface CronJobCreatePayload {
  readonly prompt: string;
  readonly schedule: string;
  readonly name?: string;
  readonly model?: string;
  readonly provider?: string;
  readonly deliver?: string;
}

export interface CronJobUpdates {
  readonly name?: string | null;
  readonly prompt?: string | null;
  readonly schedule?: string | null;
  readonly model?: string | null;
  readonly provider?: string | null;
  readonly deliver?: string | null;
  readonly enabled?: boolean;
}

export interface CronDeliveryTarget {
  readonly id: string;
  readonly name: string;
  readonly home_env_var?: string | null;
  readonly home_target_set: boolean;
}

export interface CronBudgetOverview {
  readonly mode: string;
  readonly frozen: boolean;
  readonly dayKey: string;
  readonly activeLeasesCount: number;
  readonly counters: Readonly<Record<string, number>>;
  readonly limits: Readonly<Record<string, number>>;
}

/** Cron IPC channels. */
export const CRON_IPC_CHANNELS = {
  LIST: 'zavorth:cron:list',
  GET: 'zavorth:cron:get',
  CREATE: 'zavorth:cron:create',
  UPDATE: 'zavorth:cron:update',
  PAUSE: 'zavorth:cron:pause',
  RESUME: 'zavorth:cron:resume',
  TRIGGER: 'zavorth:cron:trigger',
  DELETE: 'zavorth:cron:delete',
  DELIVERY_TARGETS: 'zavorth:cron:delivery-targets',
  BUDGET: 'zavorth:cron:budget',
} as const;
