import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export interface DebugSessionStatus {
  readonly active: boolean;
  readonly pid?: number;
  readonly entryFile?: string;
  readonly state: 'idle' | 'running' | 'paused' | 'stopped';
  readonly outputLines: readonly string[];
}

export interface DebugStartResult {
  readonly ok: boolean;
  readonly message: string;
  readonly status: DebugSessionStatus;
}

interface ActiveDebugProcess {
  readonly proc: ChildProcessWithoutNullStreams;
  readonly entryFile: string;
  state: 'running' | 'paused' | 'stopped';
  outputLines: string[];
}

export class IdeDebugService {
  private current: ActiveDebugProcess | null = null;

  public getStatus(): DebugSessionStatus {
    if (!this.current) {
      return { active: false, state: 'idle', outputLines: [] };
    }
    return {
      active: this.current.state !== 'stopped',
      pid: this.current.proc.pid,
      entryFile: this.current.entryFile,
      state: this.current.state,
      outputLines: [...this.current.outputLines],
    };
  }

  public startNodeDebug(workspacePath: string, entryFile: string): DebugStartResult {
    this.stop();
    const resolved = path.isAbsolute(entryFile) ? entryFile : path.join(workspacePath, entryFile);
    if (!fs.existsSync(resolved)) {
      return {
        ok: false,
        message: `Entry file not found: ${entryFile}`,
        status: this.getStatus(),
      };
    }

    const args = resolved.endsWith('.ts') || resolved.endsWith('.mts')
      ? ['--inspect=0', '--experimental-strip-types', resolved]
      : ['--inspect=0', resolved];

    const proc = spawn(process.execPath, args, {
      cwd: workspacePath,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const session: ActiveDebugProcess = {
      proc,
      entryFile: resolved,
      state: 'running',
      outputLines: [`[debug] Started ${path.basename(resolved)} (pid ${proc.pid ?? '?'})`],
    };
    this.current = session;

    const pushLine = (chunk: Buffer) => {
      const lines = chunk
        .toString('utf8')
        .split(/\r?\n/)
        .map((l) => l.trimEnd())
        .filter(Boolean);
      for (const l of lines) {
        session.outputLines.push(l);
        if (session.outputLines.length > 120) session.outputLines.shift();
      }
    };

    proc.stdout.on('data', pushLine);
    proc.stderr.on('data', pushLine);
    proc.on('exit', (code) => {
      session.state = 'stopped';
      session.outputLines.push(`[debug] Process exited with code ${code ?? 0}`);
    });

    return {
      ok: true,
      message: `Debugging ${path.basename(resolved)}`,
      status: this.getStatus(),
    };
  }

  public stop(): DebugSessionStatus {
    if (this.current) {
      try {
        this.current.proc.kill();
      } catch {
        // ignore kill error
      }
      this.current.state = 'stopped';
    }
    return this.getStatus();
  }
}

export const ideDebugService = new IdeDebugService();
