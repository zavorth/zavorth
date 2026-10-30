import fs from 'node:fs';
import path from 'node:path';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';

export interface StoredCausalNotice {
  readonly id: string;
  readonly premiseId: string;
  readonly premiseLabel: string;
  readonly invalidatedBy: string;
  readonly reason: string;
  readonly decisions: readonly string[];
  readonly artifacts: readonly string[];
  readonly sessionId: string | null;
  readonly firstSeenAt: string;
  readonly lastSeenAt: string;
  readonly occurrences: number;
}

interface CausalNoticeShape {
  readonly notices: readonly StoredCausalNotice[];
}

export type CausalFileSystem = {
  readonly existsSync: typeof fs.existsSync;
  readonly readFileSync: typeof fs.readFileSync;
  readonly writeFileSync: typeof fs.writeFileSync;
  readonly mkdirSync: typeof fs.mkdirSync;
  readonly renameSync: typeof fs.renameSync;
};

const EMPTY: CausalNoticeShape = { notices: [] };

/**
 * Durable, de-duplicated queue of causality notices with a TTL and a bounded
 * size. A queue failure is logged and swallowed: the timeline must never
 * break the conversation that produced it.
 */
export class CausalNoticeStore {
  private readonly statePath: string;
  private readonly fsImpl: CausalFileSystem;
  private readonly now: () => Date;
  private state: CausalNoticeShape = EMPTY;

  constructor(runtime: { statePath: string; fsImpl?: CausalFileSystem; now?: () => Date }) {
    this.statePath = runtime.statePath;
    this.fsImpl = runtime.fsImpl || {
      existsSync: fs.existsSync.bind(fs),
      readFileSync: fs.readFileSync.bind(fs),
      writeFileSync: fs.writeFileSync.bind(fs),
      mkdirSync: fs.mkdirSync.bind(fs),
      renameSync: fs.renameSync.bind(fs),
    };
    this.now = runtime.now || (() => new Date());
    this.load();
  }

  public pending(ttlHours: number, max: number): readonly StoredCausalNotice[] {
    const oldest = this.now().getTime() - ttlHours * 60 * 60 * 1000;
    return this.state.notices
      .filter((notice) => Date.parse(notice.lastSeenAt) >= oldest)
      .sort((left, right) => Date.parse(right.lastSeenAt) - Date.parse(left.lastSeenAt))
      .slice(0, max);
  }

  public record(notices: readonly StoredCausalNotice[], max: number): readonly StoredCausalNotice[] {
    const merged = new Map<string, StoredCausalNotice>();
    for (const notice of this.state.notices) merged.set(notice.id, notice);
    for (const notice of notices) {
      const previous = merged.get(notice.id);
      merged.set(notice.id, previous
        ? { ...notice, firstSeenAt: previous.firstSeenAt, occurrences: previous.occurrences + 1, lastSeenAt: notice.lastSeenAt }
        : notice);
    }
    const ordered = [...merged.values()]
      .sort((left, right) => Date.parse(right.lastSeenAt) - Date.parse(left.lastSeenAt))
      .slice(0, max);
    this.state = { notices: ordered };
    this.persist();
    return ordered;
  }

  private load(): void {
    if (!this.fsImpl.existsSync(this.statePath)) return;
    try {
      const parsed = JSON.parse(String(this.fsImpl.readFileSync(this.statePath, 'utf8')));
      this.state = { notices: Array.isArray(parsed?.notices) ? parsed.notices : [] };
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
      logger.warn('[CausalNoticeStore] Failed to persist notices', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
