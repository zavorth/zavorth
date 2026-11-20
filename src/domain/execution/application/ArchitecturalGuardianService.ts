import path from 'node:path';
import type { UniversalAgentRun } from '../infrastructure/agent/UniversalAgentRuntimeTypes.js';
import { GuardianFindingStore, type StoredGuardianFinding } from './GuardianFindingStore.js';
import { WorkspaceInvariantChecker } from '../autonomy/WorkspaceInvariantChecker.js';
import { ArchitectureRefactorScorecardService } from '@devtools/services/scorecard/ArchitectureRefactorScorecardService.js';
import {
  guardianIsInert,
  loadGuardianSettings,
  type GuardianSettings,
} from '../../../shared/config/guardianGate.js';

export interface GuardianWriteRecord {
  readonly path: string;
  readonly content?: string;
}

export interface GuardianInspection {
  readonly findings: readonly StoredGuardianFinding[];
  readonly inspectedWrites: number;
  readonly scorecardRan: boolean;
  readonly reason: string;
}

export interface ArchitecturalGuardianRuntime {
  readonly settings?: GuardianSettings;
  readonly workspaceRoot?: string;
  readonly store?: GuardianFindingStore;
  readonly invariantChecker?: Pick<WorkspaceInvariantChecker, 'check'> | null;
  readonly architectureScorecard?: Pick<ArchitectureRefactorScorecardService, 'buildSnapshot'> | null;
  readonly sentinel?: Pick<{ recordViolation: (violation: {
    timestamp: string;
    source: string;
    target?: string;
    reason: string;
    details?: Record<string, unknown>;
  }) => void }, 'recordViolation'> | null;
  readonly now?: () => Date;
}

const WRITE_KEY_PATTERN = /write/i;

/**
 * Asynchronous architectural guardian.
 *
 * Detects degradation that the synchronous pre-execution immune gate cannot
 * see (invariant breakage in what a run actually wrote, plus the periodic
 * architecture scorecard) and queues it for the next turn of the agent.
 * Every behaviour is opt-in: with the switches off the service is inert and
 * the runtime behaves exactly as before.
 */
export class ArchitecturalGuardianService {
  private readonly settings: GuardianSettings;
  private readonly workspaceRoot: string;
  private readonly store: GuardianFindingStore;
  private readonly invariantChecker: Pick<WorkspaceInvariantChecker, 'check'>;
  private readonly architectureScorecard: Pick<ArchitectureRefactorScorecardService, 'buildSnapshot'>;
  private readonly sentinel: ArchitecturalGuardianRuntime['sentinel'];
  private readonly now: () => Date;

  constructor(runtime: ArchitecturalGuardianRuntime = {}) {
    this.settings = runtime.settings ?? loadGuardianSettings();
    this.workspaceRoot = runtime.workspaceRoot || process.cwd();
    this.store = runtime.store || new GuardianFindingStore({
      statePath: path.join(this.workspaceRoot, 'data', 'guardian-findings.json'),
      now: runtime.now,
    });
    this.invariantChecker = runtime.invariantChecker || new WorkspaceInvariantChecker();
    this.architectureScorecard = runtime.architectureScorecard || new ArchitectureRefactorScorecardService();
    this.sentinel = runtime.sentinel ?? null;
    this.now = runtime.now ?? (() => new Date());
  }

  public describeState(): {
    readonly inert: boolean;
    readonly settings: GuardianSettings;
    readonly pendingCount: number;
    readonly queuePath: string;
  } {
    return {
      inert: guardianIsInert(this.settings),
      settings: this.settings,
      pendingCount: this.store.pending(this.settings.findingTtlHours, this.settings.maxFindings).length,
      queuePath: path.join(this.workspaceRoot, 'data', 'guardian-findings.json'),
    };
  }

  /**
   * Runs after a run completes. Off the response path by design: the caller
   * detaches this call, and every failure degrades to a logged no-op.
   */
  public async inspectRun(input: { run: UniversalAgentRun }): Promise<GuardianInspection> {
    if (!this.settings.inspectEnabled) {
      return { findings: [], inspectedWrites: 0, scorecardRan: false, reason: 'guardian inspection disabled' };
    }

    const writes = collectGuardianWrites(input.run?.metadata);
    const findings: StoredGuardianFinding[] = [];
    const runId = String(input.run?.id || 'unknown');
    const sessionId = typeof input.run?.sessionId === 'string' ? input.run.sessionId : null;
    const at = this.now().toISOString();

    if (writes.length > 0) {
      const report = this.invariantChecker.check({
        workspaceRoot: this.workspaceRoot,
        writes: writes.map((write) => ({ path: write.path, content: write.content ?? '' })),
      });
      for (const violation of report.violations) {
        findings.push({
          id: `guardian:${runId}:${violation.invariantId}:${violation.path || writePathsFingerprint(writes)}`,
          severity: violation.severity === 'critical' ? 'critical' : 'warning',
          source: 'workspace-invariant',
          invariantId: violation.invariantId,
          summary: violation.description,
          paths: violation.path ? [violation.path] : [],
          runId,
          sessionId,
          firstSeenAt: at,
          lastSeenAt: at,
          occurrences: 1,
        });
      }
    }

    let scorecardRan = false;
    if (this.store.shouldRunScorecard(this.settings.scorecardCooldownHours)) {
      scorecardRan = true;
      const snapshot = this.architectureScorecard.buildSnapshot();
      this.store.markScorecardRun();
      if (snapshot.gate.status !== 'passed') {
        findings.push({
          id: `guardian:${runId}:architecture-scorecard:${snapshot.gate.status}`,
          severity: snapshot.gate.status === 'failed' ? 'critical' : 'warning',
          source: 'architecture-scorecard',
          invariantId: 'architecture-scorecard',
          summary: `Architecture scorecard gate is ${snapshot.gate.status} with posture ${snapshot.summary.posture}` +
            ` (${snapshot.summary.hotspotCount} actionable hotspot(s), ${snapshot.summary.legacyHotspotCount} legacy).`,
          paths: [],
          runId,
          sessionId,
          firstSeenAt: at,
          lastSeenAt: at,
          occurrences: 1,
        });
      }
    }

    const findingIds = new Set(findings.map((finding) => finding.id));
    const stored = this.store.record(findings, this.settings.maxFindings);
    this.mirrorToSentinel(stored.filter((finding) => findingIds.has(finding.id)), runId);
    return {
      findings: stored,
      inspectedWrites: writes.length,
      scorecardRan,
      reason: findings.length > 0 ? 'guardian recorded findings' : 'guardian found nothing to record',
    };
  }

  /**
   * Next-turn guidance. Returns null while injection is disabled or nothing is
   * queued, so the caller never invents instructions.
   */
  public describePending(sessionId?: string | null): string | null {
    if (!this.settings.injectEnabled) return null;
    const pending = this.store.pending(this.settings.findingTtlHours, this.settings.maxFindings)
      .filter((finding) => !sessionId || !finding.sessionId || finding.sessionId === sessionId);
    if (pending.length === 0) return null;
    const lines = pending.map((finding, index) =>
      `${index + 1}. [${finding.severity}] ${finding.summary}` +
      (finding.paths.length > 0 ? ` (${finding.paths.join(', ')})` : ''));
    return [
      'Architectural guardian pending corrections (inspect before continuing, do not act silently):',
      ...lines,
    ].join('\n');
  }

  private mirrorToSentinel(findings: readonly StoredGuardianFinding[], runId: string): void {
    if (!this.sentinel) return;
    for (const finding of findings) {
      if (finding.severity !== 'critical') continue;
      this.sentinel.recordViolation({
        timestamp: finding.lastSeenAt,
        source: 'ArchitecturalGuardianService',
        target: finding.paths[0],
        reason: finding.summary,
        details: {
          runId,
          invariantId: finding.invariantId,
          source_guardian: finding.source,
          occurrences: finding.occurrences,
        },
      });
    }
  }
}

function collectGuardianWrites(metadata: unknown): readonly GuardianWriteRecord[] {
  const found = new Map<string, GuardianWriteRecord>();
  visitMetadata(metadata, 0, found);
  return [...found.values()];
}

function visitMetadata(value: unknown, depth: number, found: Map<string, GuardianWriteRecord>): void {
  if (depth > 3 || value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const entry of value) visitMetadata(entry, depth + 1, found);
    return;
  }
  const record = value as Record<string, unknown>;
  for (const [key, entry] of Object.entries(record)) {
    if (Array.isArray(entry) && WRITE_KEY_PATTERN.test(key)) {
      for (const item of entry) {
        if (item && typeof item === 'object') {
          const write = item as Record<string, unknown>;
          const filePath = typeof write.path === 'string' ? write.path : null;
          if (filePath) {
            found.set(filePath, { path: filePath, content: typeof write.content === 'string' ? write.content : undefined });
          }
        }
      }
    }
    visitMetadata(entry, depth + 1, found);
  }
}

function writePathsFingerprint(writes: readonly GuardianWriteRecord[]): string {
  return writes.map((write) => write.path).sort().join('|');
}
