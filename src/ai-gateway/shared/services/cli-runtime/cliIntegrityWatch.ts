import { listIntegrityPins, verifyIntegrityPin, type IntegrityPinStatus } from "./cliIntegrity";
import { logger } from "../../utils/logger";

/**
 * Continuous integrity watch: re-verifies every recorded pin on demand
 * (audit) or on a schedule (watcher). Drift is reported on transitions —
 * the first observation of a non-ok pin fires once, then only changes fire.
 */

export type IntegrityAuditEntry = {
  toolId: string;
  status: IntegrityPinStatus;
  expected: string | null;
  actual: string | null;
};

export type IntegrityAuditSummary = {
  checkedAt: string;
  total: number;
  ok: number;
  changed: number;
  unreadable: number;
  missing: number;
  entries: IntegrityAuditEntry[];
};

export function auditIntegrity(): IntegrityAuditSummary {
  const entries: IntegrityAuditEntry[] = [];
  let ok = 0;
  let changed = 0;
  let unreadable = 0;
  for (const pin of listIntegrityPins()) {
    const verified = verifyIntegrityPin(pin.toolId, pin.commandPath);
    entries.push({ toolId: pin.toolId, status: verified.status, expected: verified.expected, actual: verified.actual });
    if (verified.status === "ok") ok += 1;
    else if (verified.status === "changed") changed += 1;
    else unreadable += 1;
  }
  return {
    checkedAt: new Date().toISOString(),
    total: entries.length,
    ok,
    changed,
    unreadable,
    missing: 0,
    entries,
  };
}

export type IntegrityWatchHandle = {
  stop: () => void;
  readonly checks: number;
};

export type IntegrityWatchOptions = {
  intervalMs?: number;
  onDrift: (entries: IntegrityAuditEntry[], summary: IntegrityAuditSummary) => void;
  onError?: (error: unknown) => void;
};

const MIN_WATCH_INTERVAL_MS = 1000;
const MAX_WATCH_INTERVAL_MS = 24 * 60 * 60 * 1000;

export function startIntegrityWatch(options: IntegrityWatchOptions): IntegrityWatchHandle {
  const intervalMs = Math.max(
    MIN_WATCH_INTERVAL_MS,
    Math.min(MAX_WATCH_INTERVAL_MS, Math.floor(Number(options.intervalMs) || 60000)),
  );
  const seen = new Map<string, IntegrityPinStatus>();
  let checks = 0;
  let stopped = false;

  const tick = (): void => {
    if (stopped) return;
    checks += 1;
    try {
      const summary = auditIntegrity();
      const fresh: IntegrityAuditEntry[] = [];
      for (const entry of summary.entries) {
        const previous = seen.get(entry.toolId);
        seen.set(entry.toolId, entry.status);
        if (entry.status !== "ok" && previous !== entry.status) {
          fresh.push(entry);
        }
      }
      if (fresh.length > 0) {
        options.onDrift(fresh, summary);
      }
    } catch (error: unknown) {
      logger.warn("[Zavorth Integrity Watch] tick failed", error);
      if (options.onError) options.onError(error);
    }
  };

  const timer = setInterval(tick, intervalMs);
  timer.unref?.();
  // An immediate first check keeps feedback fast without waiting one
  // interval. Pre-existing drift fires once on first sight, then only
  // transitions fire — no repeat spam while a drift persists.
  void Promise.resolve().then(() => {
    if (!stopped) tick();
  });

  return {
    stop: () => {
      stopped = true;
      clearInterval(timer);
    },
    get checks() {
      return checks;
    },
  };
}
