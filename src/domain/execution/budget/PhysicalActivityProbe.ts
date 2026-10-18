/**
 * PhysicalActivityProbe (Phase P7.b.1) — strictly black-box progress evidence.
 *
 * The harness watches the guest process FROM THE OUTSIDE only: output chunks
 * on stdout/stderr and (when the host can observe it) accumulated CPU time.
 * A process that keeps producing bytes or burning CPU is physically alive;
 * one that consumed budget in total silence is a zombie. Zero SDKs, zero
 * instrumentation, zero proprietary contracts inside the guest — pure
 * functions over immutable evidence records, injectable clock.
 */

export interface PhysicalActivityEvidence {
  /** Epoch ms of the last stdout/stderr chunk observed. */
  readonly lastOutputAt: number | null;
  /** Total bytes observed across the streams. */
  readonly outputBytes: number;
  /** Latest accumulated CPU time sample in ms (when observable). */
  readonly lastCpuTimeMs: number | null;
  /** Previous accumulated CPU time sample — the advance baseline. */
  readonly previousCpuTimeMs: number | null;
}

export interface PhysicalActivityVerdict {
  readonly active: boolean;
  /** One-sentence audit receipt of WHY the process reads as active or silent. */
  readonly reason: string;
}

export interface ActivityVerdictOptions {
  /** Wall-clock now in epoch ms (injectable). */
  readonly now: number;
  /** Output older than this many ms no longer counts as physical activity. */
  readonly silenceThresholdMs?: number;
}

const DEFAULT_SILENCE_THRESHOLD_MS = 10_000;

/** Fresh zeroed evidence for a process that has not been observed yet. */
export function createActivityEvidence(): PhysicalActivityEvidence {
  return { lastOutputAt: null, outputBytes: 0, lastCpuTimeMs: null, previousCpuTimeMs: null };
}

/** Records one black-box output chunk (stdout or stderr). */
export function recordOutputChunk(
  evidence: PhysicalActivityEvidence,
  byteLength: number,
  at: number,
): PhysicalActivityEvidence {
  const bytes = Number.isFinite(byteLength) && byteLength > 0 ? byteLength : 0;
  return {
    ...evidence,
    outputBytes: evidence.outputBytes + bytes,
    lastOutputAt: Math.max(evidence.lastOutputAt ?? at, at),
  };
}

/** Records one accumulated-CPU-time sample; the previous sample becomes the advance baseline. */
export function recordCpuSample(
  evidence: PhysicalActivityEvidence,
  cpuTimeMs: number,
): PhysicalActivityEvidence {
  if (!Number.isFinite(cpuTimeMs) || cpuTimeMs < 0) {
    return evidence;
  }
  return {
    ...evidence,
    previousCpuTimeMs: evidence.lastCpuTimeMs,
    lastCpuTimeMs: cpuTimeMs,
  };
}

/**
 * Objective verdict: a process is physically active when it produced output
 * inside the silence window OR its accumulated CPU time advanced between the
 * last two samples. Everything else — including a first CPU sample with no
 * baseline — reads as silent: the armor never invents progress.
 */
export function evaluatePhysicalActivity(
  evidence: PhysicalActivityEvidence,
  options: ActivityVerdictOptions,
): PhysicalActivityVerdict {
  const thresholdMs = options.silenceThresholdMs ?? DEFAULT_SILENCE_THRESHOLD_MS;

  if (evidence.lastOutputAt !== null) {
    const silenceMs = Math.max(0, options.now - evidence.lastOutputAt);
    if (silenceMs <= thresholdMs) {
      return {
        active: true,
        reason: `produced ${evidence.outputBytes} byte(s) so far, last output ${Math.round(silenceMs / 100) / 10}s ago`,
      };
    }
  }

  if (
    evidence.lastCpuTimeMs !== null &&
    evidence.previousCpuTimeMs !== null &&
    evidence.lastCpuTimeMs > evidence.previousCpuTimeMs
  ) {
    return {
      active: true,
      reason: `accumulated cpu time advanced from ${evidence.previousCpuTimeMs}ms to ${evidence.lastCpuTimeMs}ms`,
    };
  }

  if (evidence.lastOutputAt === null) {
    return {
      active: false,
      reason: 'no observable output so far and no cpu advance was proven',
    };
  }
  const silentForMs = Math.max(0, options.now - evidence.lastOutputAt);
  return {
    active: false,
    reason: `silent for ${Math.round(silentForMs / 100) / 10}s (zombie or stuck): ${evidence.outputBytes} byte(s) produced in total`,
  };
}
