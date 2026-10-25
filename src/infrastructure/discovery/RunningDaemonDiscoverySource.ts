import { spawnSync } from 'node:child_process';
import type { DiscoveryCollectionResult, DiscoverySource } from '../../domain/external-agents/discovery/DiscoverySource.js';
import type { DiscoveredAgentCandidate } from '../../domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import { computeDiscoveredAgentFingerprint } from '../../domain/external-agents/discovery/DiscoveredAgentCandidate.js';

export interface RunningProcessRecord {
  readonly pid: string;
  readonly name: string;
  readonly command?: string;
}

export interface RunningDaemonDiscoverySourceRuntime {
  /** Structural port for tests; defaults to the operating system listing. */
  readonly listProcesses?: () => readonly RunningProcessRecord[];
  readonly limit?: number;
}

const DEFAULT_PROCESS_LIMIT = 40;

/**
 * Mechanical CSV tokenization of `tasklist /FO CSV /NH` output (Windows).
 * Structural parsing only — no classification, no heuristics.
 */
export function parseTasklistOutput(output: string): readonly RunningProcessRecord[] {
  const records: RunningProcessRecord[] = [];
  for (const rawLine of String(output || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('"')) {
      continue;
    }
    const parts = line.slice(1, line.endsWith('"') ? -1 : undefined).split('","');
    const name = String(parts[0] ?? '').trim();
    const pid = String(parts[1] ?? '').trim();
    if (name && pid) {
      records.push({ pid, name });
    }
  }
  return records;
}

/**
 * Mechanical whitespace tokenization of `ps -axo pid=,comm=` output (POSIX).
 * Structural parsing only — no classification, no heuristics.
 */
export function parsePsOutput(output: string): readonly RunningProcessRecord[] {
  const records: RunningProcessRecord[] = [];
  for (const rawLine of String(output || '').split(/\r?\n/)) {
    const parts = rawLine.trim().split(/\s+/);
    if (parts.length < 2) {
      continue;
    }
    const pid = parts[0] ?? '';
    const name = parts.slice(1).join(' ');
    if (pid && name) {
      records.push({ pid, name });
    }
  }
  return records;
}

function listRunningProcessesDefault(): readonly RunningProcessRecord[] {
  try {
    if (process.platform === 'win32') {
      const result = spawnSync('tasklist', ['/FO', 'CSV', '/NH'], { encoding: 'utf8' });
      return result.status === 0 ? parseTasklistOutput(result.stdout ?? '') : [];
    }
    const result = spawnSync('ps', ['-axo', 'pid=,comm='], { encoding: 'utf8' });
    return result.status === 0 ? parsePsOutput(result.stdout ?? '') : [];
  } catch {
    return [];
  }
}

/**
 * Discovery source 6/8 (Phase P1.b.3): running-daemon.
 *
 * Surfaces local running processes as RAW evidence — pid, name and
 * command metadata go straight to the triage envelope. Zero regexes, zero
 * classification heuristics: deciding whether "git" is a utility or an
 * agent is exclusively the LLM triage's job (the law of the batch).
 */
export class RunningDaemonDiscoverySource implements DiscoverySource {
  public readonly sourceKind = 'running-daemon' as const;

  private readonly listProcesses: () => readonly RunningProcessRecord[];
  private readonly limit: number;

  constructor(runtime: RunningDaemonDiscoverySourceRuntime = {}) {
    this.listProcesses = runtime.listProcesses ?? listRunningProcessesDefault;
    this.limit = Math.max(1, Math.min(200, runtime.limit ?? DEFAULT_PROCESS_LIMIT));
  }

  public async collect(): Promise<DiscoveryCollectionResult> {
    let processes: readonly RunningProcessRecord[];
    try {
      processes = this.listProcesses();
    } catch (error: unknown) {
      return {
        candidates: [],
        warnings: [`process listing failed: ${error instanceof Error ? error.message : String(error)}`],
      };
    }

    const deterministic = [...processes].sort((a, b) => `${a.name}\u0000${a.pid}`.localeCompare(`${b.name}\u0000${b.pid}`));
    const candidates: DiscoveredAgentCandidate[] = [];
    const warnings: string[] = [];
    let skipped = 0;

    for (const record of deterministic.slice(0, this.limit)) {
      const endpoint = (record.command && record.command.trim()) || record.name.trim();
      if (!endpoint || !record.pid.trim()) {
        skipped += 1;
        continue;
      }
      const fingerprint = computeDiscoveredAgentFingerprint({
        transport: 'process',
        endpoint,
        resourcePath: record.pid.trim(),
      });
      if (!fingerprint) {
        skipped += 1;
        continue;
      }
      const manifest: Record<string, unknown> = { pid: record.pid, name: record.name };
      if (record.command && record.command.trim()) {
        manifest.command = record.command;
      }
      candidates.push({
        fingerprint,
        sourceKind: this.sourceKind,
        evidence: [`operating system reported running process "${record.name}" (pid ${record.pid})`],
        rawManifest: manifest,
      });
    }

    if (deterministic.length > this.limit) {
      warnings.push(`process listing bounded to ${this.limit} of ${deterministic.length} entries`);
    }
    if (skipped > 0) {
      warnings.push(`process listing skipped ${skipped} record(s) without a usable anchor`);
    }
    return { candidates, warnings };
  }
}
