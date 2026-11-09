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

export const IPC_CHANNELS = {
  SYSTEM_GET_INFO: 'zavorth:system:get-info',
  WINDOW_CONTROL: 'zavorth:window:control',
  AGENT_DISPATCH_PROMPT: 'zavorth:agent:dispatch',
  AGENT_STREAM_EVENT: 'zavorth:agent:stream',
  DEVSERVER_LIST: 'zavorth:devserver:list',
  WORKSPACE_LIST_PROJECTS: 'zavorth:workspace:list-projects',
  WORKSPACE_OPEN_DIALOG: 'zavorth:workspace:open-dialog',
  WORKSPACE_ADD_PROJECT: 'zavorth:workspace:add-project',
  WORKSPACE_DELETE_PROJECT: 'zavorth:workspace:delete-project',
  WORKSPACE_OPEN_EXPLORER: 'zavorth:workspace:open-explorer',
} as const;
