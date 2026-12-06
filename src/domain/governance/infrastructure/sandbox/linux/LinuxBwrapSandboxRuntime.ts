import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import type {
  ISandboxRuntime,
  SandboxLanguage,
  SandboxRequest,
  SandboxResult,
  SandboxSecurityLevel,
} from '../ISandboxRuntime.js';

const execFileAsync = promisify(execFile);

const SENSITIVE_ENV_KEY_PATTERN = /(?:secret|token|password|credential|api[_-]?key|_key$)/i;
const BLOCKED_LOADER_ENV_KEYS = new Set<string>([
  'LD_PRELOAD',
  'LD_LIBRARY_PATH',
  'NODE_OPTIONS',
  'NODE_PATH',
  'PYTHONPATH',
  'PYTHONHOME',
  'SSH_AUTH_SOCK',
]);

const sandboxRequestSchema = z.object({
  code: z.string(),
  language: z.enum(['javascript', 'python', 'shell', 'wasm']),
  timeoutMs: z.number().int().positive().optional(),
  env: z.record(z.string(), z.string()).optional(),
});

export interface LinuxBwrapOptions {
  readonly workspaceDir?: string;
  readonly allowNetwork?: boolean;
  readonly defaultTimeoutMs?: number;
  readonly platform?: NodeJS.Platform;
}

export function sanitizeLinuxSandboxEnv(
  env?: Readonly<Record<string, string>>,
): Record<string, string> {
  const clean: Record<string, string> = {
    PATH: '/usr/local/bin:/usr/bin:/bin',
    HOME: '/tmp',
    LANG: 'C.UTF-8',
  };
  if (!env) return clean;
  for (const [key, value] of Object.entries(env)) {
    if (BLOCKED_LOADER_ENV_KEYS.has(key) || SENSITIVE_ENV_KEY_PATTERN.test(key)) {
      continue;
    }
    clean[key] = value;
  }
  return clean;
}

export function buildBwrapArguments(input: {
  readonly workspaceDir: string;
  readonly command: readonly string[];
  readonly allowNetwork?: boolean;
}): string[] {
  const args: string[] = [
    '--unshare-all',
    '--die-with-parent',
    '--new-session',
    '--ro-bind',
    '/usr',
    '/usr',
    '--ro-bind',
    '/bin',
    '/bin',
    '--ro-bind',
    '/lib',
    '/lib',
    '--proc',
    '/proc',
    '--dev',
    '/dev',
    '--tmpfs',
    '/tmp',
    '--bind',
    input.workspaceDir,
    '/workspace',
    '--chdir',
    '/workspace',
  ];
  if (input.allowNetwork) {
    args.push('--share-net');
  }
  args.push('--', ...input.command);
  return args;
}

function resolveLanguageCommand(language: SandboxLanguage, code: string): string[] {
  switch (language) {
    case 'javascript':
      return ['node', '-e', code];
    case 'python':
      return ['python3', '-c', code];
    case 'shell':
      return ['/bin/sh', '-c', code];
    case 'wasm':
      throw new Error('LinuxBwrapSandboxRuntime does not directly execute raw wasm modules.');
  }
}

/**
 * Linux Bubblewrap (`bwrap`) local-jail sandbox runtime mirroring the
 * isolation guarantees of WindowsAclSandboxRuntime.
 */
export class LinuxBwrapSandboxRuntime implements ISandboxRuntime {
  public readonly securityLevel: SandboxSecurityLevel = 'local-jail';
  private readonly options: LinuxBwrapOptions;

  constructor(options: LinuxBwrapOptions = {}) {
    this.options = options;
  }

  public async isAvailable(): Promise<boolean> {
    const targetPlatform = this.options.platform ?? os.platform();
    if (targetPlatform !== 'linux') return false;
    try {
      await execFileAsync('bwrap', ['--version'], { timeout: 3000 });
      return true;
    } catch {
      return false;
    }
  }

  public async execute(request: SandboxRequest): Promise<SandboxResult> {
    const startMs = Date.now();
    const parsed = sandboxRequestSchema.parse(request);
    const targetPlatform = this.options.platform ?? os.platform();

    if (targetPlatform !== 'linux') {
      return {
        stdout: '',
        stderr: `LinuxBwrapSandboxRuntime requires Linux (current platform: ${targetPlatform}).`,
        exitCode: 1,
        executionTimeMs: Date.now() - startMs,
        securityLevel: this.securityLevel,
        runtime: 'linux-bwrap',
      };
    }

    const workspaceDir =
      this.options.workspaceDir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'zv-bwrap-'));
    const command = resolveLanguageCommand(parsed.language, parsed.code);
    const bwrapArgs = buildBwrapArguments({
      workspaceDir,
      command,
      allowNetwork: this.options.allowNetwork,
    });
    const cleanEnv = sanitizeLinuxSandboxEnv(parsed.env);
    const timeoutMs = parsed.timeoutMs ?? this.options.defaultTimeoutMs ?? 30_000;

    try {
      const { stdout, stderr } = await execFileAsync('bwrap', bwrapArgs, {
        timeout: timeoutMs,
        env: cleanEnv,
      });
      return {
        stdout: stdout ?? '',
        stderr: stderr ?? '',
        exitCode: 0,
        executionTimeMs: Date.now() - startMs,
        securityLevel: this.securityLevel,
        runtime: 'linux-bwrap',
      };
    } catch (error: unknown) {
      const err = error as { stdout?: string; stderr?: string; code?: number; message?: string };
      return {
        stdout: err.stdout ?? '',
        stderr: err.stderr ?? err.message ?? 'bwrap execution failed',
        exitCode: typeof err.code === 'number' ? err.code : 1,
        executionTimeMs: Date.now() - startMs,
        securityLevel: this.securityLevel,
        runtime: 'linux-bwrap',
      };
    }
  }
}
