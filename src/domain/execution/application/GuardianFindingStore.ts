import fs from 'node:fs';
import path from 'node:path';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';

export interface StoredGuardianFinding {
  readonly id: string;
  readonly severity: 'critical' | 'warning';
  readonly source: string;
  readonly invariantId: string | null;
  readonly summary: string;
  readonly paths: readonly string[];
  readonly runId: string;
  readonly sessionId: string | null;
  readonly firstSeenAt: string;
  readonly lastSeenAt: string;
  readonly occurrences: number;
}

interface GuardianStoreShape {
  readonly findings: readonly StoredGuardianFinding[];
  readonly lastScorecardAt: string | null;
}

export type GuardianFileSystem = {
  readonly existsSync: typeof fs.existsSync;
  readonly readFileSync: typeof fs.readFileSync;
  readonly writeFileSync: typeof fs.writeFileSync;
  readonly mkdirSync: typeof fs.mkdirSync;
  readonly renameSync: typeof fs.renameSync;
  readonly rmSync: typeof fs.rmSync;
};

const EMPTY: GuardianStoreShape = { findings: [], lastScorecardAt: null };

/**
 * Durable queue of guardian findings with TTL, de-duplication by fingerprint
 * and a bounded size. Findings are the bridge between an asynchronous
 * inspection and the next turn of the agent.
 */
export class GuardianFindingStore {
  private readonly statePath: string;
  private readonly fsImpl: GuardianFileSystem;
  private readonly now: () => Date;
  private state: GuardianStoreShape = EMPTY;

  constructor(runtime: { statePath: string; fsImpl?: GuardianFileSystem; now?: () => Date }) {
    this.statePath = runtime.statePath;
    this.fsImpl = runtime.fsImpl || {
      existsSync: fs.existsSync.bind(fs),
      readFileSync: fs.readFileSync.bind(fs),
      writeFileSync: fs.writeFileSync.bind(fs),
      mkdirSync: fs.mkdirSync.bind(fs),
      renameSync: fs.renameSync.bind(fs),
      rmSync: fs.rmSync.bind(fs),
    };
    this.now = runtime.now || (() => new Date());
    this.load();
  }

  public pending(ttlHours: number, max: number): readonly StoredGuardianFinding[] {
    const oldest = this.now().getTime() - ttlHours * 60 * 60 * 1000;
    return this.state.findings
      .filter((finding) => Date.parse(finding.lastSeenAt) >= oldest)
      .sort((left, right) => {
        if (left.severity !== right.severity) return left.severity === 'critical' ? -1 : 1;
        return Date.parse(right.lastSeenAt) - Date.parse(left.lastSeenAt);
      })
      .slice(0, max);
  }

  public shouldRunScorecard(cooldownHours: number): boolean {
    if (!this.state.lastScorecardAt) return true;
    const last = Date.parse(this.state.lastScorecardAt);
    if (!Number.isFinite(last)) return true;
    return this.now().getTime() - last >= cooldownHours * 60 * 60 * 1000;
  }

  public record(findings: readonly StoredGuardianFinding[], max: number): readonly StoredGuardianFinding[] {
    const merged = new Map<string, StoredGuardianFinding>();
    for (const finding of this.state.findings) merged.set(finding.id, finding);
    for (const finding of findings) {
      const previous = merged.get(finding.id);
      merged.set(finding.id, previous
        ? { ...finding, firstSeenAt: previous.firstSeenAt, occurrences: previous.occurrences + 1 }
        : finding);
    }
    const ordered = [...merged.values()]
      .sort((left, right) => Date.parse(right.lastSeenAt) - Date.parse(left.lastSeenAt))
      .slice(0, max);
    this.state = { ...this.state, findings: ordered };
    this.persist();
    return ordered;
  }

  public markScorecardRun(): void {
    this.state = { ...this.state, lastScorecardAt: this.now().toISOString() };
    this.persist();
  }

  private load(): void {
    if (!this.fsImpl.existsSync(this.statePath)) return;
    try {
      const parsed = JSON.parse(String(this.fsImpl.readFileSync(this.statePath, 'utf8')));
      const findings = Array.isArray(parsed?.findings) ? parsed.findings : [];
      this.state = {
        findings: findings.filter((entry: unknown): entry is StoredGuardianFinding =>
          Boolean(entry) && typeof entry === 'object'),
        lastScorecardAt: typeof parsed?.lastScorecardAt === 'string' ? parsed.lastScorecardAt : null,
      };
    } catch {
      this.state = EMPTY;
    }
  }

  private persist(): void {
    try {
      this.fsImpl.mkdirSync(path.dirname(this.statePath), { recursive: true });
      const temp = `${this.statePath}.tmp`;
      this.fsImpl.writeFileSync(temp, `${JSON.stringify(this.state, null, 1)}\n`, 'utf8');
      this.fsImpl.renameSync(temp, this.statePath);
    } catch (err: unknown) {
      // A guardian must never break the run that produced its findings.
      logger.warn('[GuardianFindingStore] Failed to persist findings', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
