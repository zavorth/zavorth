import fs from 'fs';
import path from 'path';
import { logger } from '../../../../logger.js';
import { asErrorLike } from '../../../../utils/errorLike.js';

/** Selfmod operation kinds tracked by the journal. */
export type SelfmodJournalOperation = 'preview' | 'apply' | 'rollback';

/**
 * Origin context relayed by the calling layers (facade methods) down to the
 * lifecycle wrapper. Surfaces that cannot provide it yet fall back to
 * `surface: 'selfmod'`.
 */
export type SelfmodOperationContext = {
  /** Requesting surface (telegram, web console, CLI, agent tools, ...). */
  surface?: string;
  /** Explicit approval id when the surface tracked one. */
  approvalId?: string | null;
};

/**
 * Append-only journal entry for every selfmod operation routed through
 * `SelfModificationCommandService`, regardless of the requesting surface.
 * One JSONL file per day keeps the trail cheap to audit and ship.
 */
export type SelfmodJournalEntry = {
  /** Unique journal event id. */
  eventId: string;
  /** ISO timestamp of the journal append. */
  ts: string;
  operation: SelfmodJournalOperation;
  /** Whether the operation itself succeeded (blocked attempts are journaled too). */
  success: boolean;
  previewId?: string | null;
  changeId?: string | null;
  /** Canonical execution correlation ids. */
  traceId: string;
  runId?: string | null;
  sessionId?: string | null;
  approvalId?: string | null;
  requestedBy: string;
  surface: string;
  /** Workspace-relative paths touched (or planned) by the operation. */
  relativePaths: string[];
  diffSummaries?: string[];
  /** Content hashes before/after the mutation, when the receipt provides them. */
  previousHashes?: string[];
  nextHashes?: string[];
};

/** Typed outcome of a journal append: never throws, never stays silent. */
export type SelfmodJournalRecordResult =
  | { ok: true; filePath: string }
  | { ok: false; error: string };

export type SelfModificationJournalOptions = {
  /** Directory that holds the daily `journal-YYYY-MM-DD.jsonl` files. */
  journalDir: string;
  /** Injectable clock (tests / deterministic daily rotation). */
  now?: () => Date;
};

/** Fallback surface when the calling layer could not relay one. */
export const DEFAULT_SELFMOD_JOURNAL_SURFACE = 'selfmod';

export class SelfModificationJournal {
  private readonly journalDir: string;
  private readonly now: () => Date;

  constructor(options: SelfModificationJournalOptions) {
    this.journalDir = options.journalDir;
    this.now = options.now || (() => new Date());
  }

  /**
   * Append one entry to the daily JSONL journal.
   *
   * Error-handling contract: IO failures are NEVER silently swallowed and
   * never re-thrown into the caller's result path — a journal failure must
   * not flip a workspace mutation that already happened. The failure is
   * logged as a typed warn here and surfaced as an explicit failure result.
   */
  public record(entry: SelfmodJournalEntry): SelfmodJournalRecordResult {
    try {
      fs.mkdirSync(this.journalDir, { recursive: true });
      const filePath = this.getJournalFilePath();
      fs.appendFileSync(filePath, `${JSON.stringify(entry)}\n`, 'utf8');
      return { ok: true, filePath };
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn('[Self Modification Journal] append failed', {
        journalDir: this.journalDir,
        error: err.message,
      });
      return { ok: false, error: err.message };
    }
  }

  /** Daily journal file path (`journal-YYYY-MM-DD.jsonl`) for the current clock. */
  public getJournalFilePath(at: Date = this.now()): string {
    return path.join(this.journalDir, `journal-${at.toISOString().slice(0, 10)}.jsonl`);
  }
}
