export type SandboxSecurityLevel = 'local-jail' | 'container' | 'microvm' | 'wasm';
export type SandboxLanguage = 'javascript' | 'python' | 'shell' | 'wasm';

export interface SandboxRequest {
  code: string;
  language: SandboxLanguage;
  timeoutMs?: number;
  env?: Record<string, string>;
}

export interface SandboxResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  executionTimeMs: number;
  securityLevel: SandboxSecurityLevel;
  runtime: string;
}

export interface SandboxServeRequest {
  sessionId: string;
  command: string;
  args?: string[];
  port: number;
  host?: '127.0.0.1';
  workspaceDir: string;
  language?: SandboxLanguage;
  env?: Record<string, string>;
  ttlMs?: number;
  userApproved?: boolean;
  allowedDomains?: string[];
}

export interface SandboxServeProcess {
  sessionId: string;
  processId: string;
  port: number;
  host: string;
  url: string;
  proxyUrl?: string;
  status: 'starting' | 'running' | 'stopped' | 'error' | 'expired';
  startedAt: string;
  expiresAt: string;
  securityLevel: SandboxSecurityLevel;
  runtime: string;
  containerId?: string | null;
  pid?: number | null;
  egressEventsCount: number;
}

export interface ISandboxRuntime {
  readonly securityLevel: SandboxSecurityLevel;
  isAvailable?(): boolean | Promise<boolean>;
  execute(request: SandboxRequest): Promise<SandboxResult>;
  serve?(request: SandboxServeRequest): Promise<SandboxServeProcess>;
  stopServe?(sessionId: string): Promise<boolean>;
  listActiveServers?(): SandboxServeProcess[];
}
