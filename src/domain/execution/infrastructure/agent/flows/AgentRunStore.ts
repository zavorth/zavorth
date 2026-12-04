import * as fs from 'fs';
import * as path from 'path';
import type { UniversalAgentRun } from '../UniversalAgentRuntimeTypes.js';

export type AgentRunCursor = {
  updatedAt: string;
  id: string;
};

export type AgentRunListOptions = {
  limit?: number;
  cursor?: AgentRunCursor;
};

export type AgentRunUpsertOptions = {
  expectedVersion?: number;
};

export type AgentRunStore = {
  loadRuns: () => UniversalAgentRun[];
  listRuns: (options?: AgentRunListOptions) => UniversalAgentRun[];
  getRun: (runId: string) => UniversalAgentRun | null;
  saveRuns: (runs: UniversalAgentRun[]) => void;
  upsertRun: (
    run: UniversalAgentRun,
    options?: AgentRunUpsertOptions,
  ) => UniversalAgentRun | null;
};

export function getAgentRunVersion(run: UniversalAgentRun): number {
  return Math.max(0, run.version ?? 0);
}

export function isTerminalAgentRun(run: UniversalAgentRun): boolean {
  return run.status === 'completed' || run.status === 'failed' || run.status === 'cancelled';
}

function sortRuns(runs: UniversalAgentRun[]): UniversalAgentRun[] {
  return [...runs].sort((a, b) =>
    String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')) || a.id.localeCompare(b.id),
  );
}

function isAfterCursor(run: UniversalAgentRun, cursor?: AgentRunCursor): boolean {
  if (!cursor) {
    return true;
  }
  return run.updatedAt < cursor.updatedAt
    || (run.updatedAt === cursor.updatedAt && run.id > cursor.id);
}

export function getAgentRunCursor(run: UniversalAgentRun): AgentRunCursor {
  return { updatedAt: run.updatedAt, id: run.id };
}

export function hasSameAgentRunData(current: UniversalAgentRun, updated: UniversalAgentRun): boolean {
  return JSON.stringify(current) === JSON.stringify({
    ...updated,
    version: getAgentRunVersion(current),
  });
}

function updateRunInList(
  runs: UniversalAgentRun[],
  updatedRun: UniversalAgentRun,
  options: AgentRunUpsertOptions,
): { runs: UniversalAgentRun[]; run: UniversalAgentRun | null } {
  const index = runs.findIndex((run) => run.id === updatedRun.id);
  if (index < 0) {
    if (options.expectedVersion !== undefined) {
      return { runs, run: null };
    }
    const inserted = { ...updatedRun, version: getAgentRunVersion(updatedRun) };
    return { runs: [...runs, inserted], run: inserted };
  }

  const current = runs[index];
  if (options.expectedVersion !== undefined && getAgentRunVersion(current) !== options.expectedVersion) {
    return { runs, run: null };
  }
  if (isTerminalAgentRun(current)) {
    return { runs, run: current.status === updatedRun.status ? current : null };
  }
  if (hasSameAgentRunData(current, updatedRun)) {
    return { runs, run: current };
  }

  const persisted = { ...updatedRun, version: getAgentRunVersion(current) + 1 };
  const nextRuns = [...runs];
  nextRuns[index] = persisted;
  return { runs: nextRuns, run: persisted };
}

function cloneMemoryAgentRun(run: UniversalAgentRun): UniversalAgentRun {
  return structuredClone(run);
}

export class MemoryAgentRunStore implements AgentRunStore {
  private runs: UniversalAgentRun[] = [];

  public loadRuns(): UniversalAgentRun[] {
    return this.listRuns({ limit: this.runs.length || 1 });
  }

  public listRuns(options: AgentRunListOptions = {}): UniversalAgentRun[] {
    const limit = Math.max(1, options.limit || this.runs.length || 1);
    return sortRuns(this.runs)
      .filter((run) => isAfterCursor(run, options.cursor))
      .slice(0, limit)
      .map(cloneMemoryAgentRun);
  }

  public getRun(runId: string): UniversalAgentRun | null {
    const run = this.runs.find((candidate) => candidate.id === runId);
    return run ? cloneMemoryAgentRun(run) : null;
  }

  public saveRuns(runs: UniversalAgentRun[]): void {
    for (const run of runs) {
      this.upsertRun(run);
    }
  }

  public upsertRun(
    run: UniversalAgentRun,
    options: AgentRunUpsertOptions = {},
  ): UniversalAgentRun | null {
    const result = updateRunInList(this.runs, cloneMemoryAgentRun(run), options);
    this.runs = sortRuns(result.runs);
    return result.run ? cloneMemoryAgentRun(result.run) : null;
  }
}

export type JsonAgentRunStoreOptions = {
  filePath?: string;
  maxRuns?: number;
  lockTimeoutMs?: number;
};

export class JsonAgentRunStore implements AgentRunStore {
  private readonly filePath: string;
  private readonly maxRuns: number;
  private readonly lockTimeoutMs: number;

  constructor(options: JsonAgentRunStoreOptions = {}) {
    const zavorthHome = String(process.env.ZAVORTH_HOME || '').trim();
    const defaultDir = zavorthHome
      ? path.join(path.resolve(zavorthHome), 'runtime')
      : path.resolve(process.cwd(), 'data', 'runtime');
    this.filePath = options.filePath || path.join(defaultDir, 'universal-agent-runs.json');
    this.maxRuns = Math.max(1, options.maxRuns || 200);
    this.lockTimeoutMs = Math.max(50, options.lockTimeoutMs || 2000);
  }

  public loadRuns(): UniversalAgentRun[] {
    return this.listRuns({ limit: this.maxRuns });
  }

  public listRuns(options: AgentRunListOptions = {}): UniversalAgentRun[] {
    const limit = Math.max(1, options.limit || this.maxRuns);
    return sortRuns(this.readRuns())
      .filter((run) => isAfterCursor(run, options.cursor))
      .slice(0, limit);
  }

  public getRun(runId: string): UniversalAgentRun | null {
    return this.readRuns().find((run) => run.id === runId) || null;
  }

  public saveRuns(runs: UniversalAgentRun[]): void {
    this.withLockedRuns((currentRuns) => {
      let nextRuns = currentRuns;
      for (const run of runs) {
        nextRuns = updateRunInList(nextRuns, run, {}).runs;
      }
      return { runs: nextRuns, result: undefined };
    });
  }

  public upsertRun(
    run: UniversalAgentRun,
    options: AgentRunUpsertOptions = {},
  ): UniversalAgentRun | null {
    return this.withLockedRuns((runs) => {
      const result = updateRunInList(runs, run, options);
      return {
        runs: sortRuns(result.runs),
        result: result.run,
      };
    });
  }

  private readRuns(): UniversalAgentRun[] {
    if (!fs.existsSync(this.filePath)) {
      return [];
    }
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as { runs?: unknown } | unknown[];
      const runs = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.runs)
          ? parsed.runs
          : null;
      if (!runs) {
        throw new Error('Expected a run array or an object containing a run array.');
      }
      return runs.map((run: unknown, index) => {
        if (!run || typeof run !== 'object' || typeof (run as { id?: unknown }).id !== 'string') {
          throw new Error(`Invalid agent run at index ${index}.`);
        }
        const typedRun = run as UniversalAgentRun;
        return { ...typedRun, version: getAgentRunVersion(typedRun) };
      });
    } catch (error: unknown) {
      throw new Error(`Could not read durable agent runs at ${this.filePath}.`, { cause: error });
    }
  }

  private writeRuns(runs: UniversalAgentRun[]): void {
    const payload = {
      version: 'zavorth-universal-agent-runs/1',
      savedAt: new Date().toISOString(),
      runs: sortRuns(runs),
    };
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tempPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tempPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    fs.renameSync(tempPath, this.filePath);
  }

  private withLockedRuns<T>(
    operation: (runs: UniversalAgentRun[]) => { runs: UniversalAgentRun[]; result: T },
  ): T {
    const lockPath = `${this.filePath}.lock`;
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const startedAt = Date.now();
    let lockFd: number | null = null;

    while (lockFd === null) {
      try {
        lockFd = fs.openSync(lockPath, 'wx');
      } catch (error: unknown) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
          throw new Error(`Could not create agent run lock: ${lockPath}`, { cause: error });
        }
        this.removeStaleLock(lockPath);
        if (Date.now() - startedAt > this.lockTimeoutMs) {
          throw new Error(`Could not acquire agent run lock: ${lockPath}`);
        }
        this.sleepSync(10);
      }
    }

    try {
      const result = operation(this.readRuns());
      this.writeRuns(result.runs);
      return result.result;
    } finally {
      try {
        fs.closeSync(lockFd);
      } finally {
        if (fs.existsSync(lockPath)) {
          fs.unlinkSync(lockPath);
        }
      }
    }
  }

  private removeStaleLock(lockPath: string): void {
    try {
      const stat = fs.statSync(lockPath);
      if (Date.now() - stat.mtimeMs > this.lockTimeoutMs * 5) {
        fs.unlinkSync(lockPath);
      }
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw new Error(`Could not inspect agent run lock: ${lockPath}`, { cause: error });
      }
    }
  }

  private sleepSync(ms: number): void {
    const buffer = new SharedArrayBuffer(4);
    const view = new Int32Array(buffer);
    Atomics.wait(view, 0, 0, Math.max(1, ms));
  }
}
