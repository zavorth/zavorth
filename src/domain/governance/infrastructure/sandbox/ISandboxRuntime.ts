import { z } from 'zod';

export type SandboxSecurityLevel = 'local-jail' | 'container' | 'microvm' | 'wasm';
export type SandboxLanguage = 'javascript' | 'python' | 'shell' | 'wasm';

export interface SandboxRequest {
  code: string;
  language: SandboxLanguage;
  timeoutMs?: number;
  env?: Record<string, string>;
  /** Governed opt-in for executing low-risk code in the local jail. */
  allowTrustedLocalJail?: boolean;
  /** Base64 WebAssembly module used when `language` is `wasm`. */
  wasmModule?: string;
  wasmExport?: string | null;
  wasmArgs?: number[];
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

/**
 * Options for opening a graphical desktop session (Xvfb + VNC) inside a
 * sandbox runtime. One agent identity maps to one persistent desktop
 * session; the TTL governs the session lifetime.
 */
export const desktopSessionOptionsSchema = z
  .object({
    /** Owning agent/spark identity — the session registry key. */
    agentId: z.string().min(1),
    /** Session lifetime in milliseconds; runtimes apply their default when omitted. */
    ttlMs: z.number().int().positive().optional(),
  })
  .strict();

export type DesktopSessionOptions = z.infer<typeof desktopSessionOptionsSchema>;

/**
 * Handle for a live graphical desktop session: the loopback VNC endpoint a
 * viewer connects to, the X display identity of the session inside the
 * sandbox, and the TTL currently applied to it.
 */
export const desktopSessionHandleSchema = z
  .object({
    /** Loopback-only VNC endpoint (e.g. `vnc://127.0.0.1:4321`). */
    vncUrl: z.string().min(1),
    /** X display identifier of the session inside the sandbox (e.g. `:1`). */
    display: z.string().min(1),
    /** TTL in milliseconds applied at open/refresh time. */
    ttlMs: z.number().int().positive(),
    /** Owning agent/spark identity. */
    agentId: z.string().min(1),
  })
  .strict();

export type DesktopSessionHandle = z.infer<typeof desktopSessionHandleSchema>;

export interface ISandboxRuntime {
  readonly securityLevel: SandboxSecurityLevel;
  isAvailable?(): boolean | Promise<boolean>;
  execute(request: SandboxRequest): Promise<SandboxResult>;
  serve?(request: SandboxServeRequest): Promise<SandboxServeProcess>;
  stopServe?(sessionId: string): Promise<boolean>;
  listActiveServers?(): SandboxServeProcess[];
  /**
   * Optional: open a persistent graphical desktop session (Xvfb + VNC) for
   * an agent/spark. Optional on purpose so runtimes without graphical
   * support (Docker one-shot, Firecracker, wasm, local-jail) keep compiling
   * unchanged. Same agentId reuses the live session with a refreshed TTL;
   * TTL expiry destroys the underlying container.
   */
  openDesktop?(options: DesktopSessionOptions): Promise<DesktopSessionHandle>;
}
