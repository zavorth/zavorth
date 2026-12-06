import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface SubprocessExecResult {
  readonly stdout: string;
  readonly stderr: string;
  readonly exitCode: number;
}

export interface IWorkspaceFsProvider {
  readFile(filePath: string): Promise<string>;
  writeFile(filePath: string, content: string): Promise<void>;
  listDirectory(dirPath: string): Promise<readonly string[]>;
  exists(targetPath: string): Promise<boolean>;
}

export interface ISubprocessProvider {
  exec(
    command: string,
    args: readonly string[],
    options?: { readonly cwd?: string; readonly timeoutMs?: number },
  ): Promise<SubprocessExecResult>;
}

export interface ISandboxProvider {
  readonly location: 'local' | 'remote-ssh';
  readonly fs: IWorkspaceFsProvider;
  readonly subprocess: ISubprocessProvider;
}

export type SshRemoteCommandExecutor = (
  remoteCommand: string,
  timeoutMs?: number,
) => Promise<SubprocessExecResult>;

/** Safely single-quotes a POSIX shell argument for remote SSH execution. */
export function quotePosixArg(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export class LocalWorkspaceCapabilityProvider implements ISandboxProvider {
  public readonly location = 'local' as const;

  public readonly fs: IWorkspaceFsProvider = {
    async readFile(filePath: string): Promise<string> {
      return fs.readFile(filePath, 'utf8');
    },
    async writeFile(filePath: string, content: string): Promise<void> {
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.writeFile(filePath, content, 'utf8');
    },
    async listDirectory(dirPath: string): Promise<readonly string[]> {
      return fs.readdir(dirPath);
    },
    async exists(targetPath: string): Promise<boolean> {
      try {
        await fs.access(targetPath);
        return true;
      } catch {
        return false;
      }
    },
  };

  public readonly subprocess: ISubprocessProvider = {
    async exec(command, args, options): Promise<SubprocessExecResult> {
      try {
        const res = await execFileAsync(command, [...args], {
          cwd: options?.cwd,
          timeout: options?.timeoutMs ?? 30_000,
        });
        return { stdout: res.stdout ?? '', stderr: res.stderr ?? '', exitCode: 0 };
      } catch (error: unknown) {
        const err = error as { stdout?: string; stderr?: string; code?: number; message?: string };
        return {
          stdout: err.stdout ?? '',
          stderr: err.stderr ?? err.message ?? 'Subprocess failed',
          exitCode: typeof err.code === 'number' ? err.code : 1,
        };
      }
    },
  };
}

/**
 * Transparent SSH capability seam exposing the exact same FS and subprocess
 * interfaces over an SSH transport so existing tools run remotely unchanged.
 */
export class SshRemoteCapabilityProvider implements ISandboxProvider {
  public readonly location = 'remote-ssh' as const;
  private readonly runRemote: SshRemoteCommandExecutor;

  constructor(runRemote: SshRemoteCommandExecutor) {
    this.runRemote = runRemote;
  }

  public readonly fs: IWorkspaceFsProvider = {
    readFile: async (filePath: string): Promise<string> => {
      const res = await this.runRemote(`cat -- ${quotePosixArg(filePath)}`);
      if (res.exitCode !== 0) {
        throw new Error(`Remote readFile failed (${res.exitCode}): ${res.stderr}`);
      }
      return res.stdout;
    },
    writeFile: async (filePath: string, content: string): Promise<void> => {
      const b64 = Buffer.from(content, 'utf8').toString('base64');
      const dir = path.posix.dirname(filePath);
      const cmd = `mkdir -p -- ${quotePosixArg(dir)} && printf %s ${quotePosixArg(b64)} | base64 -d > ${quotePosixArg(filePath)}`;
      const res = await this.runRemote(cmd);
      if (res.exitCode !== 0) {
        throw new Error(`Remote writeFile failed (${res.exitCode}): ${res.stderr}`);
      }
    },
    listDirectory: async (dirPath: string): Promise<readonly string[]> => {
      const res = await this.runRemote(`ls -1A -- ${quotePosixArg(dirPath)}`);
      if (res.exitCode !== 0) {
        throw new Error(`Remote listDirectory failed (${res.exitCode}): ${res.stderr}`);
      }
      return res.stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
    },
    exists: async (targetPath: string): Promise<boolean> => {
      const res = await this.runRemote(`test -e ${quotePosixArg(targetPath)}`);
      return res.exitCode === 0;
    },
  };

  public readonly subprocess: ISubprocessProvider = {
    exec: async (command, args, options): Promise<SubprocessExecResult> => {
      const quotedCmd = [quotePosixArg(command), ...args.map(quotePosixArg)].join(' ');
      const fullCmd = options?.cwd
        ? `cd ${quotePosixArg(options.cwd)} && ${quotedCmd}`
        : quotedCmd;
      return this.runRemote(fullCmd, options?.timeoutMs);
    },
  };
}
