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
  'DYLD_INSERT_LIBRARIES',
  'DYLD_LIBRARY_PATH',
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

export interface MacSeatbeltOptions {
  readonly workspaceDir?: string;
  readonly allowNetwork?: boolean;
  readonly defaultTimeoutMs?: number;
  readonly platform?: NodeJS.Platform;
}

export function sanitizeMacSandboxEnv(
  env?: Readonly<Record<string, string>>,
): Record<string, string> {
  const clean: Record<string, string> = {
    PATH: '/usr/local/bin:/usr/bin:/bin',
    HOME: '/tmp',
    LANG: 'en_US.UTF-8',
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

/** Builds a deny-default macOS Seatbelt (SBPL) profile scoped to the workspace directory. */
export function buildSeatbeltProfile(input: {
  readonly workspaceDir: string;
  readonly allowNetwork?: boolean;
}): string {
  const escapedDir = input.workspaceDir.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const lines = [
    '(version 1)',
    '(deny default)',
    '(allow process-exec)',
    '(allow process-fork)',
    '(allow file-read* (subpath "/usr") (subpath "/bin") (subpath "/System/Library") (subpath "/Library"))',
    `(allow file-read* file-write* (subpath "${escapedDir}") (subpath "/tmp") (subpath "/private/tmp"))`,
  ];
  if (input.allowNetwork) {
    lines.push('(allow network*)');
  }
  return lines.join('\n');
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
      throw new Error('MacSeatbeltSandboxRuntime does not directly execute raw wasm modules.');
  }
}

/**
 * macOS Seatbelt (`sandbox-exec`) local-jail sandbox runtime mirroring the
 * isolation guarantees of WindowsAclSandboxRuntime.
 */
export class MacSeatbeltSandboxRuntime implements ISandboxRuntime {
  public readonly securityLevel: SandboxSecurityLevel = 'local-jail';
  private readonly options: MacSeatbeltOptions;

  constructor(options: MacSeatbeltOptions = {}) {
    this.options = options;
  }

  public async isAvailable(): Promise<boolean> {
    const targetPlatform = this.options.platform ?? os.platform();
    if (targetPlatform !== 'darwin') return false;
    try {
      await execFileAsync('/usr/bin/sandbox-exec', ['-n', 'no-network', '/usr/bin/true'], {
        timeout: 3000,
      });
      return true;
    } catch {
      return false;
    }
  }

  public async execute(request: SandboxRequest): Promise<SandboxResult> {
    const startMs = Date.now();
    const parsed = sandboxRequestSchema.parse(request);
    const targetPlatform = this.options.platform ?? os.platform();

    if (targetPlatform !== 'darwin') {
      return {
        stdout: '',
        stderr: `MacSeatbeltSandboxRuntime requires macOS (current platform: ${targetPlatform}).`,
        exitCode: 1,
        executionTimeMs: Date.now() - startMs,
        securityLevel: this.securityLevel,
        runtime: 'macos-seatbelt',
      };
    }

    const workspaceDir =
      this.options.workspaceDir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'zv-seatbelt-'));
    const profile = buildSeatbeltProfile({
      workspaceDir,
      allowNetwork: this.options.allowNetwork,
    });
    const command = resolveLanguageCommand(parsed.language, parsed.code);
    const cleanEnv = sanitizeMacSandboxEnv(parsed.env);
    const timeoutMs = parsed.timeoutMs ?? this.options.defaultTimeoutMs ?? 30_000;

    try {
      const { stdout, stderr } = await execFileAsync(
        '/usr/bin/sandbox-exec',
        ['-p', profile, ...command],
        {
          cwd: workspaceDir,
          timeout: timeoutMs,
          env: cleanEnv,
        },
      );
      return {
        stdout: stdout ?? '',
        stderr: stderr ?? '',
        exitCode: 0,
        executionTimeMs: Date.now() - startMs,
        securityLevel: this.securityLevel,
        runtime: 'macos-seatbelt',
      };
    } catch (error: unknown) {
      const err = error as { stdout?: string; stderr?: string; code?: number; message?: string };
      return {
        stdout: err.stdout ?? '',
        stderr: err.stderr ?? err.message ?? 'sandbox-exec execution failed',
        exitCode: typeof err.code === 'number' ? err.code : 1,
        executionTimeMs: Date.now() - startMs,
        securityLevel: this.securityLevel,
        runtime: 'macos-seatbelt',
      };
    }
  }
}
