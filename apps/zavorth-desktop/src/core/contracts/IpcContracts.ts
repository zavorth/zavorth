/** Operating system the desktop runs on, named for the operator. */
export type SystemPlatform = 'Windows' | 'macOS' | 'Linux' | 'Other';

/** Processor architecture, named for the operator. */
export type SystemArchitecture = '64-bit' | '32-bit' | 'ARM 64-bit' | 'Other';

export interface SystemInfo {
  readonly platform: SystemPlatform;
  readonly architecture: SystemArchitecture;
  readonly electronVersion: string;
  readonly appVersion: string;
  readonly cpuPercent?: number;
  readonly memoryUsedMb?: number;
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
  readonly harnessId?: string;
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
  readonly profileName?: string | null;
  readonly tier?: string | null;
  readonly serverVersion?: string | null;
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
  readonly binaryBase64?: string;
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

export interface WorkspaceSearchHistoryPayload {
  readonly query: string;
  readonly limit?: number;
  readonly cwd?: string;
}

export interface WorkspaceSearchHistoryHit {
  readonly sessionId: string;
  readonly sessionTitle: string;
  readonly messageId: string;
  readonly role: string;
  readonly snippet: string;
  readonly score: number;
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
  | { readonly op: 'blame'; readonly cwd?: string; readonly filePath: string }
  | {
      readonly op: 'push';
      readonly cwd?: string;
      readonly remote?: string;
      readonly branch?: string;
      readonly setUpstream?: boolean;
    }
  | {
      readonly op: 'create-pr';
      readonly cwd?: string;
      readonly title: string;
      readonly body?: string;
      readonly base?: string;
      readonly draft?: boolean;
    }
  | {
      readonly op: 'list-issues';
      readonly cwd?: string;
      readonly limit?: number;
      readonly state?: 'open' | 'closed' | 'all';
    };

export interface WorkspaceGitIssueItem {
  readonly number: number;
  readonly title: string;
  readonly url: string;
  readonly state: string;
  readonly labels: readonly string[];
}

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
  readonly pushOutput?: string;
  readonly prUrl?: string;
  readonly issues?: readonly WorkspaceGitIssueItem[];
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
  readonly transport?: 'pty' | 'pipe';
  readonly degraded?: boolean;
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

/** Open a session in the user's own terminal emulator (external TUI). */
export interface OpenInTerminalRequest {
  readonly sessionId: string;
  readonly profile?: string;
  readonly cwd?: string;
}

export interface OpenInTerminalResult {
  readonly ok: boolean;
  readonly error?: string;
}

export interface SavedMessageRecord {
  readonly id: string;
  readonly orgId?: string;
  readonly sessionId: string;
  readonly role: 'user' | 'assistant' | 'system' | 'tool';
  readonly content: string;
  readonly timestamp: number;
  readonly clientId?: string;
  readonly author?: { readonly type: 'person' | 'agent' | 'system'; readonly id: string };
  readonly thoughts?: string;
  readonly toolCallsJson?: string;
  readonly metadataJson?: string | null;
}

export interface SavedSessionRecord {
  readonly id: string;
  readonly orgId?: string;
  readonly backend?: 'local' | 'gateway';
  readonly projectId?: string;
  readonly title: string;
  readonly isPinned: boolean;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly modelId?: string;
  readonly cwd?: string;
  readonly messages: readonly SavedMessageRecord[];
  readonly history?: SavedSessionHistory;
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

export type DesktopPluginSlotNameContract =
  | 'titlebar-right'
  | 'studio-toolbar'
  | 'browser-toolbar'
  | 'ide-statusbar'
  | 'sidebar-footer'
  | 'sidebar-nav';

export interface DiscoveredDesktopPluginSlot {
  readonly id: string;
  readonly slot: DesktopPluginSlotNameContract;
  readonly label: string;
  readonly order?: number;
  readonly htmlContent?: string;
}

export interface DiscoveredDesktopPluginTab {
  readonly id: string;
  readonly title: string;
  readonly order?: number;
  readonly htmlContent?: string;
}

export interface DiscoveredDesktopPlugin {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly permissions?: readonly string[];
  readonly pluginDir: string;
  readonly manifestPath: string;
  readonly slots: readonly DiscoveredDesktopPluginSlot[];
  readonly tabs: readonly DiscoveredDesktopPluginTab[];
}

export interface DesktopPluginProfilePayload {
  readonly schemaVersion: 'zavorth.desktop-profile/1';
  readonly disabledPluginIds: readonly string[];
  readonly updatedAt: string;
}

export interface DesktopPluginProfileSetPayload {
  readonly pluginId: string;
  readonly enabled: boolean;
}

export type MarketplaceToolPermissionsMap = Readonly<
  Record<string, Readonly<Record<string, 'allow' | 'approval' | 'deny'>>>
>;

export interface HarnessProviderModelDetail {
  readonly id: string;
  readonly name?: string;
  readonly reasoning?: boolean;
  readonly reasoningEfforts?: readonly string[];
  readonly contextLength?: number;
}

export interface HarnessProviderSummary {
  readonly id: string;
  readonly name?: string;
  readonly type?: string;
  readonly enabled: boolean;
  readonly hasCredential: boolean;
  readonly baseUrl?: string;
  readonly defaultModel?: string;
  readonly models?: readonly string[];
  readonly modelDetails?: readonly HarnessProviderModelDetail[];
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
  WORKSPACE_SEARCH_HISTORY: 'zavorth:workspace:search-history',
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
  TERMINAL_ATTACH: 'zavorth:terminal:attach',
  OPEN_IN_TERMINAL: 'zavorth:window:openInTerminal',
  ZOOM_GET: 'zavorth:zoom:get',
  ZOOM_SET_PERCENT: 'zavorth:zoom:set-percent',
  ZOOM_CHANGED: 'zavorth:zoom:changed',
  PREVIEW_REACH: 'zavorth:preview:reach',
  SESSION_LIST_ALL: 'zavorth:session:list-all',
  SESSION_SAVE: 'zavorth:session:save',
  SESSION_DELETE: 'zavorth:session:delete',
  SESSION_UPDATE_META: 'zavorth:session:update-meta',
  SESSION_GATEWAY_LIST: 'zavorth:session:gateway-list',
  SESSION_GATEWAY_CREATE: 'zavorth:session:gateway-create',
  SESSION_OPEN_POPOUT: 'zavorth:session:open-popout',
  MARKETPLACE_LIST_PLUGINS: 'zavorth:marketplace:list-plugins',
  MARKETPLACE_TOGGLE_PLUGIN: 'zavorth:marketplace:toggle-plugin',
  MARKETPLACE_LIST_SKILLS: 'zavorth:marketplace:list-skills',
  MARKETPLACE_TOGGLE_SKILL: 'zavorth:marketplace:toggle-skill',
  MARKETPLACE_ADD_CUSTOM: 'zavorth:marketplace:add-custom',
  MARKETPLACE_SET_TOOL_PERMISSION: 'zavorth:marketplace:set-tool-permission',
  MARKETPLACE_LIST_TOOL_PERMISSIONS: 'zavorth:marketplace:list-tool-permissions',
  TEMPLATES_CATALOG: 'zavorth:templates:catalog',
  TEMPLATES_DETAIL: 'zavorth:templates:detail',
  TEMPLATES_PLAN: 'zavorth:templates:plan',
  TEMPLATES_APPLY: 'zavorth:templates:apply',
  THEME_MOD_GET_ACTIVE: 'zavorth:theme-mod:get-active',
  THEME_MOD_CHANGED: 'zavorth:theme-mod:changed',
  DESKTOP_PLUGINS_LIST: 'zavorth:desktop-plugins:list',
  DESKTOP_PLUGINS_CHANGED: 'zavorth:desktop-plugins:changed',
  DESKTOP_PLUGIN_PROFILE_GET: 'zavorth:desktop-plugin-profile:get',
  DESKTOP_PLUGIN_PROFILE_SET: 'zavorth:desktop-plugin-profile:set',
  BACKEND_KERNEL_SNAPSHOT: 'zavorth:backend-kernel:snapshot',
  BACKEND_KERNEL_TOGGLE: 'zavorth:backend-kernel:toggle',
  BACKEND_KERNEL_RELOAD: 'zavorth:backend-kernel:reload',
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
  BROWSER_CAPTURE_PAGE: 'zavorth:browser:capture-page',
  BROWSER_DOWNLOADS_LIST: 'zavorth:browser:downloads-list',
  BROWSER_DOWNLOAD_OPEN: 'zavorth:browser:download-open',
  BROWSER_DOWNLOAD_REVEAL: 'zavorth:browser:download-reveal',
  BROWSER_DOWNLOAD_UPDATED: 'zavorth:browser:download-updated',
  ATTACHMENT_SAVE_SESSION_FILE: 'zavorth:attachment:save-session-file',
  STUDIO_CONVERT_OFFICE_PDF: 'zavorth:studio:convert-office-pdf',
  STUDIO_LAUNCH_STANDALONE_APP: 'zavorth:studio:launch-standalone-app',
  IDE_RUN_DIAGNOSTICS: 'zavorth:ide:run-diagnostics',
  IDE_LSP_STATUS: 'zavorth:ide:lsp-status',
  IDE_LSP_REQUEST: 'zavorth:ide:lsp-request',
  IDE_FORMAT_DOCUMENT: 'zavorth:ide:format-document',
  IDE_DEBUG_START: 'zavorth:ide:debug-start',
  IDE_DEBUG_STATUS: 'zavorth:ide:debug-status',
  IDE_DEBUG_STOP: 'zavorth:ide:debug-stop',
  IDE_INDEX_BUILD: 'zavorth:ide:index-build',
  IDE_INDEX_QUERY: 'zavorth:ide:index-query',
  WORKSPACE_WORKTREE_LIST: 'zavorth:workspace:worktree-list',
  WORKSPACE_WORKTREE_CREATE: 'zavorth:workspace:worktree-create',
  WORKSPACE_WORKTREE_MERGE: 'zavorth:workspace:worktree-merge',
  WORKSPACE_WORKTREE_REMOVE: 'zavorth:workspace:worktree-remove',
  WORKSPACE_GIT_STAGE: 'zavorth:workspace:git-stage',
  WORKSPACE_GIT_UNSTAGE: 'zavorth:workspace:git-unstage',
  WORKSPACE_GIT_DISCARD: 'zavorth:workspace:git-discard',
  WORKSPACE_GIT_COMMIT: 'zavorth:workspace:git-commit',
  WORKSPACE_GIT_BRANCHES: 'zavorth:workspace:git-branches',
  WORKSPACE_GIT_CHECKOUT: 'zavorth:workspace:git-checkout',
  WORKSPACE_GIT_BLAME_LINE: 'zavorth:workspace:git-blame-line',
  SYSTEM_OPEN_EXTERNAL: 'zavorth:system:open-external',
  SYSTEM_NOTIFICATION_SHOW: 'zavorth:system:notification-show',
  SYSTEM_NOTIFICATION_ACTIVATED: 'zavorth:system:notification-activated',
  FILES_OPEN_DIALOG: 'zavorth:files:open-dialog',
  CONVERSATION_CHANNEL_LIST: 'zavorth:conversation:channel-list',
  CONVERSATION_CHANNEL_UPSERT: 'zavorth:conversation:channel-upsert',
  CONVERSATION_MESSAGE_LIST: 'zavorth:conversation:message-list',
  CONVERSATION_MESSAGE_PAGE: 'zavorth:conversation:message-page',
  CONVERSATION_MESSAGE_UPSERT: 'zavorth:conversation:message-upsert',
  CONVERSATION_BACKUP_EXPORT: 'zavorth:conversation:backup-export',
  CONVERSATION_SUBMISSION_PRUNE: 'zavorth:conversation:submission-prune',
  CONVERSATION_OUTBOX_CLAIM: 'zavorth:conversation:outbox-claim',
  CONVERSATION_OUTBOX_MARK_RECONCILIATION: 'zavorth:conversation:outbox-mark-reconciliation',
  CONVERSATION_OUTBOX_LIST_RECOVERABLE: 'zavorth:conversation:outbox-list-recoverable',
  CONVERSATION_CHANNEL_READS_GET: 'zavorth:conversation:channel-reads-get',
  CONVERSATION_CHANNEL_READS_UPSERT: 'zavorth:conversation:channel-reads-upsert',
  CONVERSATION_THREAD_READS_GET: 'zavorth:conversation:thread-reads-get',
  CONVERSATION_THREAD_READS_UPSERT: 'zavorth:conversation:thread-reads-upsert',
  CONVERSATION_PRESENCE_LIST: 'zavorth:conversation:presence-list',
  CONVERSATION_PRESENCE_UPSERT: 'zavorth:conversation:presence-upsert',
  CONVERSATION_SUBMISSION_BEGIN: 'zavorth:conversation:submission-begin',
  CONVERSATION_SUBMISSION_COMPLETE: 'zavorth:conversation:submission-complete',
  CONVERSATION_SUBMISSION_FAIL: 'zavorth:conversation:submission-fail',
  FIND_IN_PAGE_START: 'zavorth:find:start',
  FIND_IN_PAGE_NEXT: 'zavorth:find:next',
  FIND_IN_PAGE_PREVIOUS: 'zavorth:find:previous',
  FIND_IN_PAGE_STOP: 'zavorth:find:stop',
  FIND_IN_PAGE_RESULT: 'zavorth:find:result',
  GATEWAY_SWITCH_ENDPOINT: 'zavorth:gateway:switchEndpoint',
  GATEWAY_LIST_ENDPOINTS: 'zavorth:gateway:listEndpoints',
  GATEWAY_PROBE_ENDPOINT: 'zavorth:gateway:probeEndpoint',
  GATEWAY_NATIVE_OAUTH_LOGIN: 'zavorth:gateway:nativeOauthLogin',
  PROFILE_SWITCH: 'zavorth:profile:switch',
  PROFILE_LIST: 'zavorth:profile:list',
  PROFILE_UPSERT: 'zavorth:profile:upsert',
  PROFILE_ENSURE_BACKEND: 'zavorth:profile:ensure-backend',
  PROFILE_TOUCH: 'zavorth:profile:touch',
  PROFILE_STOP: 'zavorth:profile:stop',
  SYSTEM_COMPUTER_USE_STATUS: 'zavorth:system:computer-use-status',
  SYSTEM_COMPUTER_USE_GRANT: 'zavorth:system:computer-use-grant',
  SYSTEM_LOGIN_ITEM_GET: 'zavorth:system:login-item-get',
  SYSTEM_LOGIN_ITEM_SET: 'zavorth:system:login-item-set',
  SYSTEM_KEEP_AWAKE_STATUS: 'zavorth:system:keep-awake-status',
  SYSTEM_KEEP_AWAKE_SET: 'zavorth:system:keep-awake-set',
  SYSTEM_WINDOW_INDICATOR_SET: 'zavorth:system:window-indicator-set',
  TERMINAL_LIST_BACKENDS: 'zavorth:terminal:list-backends',
  TERMINAL_SELECT_BACKEND: 'zavorth:terminal:select-backend',
  SYSTEM_POOL_LIMITS_GET: 'zavorth:system:pool-limits-get',
  SYSTEM_POOL_LIMITS_SET: 'zavorth:system:pool-limits-set',
  SYSTEM_POOL_STATUS: 'zavorth:system:pool-status',
  SYSTEM_SCREENSHOT_STATUS: 'zavorth:system:screenshot-status',
  SYSTEM_SCREENSHOT_SET: 'zavorth:system:screenshot-set',
  SYSTEM_CAPTURE_SCREEN: 'zavorth:system:capture-screen',
  SYSTEM_QUICK_ENTRY_STATUS: 'zavorth:system:quick-entry-status',
  SYSTEM_QUICK_ENTRY_SET: 'zavorth:system:quick-entry-set',
  SYSTEM_QUICK_ENTRY_ACTIVATED: 'zavorth:system:quick-entry-activated',
  SYSTEM_UNINSTALL_SUMMARY: 'zavorth:system:uninstall-summary',
  SYSTEM_UPDATES_STATUS: 'zavorth:system:updates-status',
  SYSTEM_HOST_PREFS_GET: 'zavorth:system:host-prefs-get',
  SYSTEM_HOST_PREFS_SET: 'zavorth:system:host-prefs-set',
  TERMINAL_POOL_STATUS: 'zavorth:terminal:pool-status',
  MCP_OAUTH_LISTEN: 'zavorth:mcp-oauth:listen',
  MCP_OAUTH_WAIT: 'zavorth:mcp-oauth:wait',
  MCP_OAUTH_CANCEL: 'zavorth:mcp-oauth:cancel',
  MARKETPLACE_PROBE_PLUGIN: 'zavorth:marketplace:probe-plugin',
  RADAR_PROBE_PROVIDER: 'zavorth:radar:probe-provider',
  RADAR_GET_SNAPSHOTS: 'zavorth:radar:get-snapshots',
  RADAR_PROBE_ALL: 'zavorth:radar:probe-all',
  MODEL_FOLDERS_LIST: 'zavorth:model-folders:list',
  MODEL_FOLDERS_SAVE: 'zavorth:model-folders:save',
  MODEL_FOLDERS_DELETE: 'zavorth:model-folders:delete',
  MODEL_FOLDERS_ASSIGN: 'zavorth:model-folders:assign',
  REQUEST_MICROPHONE_ACCESS: 'zavorth:requestMicrophoneAccess',
  ISLAND_GET_MODE: 'zavorth:island:get-mode',
  ISLAND_SET_MODE: 'zavorth:island:set-mode',
  ISLAND_TOGGLE: 'zavorth:island:toggle',
  ISLAND_UPDATE_RECT: 'zavorth:island:update-rect',
  ISLAND_STATE: 'zavorth:island:state',
  ISLAND_CONTROL: 'zavorth:island:control',
  ISLAND_MODE: 'zavorth:island:mode',
  ISLAND_HOVER: 'zavorth:island:hover',
  ISLAND_HOTKEYS_GET: 'zavorth:island:hotkeys:get',
  ISLAND_HOTKEYS_SET: 'zavorth:island:hotkeys:set',
  QUICK_ENTRY_SUBMIT: 'zavorth:quick-entry:submit',
  QUICK_ENTRY_DISMISS: 'zavorth:quick-entry:dismiss',
  QUICK_ENTRY_STATE: 'zavorth:quick-entry:state',
  QUICK_ENTRY_SHOWN: 'zavorth:quick-entry:shown',
  COMPANION_SUMMON: 'zavorth:companion:summon',
  COMPANION_DISMISS: 'zavorth:companion:dismiss',
  COMPANION_TOGGLE: 'zavorth:companion:toggle',
  COMPANION_RESIZE: 'zavorth:companion:resize',
  COMPANION_GET_STATE: 'zavorth:companion:get-state',
  COMPANION_DISPATCH_PROMPT: 'zavorth:companion:dispatch-prompt',
  COMPANION_DISPATCH_RESULT: 'zavorth:companion:dispatch-result',
  COMPANION_CANCEL: 'zavorth:companion:cancel',
  COMPANION_CAPTURE_SCREEN: 'zavorth:companion:capture-screen',
  COMPANION_READ_CAPTURE: 'zavorth:companion:read-capture',
  COMPANION_GET_SETTINGS: 'zavorth:companion:get-settings',
  COMPANION_UPDATE_SETTINGS: 'zavorth:companion:update-settings',
  COMPANION_SET_VOICE_MUTED: 'zavorth:companion:set-voice-muted',
  COMPANION_VOICE_MUTED: 'zavorth:companion:voice-muted',
  COMPANION_OPEN_IN_ZAVORTH: 'zavorth:companion:open-in-zavorth',
  COMPANION_CONTEXT: 'zavorth:companion:context',
  COMPANION_EVENT: 'zavorth:companion:event',
  COMPANION_ACTION: 'zavorth:companion:action',
  COMPANION_PUSH_EVENT: 'zavorth:companion:push-event',
  PET_OVERLAY_OPEN: 'zavorth:pet-overlay:open',
  PET_OVERLAY_CLOSE: 'zavorth:pet-overlay:close',
  PET_OVERLAY_SET_BOUNDS: 'zavorth:pet-overlay:set-bounds',
  PET_OVERLAY_IGNORE_MOUSE: 'zavorth:pet-overlay:ignore-mouse',
  PET_OVERLAY_SET_FOCUSABLE: 'zavorth:pet-overlay:set-focusable',
  PET_OVERLAY_STATE: 'zavorth:pet-overlay:state',
  PET_OVERLAY_CONTROL: 'zavorth:pet-overlay:control',
  INTRO_REVEAL_OPEN: 'zavorth:intro-reveal:open',
  INTRO_REVEAL_CLOSE: 'zavorth:intro-reveal:close',
  INTRO_REVEAL_SKIP: 'zavorth:intro-reveal:skip',
  INTRO_REVEAL_READY: 'zavorth:intro-reveal:ready',
  INTRO_REVEAL_CLOSED: 'zavorth:intro-reveal:closed',
  WAKE_INDICATOR_GET: 'zavorth:wake-indicator:get',
  WAKE_INDICATOR_SET: 'zavorth:wake-indicator:set',
  WAKE_INDICATOR_STATE: 'zavorth:wake-indicator:state',
  VOICE_START: 'zavorth:voice:start',
  VOICE_STOP: 'zavorth:voice:stop',
  VOICE_TOGGLE: 'zavorth:voice:toggle',
  VOICE_FRAME: 'zavorth:voice:frame',
  VOICE_FRAME_END: 'zavorth:voice:frame-end',
  VOICE_CONSENT_READ: 'zavorth:voice:consent:read',
  VOICE_CONSENT_GRANT: 'zavorth:voice:consent:grant',
  VOICE_COMMAND: 'zavorth:voice:command',
  VOICE_EVENT: 'zavorth:voice:event',
} as const;

export const GATEWAY_IPC_CHANNELS = {
  CONNECT: 'gateway:connect',
  DISCONNECT: 'gateway:disconnect',
  GET_STATE: 'gateway:get-state',
  GET_CONNECTION_METADATA: 'gateway:get-connection-metadata',
  WAIT_UNTIL_READY: 'gateway:wait-until-ready',
  GET_CAPABILITIES: 'gateway:get-capabilities',
  CALL: 'gateway:call',
  NOTIFY: 'gateway:notify',
  REALTIME_TICKET: 'gateway:realtime-ticket',
  SESSION_CREATE: 'gateway:session-create',
  SESSION_LIST: 'gateway:session-list',
  SESSION_HISTORY: 'gateway:session-history',
  SESSION_SEND: 'gateway:session-send',
  SESSION_CLOSE: 'gateway:session-close',
  SESSION_DELETE: 'gateway:session-delete',
  SESSION_REWIND: 'gateway:session-rewind',
  AGENTS_LIST: 'gateway:agents-list',
  GROUP_CREATE: 'gateway:group-create',
  GROUP_LIST: 'gateway:group-list',
  GROUP_UPDATE: 'gateway:group-update',
  GROUP_SET_LEADER: 'gateway:group-set-leader',
  GROUP_DELETE: 'gateway:group-delete',
  MCP_CATALOG: 'gateway:mcp-catalog',
  MCP_ADD_SERVER: 'gateway:mcp-add-server',
  MCP_TEST_SERVER: 'gateway:mcp-test-server',
  APPROVAL_PENDING: 'gateway:approval-pending',
  APPROVAL_RESPOND: 'gateway:approval-respond',
  SPEND_APPROVE: 'gateway:spend-approve',
  SPEND_STATUS: 'gateway:spend-status',
  COST_CAP_GET: 'gateway:cost-cap-get',
  COST_CAP_SET: 'gateway:cost-cap-set',
  COST_ESTIMATE: 'gateway:cost-estimate',
  EVENT: 'gateway:event',
  RESPONSE: 'gateway:response',
  SERVER_REQUEST: 'gateway:server-request',
  SERVER_RESPONSE: 'gateway:server-response',
  STATE_CHANGE: 'gateway:state-change',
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

// Merged convergence contracts from parallel branches
export interface OpenFilesRequest {
  readonly title?: string;
  readonly defaultPath?: string;
}

export interface NativePickedFile {
  readonly path: string;
  readonly name: string;
}

export type {
  FindInPageOptions,
  FindInPageStopAction,
  FindInPageResult,
} from '@zavorth/core';

export type OpenFilesResult =
  | { readonly status: 'selected'; readonly files: readonly NativePickedFile[] }
  | { readonly status: 'canceled' }
  | { readonly status: 'error'; readonly error: 'file_dialog_failed' };

export interface OpenExternalRequest {
  readonly url: string;
}

export type OpenExternalResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: 'invalid_url' | 'open_failed' };

export type SystemNotificationKind = 'turn-complete' | 'approval-required';

export type SystemNotificationActionId = 'approve' | 'deny';

export type SystemNotificationApprovalScope = 'once' | 'session' | 'duration' | 'always';

export interface SystemNotificationAction {
  readonly id: SystemNotificationActionId;
  readonly text: string;
}

export interface SystemNotificationRequest {
  readonly id: string;
  readonly kind: SystemNotificationKind;
  readonly title: string;
  readonly body: string;
  readonly sessionId: string;
  readonly serverRequestId?: string;
  readonly approvalId?: string;
  readonly defaultScope?: SystemNotificationApprovalScope;
  readonly detail?: string;
  readonly actions?: readonly SystemNotificationAction[];
}

export type SystemNotificationActivatedPayload = Omit<SystemNotificationRequest, 'actions'> & {
  readonly actionId?: SystemNotificationActionId;
};

export type SystemNotificationResult =
  | { readonly status: 'shown'; readonly id: string }
  | {
      readonly status: 'unsupported' | 'failed';
      readonly error:
        | 'notifications.unsupported'
        | 'notifications.invalid_request'
        | 'notifications.show_failed';
    };

export interface SavedSessionHistory {
  readonly hasMore: boolean;
  readonly nextBefore: { readonly createdAt: number; readonly id: string } | null;
}

export interface RadarEndpointDescriptor {
  readonly id: string;
  readonly label: string;
  readonly modelsUrl: string;
  readonly statusUrl?: string;
}

export interface ProviderRadarSnapshot {
  readonly provider: string;
  readonly label: string;
  readonly status: 'online' | 'degraded' | 'offline';
  readonly latencyMs: number | null;
  readonly modelCount: number;
  readonly models: readonly string[];
  readonly lastCheckedAt: string;
  readonly error?: string;
}

export interface ModelFolderRecord {
  readonly id: string;
  readonly label: string;
  readonly icon: string;
  readonly smartRule?: 'local' | 'reasoning' | null;
  readonly modelIds: readonly string[];
  readonly updatedAt: number;
}

export type ExecutionIsolationMode = 'direct' | 'temp-worktree' | 'docker' | 'wsl';

export interface HostRuntimePreferences {
  readonly repoScanEnabled: boolean;
  readonly fileReadMaxChars: number;
  readonly allowPrivateUrls: boolean;
  readonly useRealProfile: boolean;
  readonly isolationMode: ExecutionIsolationMode;
  readonly persistentShell: boolean;
  readonly redactSecrets: boolean;
}

export interface TerminalPoolStatus {
  readonly activeCount: number;
  readonly maxBackends: number;
  readonly idleMs: number;
  readonly sessionIds: readonly string[];
}

export interface GatewayEndpointDescriptor {
  readonly id: string;
  readonly label: string;
  readonly url: string;
  readonly port: number;
  readonly kind?: 'local' | 'remote' | 'cloud' | 'ssh';
  readonly isDefault?: boolean;
}

export interface GatewaySwitchRequest {
  readonly url: string;
  readonly port?: number;
}

export interface GatewaySwitchResult {
  readonly ok: boolean;
  readonly status: GatewayStatusPayload;
  readonly rolledBack?: boolean;
  readonly errorCode?: string;
}

export interface GatewayEndpointProbeResult {
  readonly ok: boolean;
  readonly url: string;
  readonly latencyMs?: number;
  readonly errorCode?: string;
}

/** SSH endpoint facts for a profile reached through an OpenSSH tunnel. */
export interface SshProfileConfig {
  readonly host: string;
  readonly user?: string;
  readonly port?: number;
  readonly identityFile?: string;
  readonly remotePath?: string;
  readonly remoteProfile?: string;
}

export interface ProfileUpsertRequest {
  readonly id: string;
  readonly label: string;
  readonly url: string;
  readonly kind?: 'local' | 'remote' | 'cloud' | 'ssh';
  readonly managedLocal?: boolean;
  readonly ssh?: SshProfileConfig;
  readonly headers?: Readonly<Record<string, string>>;
  readonly org?: string;
  readonly authMode?: 'token' | 'oauth';
}

export interface ComputerUseHostStatus {
  readonly platform: string;
  readonly platformSupported: boolean;
  readonly screenCaptureAvailable: boolean;
  readonly accessibilityStatus: 'granted' | 'denied' | 'unknown' | 'not-required';
  readonly screenAccessStatus: 'granted' | 'denied' | 'unknown' | 'restricted';
  readonly ready: boolean;
}

export interface TerminalBackendHostInfo {
  readonly name: string;
  readonly label: string;
  readonly description: string;
  readonly status: 'ready' | 'needs_setup' | 'unavailable';
  readonly active: boolean;
  readonly executable?: string;
}

export interface TerminalBackendsHostResponse {
  readonly active: string;
  readonly backends: readonly TerminalBackendHostInfo[];
}

export interface PoolLimitsConfig {
  readonly maxBackends: number;
  readonly idleMs: number;
}

export interface ScreenshotHostStatus {
  readonly enabled: boolean;
  readonly state: 'ready' | 'screen-permission' | 'unavailable';
  readonly sourcesCount: number;
}

export interface ScreenCaptureResult {
  readonly ok: boolean;
  readonly thumbnailDataUrl?: string;
  readonly byteSize?: number;
  readonly errorCode?: string;
}

/** Renderer request to open one chat transcript in its own native window. */
export interface ChatPopoutOpenPayload {
  readonly sessionId: string;
}

export interface ChatPopoutOpenResult {
  readonly ok: boolean;
  readonly error?: string;
}

export interface QuickEntryHostStatus {
  readonly enabled: boolean;
  readonly shortcut: string;
  readonly registered: boolean;
  readonly errorCode?:
    | 'quick_entry.unavailable'
    | 'quick_entry.registration_failed'
    | 'quick_entry.persistence_failed'
    | 'quick_entry.rollback_failed';
}

export interface UninstallHostSummary {
  readonly available: boolean;
  readonly agentInstalled: boolean;
}

export interface ManagedUpdateHostStatus {
  readonly supported: boolean;
  readonly currentVersion: string;
  readonly channel: string;
}

export interface PluginRepoProbeResult {
  readonly ok: boolean;
  readonly identifier: string;
  readonly hasAgentManifest: boolean;
  readonly hasDesktopEntry: boolean;
  readonly errorCode?: string;
}

export interface ProfileDescriptor {
  readonly id: string;
  readonly label: string;
  readonly url?: string;
  readonly kind?: 'local' | 'remote' | 'cloud' | 'ssh';
  readonly managedLocal?: boolean;
  readonly isDefault?: boolean;
}

export interface NativeOauthLoginResult {
  readonly ok: boolean;
  readonly provider?: string;
  readonly userId?: string;
  readonly errorCode?: string;
  readonly error?: string;
}

export interface ProfileEnsureBackendRequest {
  readonly profileId: string;
  readonly priority?: 'foreground' | 'background';
  readonly timeoutMs?: number;
}

export interface ProfileEnsureBackendResult {
  readonly ok: boolean;
  readonly profileId: string;
  readonly poolKey?: string;
  readonly mode?: 'local-process' | 'remote-descriptor';
  readonly url?: string;
  readonly pid?: number;
  readonly errorCode?: string;
  readonly error?: string;
}

export interface ProfileBackendPoolEntryStatus {
  readonly key: string;
  readonly kind: 'local-process' | 'remote-descriptor';
  readonly profileId?: string;
  readonly url?: string;
  readonly pid?: number;
  readonly lastActiveAt: number;
  readonly spawnPriority: 'foreground' | 'background';
}

export interface ProfileBackendPoolStatus {
  readonly limits: PoolLimitsConfig;
  readonly activeSlots: number;
  readonly queuedCount: number;
  readonly spawnedCount: number;
  readonly descriptorCount: number;
  readonly keys: readonly string[];
  readonly entries: readonly ProfileBackendPoolEntryStatus[];
}

export interface ProfileSwitchResult {
  readonly ok: boolean;
  readonly profileId: string;
  readonly rolledBack?: boolean;
  readonly errorCode?: string;
  readonly status?: GatewayStatusPayload;
}

export const SURFACE_IPC_CHANNELS = {
  OPEN: 'surface:open',
  HIDE: 'surface:hide',
  CLOSE: 'surface:close',
  UPDATE_GEOMETRY: 'surface:updateGeometry',
  SET_ALWAYS_ON_TOP: 'surface:setAlwaysOnTop',
  LIST: 'surface:list',
  FOCUS: 'surface:focus',
  LIFECYCLE: 'surface:lifecycle',
  GET_BOOTSTRAP: 'surface:getBootstrap',
  UPDATE_PAYLOAD: 'surface:updatePayload',
  PAYLOAD_UPDATED: 'surface:payloadUpdated',
  ACTION: 'surface:action',
  ACTION_EVENT: 'surface:actionEvent',
  ACTION_RESULT: 'surface:actionResult',
} as const;

export interface SurfaceBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface SurfaceOpenSpec {
  readonly id: string;
  readonly type?: 'island' | 'hud' | 'companion' | 'quick-entry' | 'wake-indicator';
  readonly surfaceType?: 'island' | 'hud' | 'companion' | 'quick-entry' | 'wake-indicator';
  readonly width: number;
  readonly height: number;
  readonly x?: number;
  readonly y?: number;
  readonly alwaysOnTop?: boolean;
  readonly focusable?: boolean;
  readonly transparent?: boolean;
  readonly payload?: Readonly<Record<string, unknown>>;
}

export interface SurfaceBootstrapPayload {
  readonly id: string;
  readonly type: string;
  readonly payload: Readonly<Record<string, unknown>>;
}

export interface SurfaceActionDispatch {
  readonly id: string;
  readonly requestId: string;
  readonly type: string;
  readonly action: string;
  readonly data?: Readonly<Record<string, unknown>>;
}

export interface SurfaceActionResult {
  readonly requestId: string;
  readonly result: SurfaceOperationResult;
}

export interface SurfaceManagedDescriptor {
  readonly id: string;
  readonly type: string;
  readonly visible: boolean;
  readonly alwaysOnTop: boolean;
  readonly bounds: SurfaceBounds;
  readonly focused: boolean;
}

export type SurfaceOperationResult<T = unknown> =
  | ({ readonly ok: true; readonly id: string } & T)
  | { readonly ok: false; readonly id?: string; readonly error: string };

export const SECRET_IPC_CHANNELS = {
  SET: 'secrets:set',
  GET: 'secrets:get',
  DELETE: 'secrets:delete',
  LIST: 'secrets:list',
  CAPABILITY: 'secrets:capability',
} as const;
