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

export interface WindowControlPayload {
  readonly action: 'minimize' | 'maximize' | 'close' | 'toggle-devtools';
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
}

export interface SetEffortPayload {
  readonly level: string;
}

export interface SetWorkspacePayload {
  readonly workspaceId: string;
  readonly workspaceName: string;
  readonly workspacePath?: string;
}

export interface SetPermissionPayload {
  readonly mode: string;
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
  readonly mode: 'live-gateway' | 'sovereign-local';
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

export const IPC_CHANNELS = {
  SYSTEM_GET_INFO: 'zavorth:system:get-info',
  WINDOW_CONTROL: 'zavorth:window:control',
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
} as const;
