/**
 * CanvasTelemetrySinkService — server-side ingestion sink for canvas
 * console telemetry. The governed workspace route forwards browser
 * console entries here; every entry is validated against the canonical
 * CanvasConsoleEntrySchema (inbound payloads are untrusted), grouped by
 * level + normalized message (trim + collapsed whitespace) for
 * recurrence diagnostics, and optionally mirrored to an append-only
 * JSONL log that is reloaded on construction.
 *
 * Persistence contract: memory-only by default (persistDir null). When a
 * persistDir is configured, accepted entries append to
 * <persistDir>/entries.jsonl and a fresh instance hydrates its groups
 * from that log. All filesystem operations are best effort — telemetry
 * ingestion must never throw.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  CanvasConsoleEntrySchema,
  type CanvasConsoleEntry,
} from './infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';

/** File name of the append-only JSONL log inside persistDir. */
const ENTRIES_FILE_NAME = 'entries.jsonl';

/** A recurrence group aggregated per level + normalized message. */
export interface CanvasTelemetryRecurrence {
  /** Group signature: `<level>:<normalized message>`. */
  readonly signature: string;
  /** How many accepted entries share the signature. */
  readonly count: number;
  /** Epoch milliseconds of the most recent entry in the group. */
  readonly lastTimestamp: number;
  /** The most recent accepted entry of the group. */
  readonly sample: CanvasConsoleEntry;
}

export interface CanvasTelemetrySinkServiceOptions {
  /**
   * Directory holding the JSONL log. null (default) = memory only.
   * When set, the directory is created on demand and the log is
   * reloaded on construction.
   */
  readonly persistDir?: string | null;
}

/** Mutable accumulator behind each recurrence group. */
interface TelemetryGroup {
  signature: string;
  count: number;
  lastTimestamp: number;
  sample: CanvasConsoleEntry;
}

export class CanvasTelemetrySinkService {
  private readonly groups = new Map<string, TelemetryGroup>();
  private readonly entriesFile: string | null;

  public constructor(options?: CanvasTelemetrySinkServiceOptions) {
    const requested = options?.persistDir ?? null;
    const persistDir = typeof requested === 'string' && requested.trim().length > 0
      ? path.resolve(requested.trim())
      : null;
    this.entriesFile = persistDir ? path.join(persistDir, ENTRIES_FILE_NAME) : null;
    if (persistDir) {
      this.ensurePersistDir();
      this.loadEntriesFromDisk();
    }
  }

  /**
   * Validates and accepts console entries. Invalid entries are skipped
   * (never throw); returns the number of accepted entries.
   */
  public ingest(entries: readonly CanvasConsoleEntry[]): number {
    let accepted = 0;
    for (const raw of entries) {
      const parsed = CanvasConsoleEntrySchema.safeParse(raw);
      if (!parsed.success) continue;
      this.recordValidatedEntry(parsed.data);
      accepted += 1;
    }
    return accepted;
  }

  /**
   * Recurrence groups with at least `threshold` entries (default 2),
   * sorted by count descending (most recurring first; latest timestamp
   * breaks ties deterministically).
   */
  public recurrences(threshold = 2): CanvasTelemetryRecurrence[] {
    const minimum = typeof threshold === 'number' && Number.isFinite(threshold)
      ? Math.max(1, Math.floor(threshold))
      : 2;
    return Array.from(this.groups.values())
      .filter((group) => group.count >= minimum)
      .map((group) => ({
        signature: group.signature,
        count: group.count,
        lastTimestamp: group.lastTimestamp,
        sample: group.sample,
      }))
      .sort((left, right) => right.count - left.count || right.lastTimestamp - left.lastTimestamp);
  }

  /** Clears the in-memory groups and removes the persisted JSONL log (best effort). */
  public clear(): void {
    this.groups.clear();
    if (!this.entriesFile) return;
    try {
      if (fs.existsSync(this.entriesFile)) {
        fs.rmSync(this.entriesFile, { force: true });
      }
    } catch (error: unknown) {
      logger.warn('[CanvasTelemetrySink] Failed to remove persisted entries log', error);
    }
  }

  /** Groups an accepted entry and appends it to the JSONL log when persistence is on. */
  private recordValidatedEntry(entry: CanvasConsoleEntry): void {
    const signature = CanvasTelemetrySinkService.signatureFor(entry);
    const existing = this.groups.get(signature);
    if (existing) {
      existing.count += 1;
      if (entry.timestamp >= existing.lastTimestamp) {
        existing.lastTimestamp = entry.timestamp;
        existing.sample = entry;
      }
    } else {
      this.groups.set(signature, {
        signature,
        count: 1,
        lastTimestamp: entry.timestamp,
        sample: entry,
      });
    }
    this.appendEntryToDisk(entry);
  }

  /** Group signature: `<level>:<normalized message>` (trim + collapse whitespace). */
  private static signatureFor(entry: CanvasConsoleEntry): string {
    const normalizedMessage = entry.message.trim().replace(/\s+/g, ' ');
    return `${entry.level}:${normalizedMessage}`;
  }

  /** Creates the persistence directory when missing (best effort). */
  private ensurePersistDir(): void {
    if (!this.entriesFile) return;
    try {
      fs.mkdirSync(path.dirname(this.entriesFile), { recursive: true });
    } catch (error: unknown) {
      logger.warn('[CanvasTelemetrySink] Failed to create persistence directory', error);
    }
  }

  /** Appends one accepted entry as a JSONL line (best effort, never throws). */
  private appendEntryToDisk(entry: CanvasConsoleEntry): void {
    if (!this.entriesFile) return;
    try {
      fs.appendFileSync(this.entriesFile, `${JSON.stringify(entry)}\n`, 'utf8');
    } catch (error: unknown) {
      logger.warn('[CanvasTelemetrySink] Failed to append persisted entry', error);
    }
  }

  /** Rehydrates groups from the JSONL log; corrupt lines are skipped. */
  private loadEntriesFromDisk(): void {
    if (!this.entriesFile || !fs.existsSync(this.entriesFile)) return;
    try {
      const content = fs.readFileSync(this.entriesFile, 'utf8');
      for (const line of content.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        let parsed: unknown;
        try {
          parsed = JSON.parse(trimmed);
        } catch {
          continue;
        }
        const validated = CanvasConsoleEntrySchema.safeParse(parsed);
        if (validated.success) {
          this.replayEntryWithoutDisk(validated.data);
        }
      }
    } catch (error: unknown) {
      logger.warn('[CanvasTelemetrySink] Failed to load persisted entries', error);
    }
  }

  /** Replays a persisted entry into the in-memory groups without re-appending it. */
  private replayEntryWithoutDisk(entry: CanvasConsoleEntry): void {
    const signature = CanvasTelemetrySinkService.signatureFor(entry);
    const existing = this.groups.get(signature);
    if (existing) {
      existing.count += 1;
      if (entry.timestamp >= existing.lastTimestamp) {
        existing.lastTimestamp = entry.timestamp;
        existing.sample = entry;
      }
    } else {
      this.groups.set(signature, {
        signature,
        count: 1,
        lastTimestamp: entry.timestamp,
        sample: entry,
      });
    }
  }
}

let moduleSink: CanvasTelemetrySinkService | null = null;

/**
 * Module-level singleton used by the governed workspace route. Memory
 * only by default — the optional JSONL persistence is an explicit
 * constructor concern, never a singleton default.
 */
export function getCanvasTelemetrySink(): CanvasTelemetrySinkService {
  if (!moduleSink) {
    moduleSink = new CanvasTelemetrySinkService();
  }
  return moduleSink;
}
