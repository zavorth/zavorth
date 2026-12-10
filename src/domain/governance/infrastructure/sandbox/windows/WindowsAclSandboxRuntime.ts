import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { z } from 'zod';
import type {
  ISandboxRuntime,
  SandboxLanguage,
  SandboxRequest,
  SandboxResult,
  SandboxSecurityLevel,
} from '../ISandboxRuntime.js';
import {
  WindowsAclDoctor,
  WindowsAclErrorCode,
  WindowsAclSandboxError,
  WindowsPowerShellWin32Driver,
  assertDisjointSandboxPaths,
  deriveWorkspaceWriteSid,
  deriveTempWriteSid,
  type IWindowsIsolationDriver,
  type WindowsAclMode,
} from './WindowsAclDoctor.js';
import { logger } from '../../../../../logger.js';

const BLOCKED_ENV_KEYS = new Set<string>([
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY',
  'AWS_SESSION_TOKEN',
  'GITHUB_TOKEN',
  'GH_TOKEN',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'DATABASE_URL',
  'POSTGRES_PASSWORD',
  'MYSQL_PWD',
  'SSH_AUTH_SOCK',
  'ZAVORTH_AUTH_SECRET',
  'NODE_OPTIONS',
  'NODE_PATH',
  'PERL5LIB',
  'PYTHONPATH',
  'PYTHONHOME',
]);

const SENSITIVE_KEY_SUBSTRING_PATTERN = /(?:secret|token|password|credential|api[_-]?key|_key$)/i;

const sandboxRequestSchema = z.object({
  code: z.string(),
  language: z.enum(['javascript', 'python', 'shell', 'wasm']),
  timeoutMs: z.number().int().positive().optional(),
  maxMemoryMb: z.number().int().positive().optional(),
  env: z.record(z.string(), z.string()).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  wasmModule: z.string().optional(),
  wasmExport: z.string().nullable().optional(),
  wasmArgs: z.array(z.number()).optional(),
});

export interface WindowsAclSandboxResult extends SandboxResult {
  readonly executionId: string;
  readonly durationMs: number;
  readonly timedOut?: boolean;
  readonly error?: string;
  readonly daclBackupRestored?: boolean;
}

export interface WindowsAclSandboxRuntimeOptions {
  readonly driver?: IWindowsIsolationDriver;
  readonly doctor?: WindowsAclDoctor;
  readonly defaultTimeoutMs?: number;
  readonly maxMemoryMb?: number;
  readonly baseStorageDir?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly platform?: NodeJS.Platform;
}

export interface WindowsAclExecutionOptions {
  readonly workspaceDir?: string;
  readonly mode?: WindowsAclMode;
  readonly keepWorkspaceOnSuccess?: boolean;
  readonly commandOverride?: {
    readonly executable: string;
    readonly args: readonly string[];
  };
}

export class WindowsAclSandboxRuntime implements ISandboxRuntime {
  public readonly securityLevel: SandboxSecurityLevel = 'local-jail';

  private readonly driver: IWindowsIsolationDriver;
  private readonly doctor: WindowsAclDoctor;
  private readonly defaultTimeoutMs: number;
  private readonly defaultMaxMemoryMb: number;
  private readonly baseStorageDir: string;
  private readonly env: NodeJS.ProcessEnv;
  private readonly platform: NodeJS.Platform;

  public constructor(options?: WindowsAclSandboxRuntimeOptions) {
    this.env = options?.env ?? process.env;
    this.platform = options?.platform ?? process.platform;
    this.driver = options?.driver ?? new WindowsPowerShellWin32Driver({ env: this.env, platform: this.platform });
    this.doctor = options?.doctor ?? new WindowsAclDoctor({ driver: this.driver, env: this.env });
    this.defaultTimeoutMs = options?.defaultTimeoutMs ?? 30_000;
    this.defaultMaxMemoryMb = options?.maxMemoryMb ?? 512;

    const baseEnvDir = this.env['LOCALAPPDATA'] || this.env['TEMP'] || process.cwd();
    this.baseStorageDir = options?.baseStorageDir
      ? path.resolve(options.baseStorageDir)
      : path.join(baseEnvDir, 'zavorth', 'sandboxes');
  }

  public isAvailable(): boolean {
    if (this.platform !== 'win32') {
      return false;
    }
    return this.doctor.isSupportedSync();
  }

  public async execute(request: SandboxRequest): Promise<WindowsAclSandboxResult> {
    return this.executeWithAcl(request, {});
  }

  public async executeWithAcl(
    request: SandboxRequest,
    options: WindowsAclExecutionOptions,
  ): Promise<WindowsAclSandboxResult> {
    const validatedRequest = sandboxRequestSchema.parse(request);

    if (this.platform !== 'win32') {
      throw new WindowsAclSandboxError(
        WindowsAclErrorCode.OS_NOT_SUPPORTED,
        `Windows ACL isolation cannot run on non-Windows platform '${this.platform}'.`,
        'Run on Windows 10/11 or Windows Server with NTFS and PowerShell 5.1+, or configure a container runtime.',
      );
    }

    if (validatedRequest.language === 'wasm') {
      throw new WindowsAclSandboxError(
        WindowsAclErrorCode.UNSUPPORTED_LANGUAGE,
        'Wasm execution is not supported by the Windows ACL jail runtime; use a dedicated WebAssembly runtime.',
        'Use the Wasm sandbox runtime or configure a container-based execution tier.',
      );
    }

    const isAvailable = this.isAvailable();
    if (!isAvailable) {
      throw new WindowsAclSandboxError(
        WindowsAclErrorCode.DRIVER_UNAVAILABLE,
        'Windows ACL sandbox driver is unavailable on this host (missing PowerShell or NTFS capabilities).',
        'Verify PowerShell 5.1+ is in PATH and the target filesystem supports NTFS DACL modification.',
      );
    }

    const executionId = `win-acl-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const mode: WindowsAclMode = options.mode ?? 'workspace-write';
    const timeoutMs = validatedRequest.timeoutMs ?? this.defaultTimeoutMs;
    const maxMemoryMb = validatedRequest.maxMemoryMb ?? this.defaultMaxMemoryMb;

    let isEphemeralWorkspace = false;
    let workspaceDir: string;

    if (options.workspaceDir) {
      workspaceDir = path.resolve(options.workspaceDir);
      if (!fs.existsSync(workspaceDir)) {
        fs.mkdirSync(workspaceDir, { recursive: true });
      }
    } else {
      isEphemeralWorkspace = true;
      workspaceDir = path.join(this.baseStorageDir, executionId, 'workspace');
      fs.mkdirSync(workspaceDir, { recursive: true });
    }

    const tempDir = path.join(this.baseStorageDir, executionId, 'temp');
    fs.mkdirSync(tempDir, { recursive: true });

    assertDisjointSandboxPaths(workspaceDir, tempDir);

    const scriptDetails = this.prepareScript(workspaceDir, validatedRequest.code, validatedRequest.language);

    const executable = options.commandOverride?.executable ?? scriptDetails.executable;
    const args = options.commandOverride?.args ?? scriptDetails.args;

    const sanitizedEnv = this.sanitizeEnvironment(validatedRequest.env, tempDir);

    const writeSid = deriveWorkspaceWriteSid(workspaceDir);
    const tempWriteSid = deriveTempWriteSid(tempDir);
    const lockDir = path.join(this.baseStorageDir, 'locks');
    const backupDir = path.join(this.baseStorageDir, 'backups');

    let daclRestored = false;
    const startTime = Date.now();

    try {
      const execResult = await this.driver.runConfined({
        runId: executionId,
        mode,
        workspaceDir,
        privateTempDir: tempDir,
        writeSid,
        tempWriteSid,
        command: executable,
        args,
        env: sanitizedEnv,
        timeoutMs,
        lockDir,
        backupDir,
        keepWorkspaceGrant: Boolean(options.keepWorkspaceOnSuccess),
      });

      daclRestored = execResult.daclBackupRestored;
      const durationMs = Date.now() - startTime;

      return {
        executionId,
        stdout: execResult.stdout,
        stderr: execResult.stderr,
        exitCode: execResult.exitCode ?? (execResult.timedOut ? -1 : 0),
        executionTimeMs: durationMs,
        durationMs,
        securityLevel: this.securityLevel,
        runtime: 'windows-acl-jail',
        timedOut: execResult.timedOut,
        error: execResult.timedOut ? `Execution timed out after ${timeoutMs}ms` : undefined,
        daclBackupRestored: daclRestored,
      };
    } catch (error: unknown) {
      if (error instanceof WindowsAclSandboxError) {
        throw error;
      }
      const message = error instanceof Error ? error.message : String(error);
      throw new WindowsAclSandboxError(
        WindowsAclErrorCode.PROCESS_SPAWN_FAILED,
        `Windows ACL execution failed: ${message}`,
        'Check system event logs, PowerShell execution policies, and NTFS permissions.',
        500,
        [{ code: 'PROCESS_SPAWN_FAILED', message }],
      );
    } finally {
      if (fs.existsSync(tempDir)) {
        try {
          fs.rmSync(tempDir, { recursive: true, force: true });
        } catch (error) { logger.debug('Swallow temp directory removal errors during cleanup', error); }
      }

      if (isEphemeralWorkspace && !options.keepWorkspaceOnSuccess) {
        const rootExecutionDir = path.join(this.baseStorageDir, executionId);
        if (fs.existsSync(rootExecutionDir)) {
          try {
            fs.rmSync(rootExecutionDir, { recursive: true, force: true });
          } catch (error) { logger.debug('Swallow ephemeral directory removal errors during cleanup', error); }
        }
      }
    }
  }

  private prepareScript(
    workspaceDir: string,
    code: string,
    language: SandboxLanguage,
  ): { executable: string; args: readonly string[] } {
    switch (language) {
      case 'javascript': {
        const scriptPath = path.join(workspaceDir, 'script.js');
        fs.writeFileSync(scriptPath, code, 'utf8');
        return {
          executable: process.execPath,
          args: [scriptPath],
        };
      }
      case 'python': {
        const scriptPath = path.join(workspaceDir, 'script.py');
        fs.writeFileSync(scriptPath, code, 'utf8');
        const pythonExe = this.resolvePythonExecutable();
        return {
          executable: pythonExe,
          args: [scriptPath],
        };
      }
      case 'shell': {
        const scriptPath = path.join(workspaceDir, 'script.cmd');
        fs.writeFileSync(scriptPath, `@echo off\r\n${code}\r\n`, 'utf8');
        const comspec = this.env['COMSPEC'] || 'cmd.exe';
        return {
          executable: comspec,
          args: ['/d', '/s', '/c', scriptPath],
        };
      }
      default: {
        throw new WindowsAclSandboxError(
          WindowsAclErrorCode.UNSUPPORTED_LANGUAGE,
          `Unsupported language '${language}' for Windows ACL sandbox.`,
          'Supported languages are javascript, python, and shell.',
        );
      }
    }
  }

  private resolvePythonExecutable(): string {
    const candidatePaths = [
      this.env['PYTHON'],
      this.env['PYTHON3'],
      'python.exe',
      'python',
      'py.exe',
    ].filter((value): value is string => Boolean(value));

    for (const candidate of candidatePaths) {
      if (path.isAbsolute(candidate) && fs.existsSync(candidate)) {
        return candidate;
      }
    }

    return 'python.exe';
  }

  private sanitizeEnvironment(
    customEnv: Record<string, string> | undefined,
    tempDir: string,
  ): Record<string, string> {
    const safeEnv: Record<string, string> = {};

    const preservedHostKeys = [
      'PATH',
      'PATHEXT',
      'SYSTEMROOT',
      'WINDIR',
      'SYSTEMDRIVE',
      'COMSPEC',
      'APPDATA',
      'LOCALAPPDATA',
      'PROGRAMFILES',
      'PROGRAMFILES(X86)',
      'PROGRAMDATA',
      'COMMONPROGRAMFILES',
      'COMMONPROGRAMFILES(X86)',
      'USERPROFILE',
      'HOMEDRIVE',
      'HOMEPATH',
      'NUMBER_OF_PROCESSORS',
      'OS',
      'PROCESSOR_ARCHITECTURE',
      'PROCESSOR_IDENTIFIER',
    ];

    for (const key of preservedHostKeys) {
      const val = this.env[key];
      if (val !== undefined) {
        safeEnv[key] = val;
      }
    }

    safeEnv['TEMP'] = tempDir;
    safeEnv['TMP'] = tempDir;

    if (customEnv) {
      for (const [key, val] of Object.entries(customEnv)) {
        const normalizedKey = key.toUpperCase();
        if (BLOCKED_ENV_KEYS.has(normalizedKey)) {
          continue;
        }
        if (SENSITIVE_KEY_SUBSTRING_PATTERN.test(key)) {
          continue;
        }
        safeEnv[key] = val;
      }
    }

    return safeEnv;
  }
}
