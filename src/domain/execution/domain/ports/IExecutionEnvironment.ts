import type { ExecutionTargetKind } from '@zavorth/core';

export interface EnvironmentFileStat {
  readonly isFile: boolean;
  readonly isDirectory: boolean;
  readonly sizeBytes: number;
  readonly mtimeMs: number;
}

export interface EnvironmentExecRequest {
  readonly command: string;
  readonly args?: readonly string[];
  readonly cwd?: string;
  readonly timeoutMs?: number;
  readonly env?: Readonly<Record<string, string>>;
}

export interface EnvironmentExecResult {
  readonly stdout: string;
  readonly stderr: string;
  readonly exitCode: number;
  readonly durationMs: number;
}

export interface IEnvironmentPathCodec {
  /** Resolves and validates a path inside the environment workspace root (anti-TOCTOU). */
  resolveContainedPath(inputPath: string, requireExisting?: boolean): string;
  /** Returns the canonical normalized workspace root. */
  getWorkspaceRoot(): string;
}

export interface IEnvironmentFsPort {
  readFile(inputPath: string): Promise<string>;
  writeFile(inputPath: string, content: string): Promise<void>;
  stat(inputPath: string): Promise<EnvironmentFileStat>;
  exists(inputPath: string): Promise<boolean>;
  listDirectory(inputPath: string): Promise<readonly string[]>;
}

export interface IEnvironmentProcessPort {
  /** Executes a command with explicit argv (never unrestricted `shell: true`). */
  execArgv(request: EnvironmentExecRequest): Promise<EnvironmentExecResult>;
}

/**
 * Agnostic physical containment boundary for Local, WSL2, SSH, Container,
 * and NodeMesh execution targets.
 */
export interface IExecutionEnvironment {
  readonly environmentId: string;
  readonly kind: ExecutionTargetKind;
  readonly paths: IEnvironmentPathCodec;
  readonly fs: IEnvironmentFsPort;
  readonly process: IEnvironmentProcessPort;
}
