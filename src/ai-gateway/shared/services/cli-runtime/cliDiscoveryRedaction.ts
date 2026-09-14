import os from "os";
import type { RankedCliCandidate } from "./cliDiscoveryOrchestrator";

/**
 * Redaction boundary: absolute paths never leave the machine. LLM phases
 * receive names, scores, source kinds and sanitized version hints only.
 * Redaction always applies — local or cloud — because it costs nothing.
 */

export type RedactedCliCandidate = {
  index: number;
  observedName: string;
  score: number;
  sourceKind: string;
  versionHint: string | null;
  runnable: boolean | null;
};

const HOME_ALIASES = [os.homedir(), process.env.USERPROFILE || ""].filter(Boolean);

export function redactPathLikeText(value: string): string {
  let redacted = String(value || "");
  for (const home of HOME_ALIASES) {
    if (home && redacted.includes(home)) {
      redacted = redacted.split(home).join("~");
    }
  }
  redacted = redacted
    .replace(/[A-Za-z]:[\\/][^\s"']*/g, "<path>")
    .replace(/~[\\/][^\s"']*/g, "<path>")
    .replace(/\/(?:home|Users)\/[^\s"']*/g, "<path>");
  return redacted;
}

export function sanitizeVersionHint(hint: string | null): string | null {
  if (!hint) return null;
  const match = /^([a-z0-9_+-]+(?:\s+[vV]?\d[\w.+-]*)?)/.exec(String(hint).trim());
  if (!match) return null;
  const cleaned = match[1].trim();
  return cleaned || null;
}

function displayNameFor(observedName: string): string {
  const raw = String(observedName || "").trim();
  // Observed names are binary or package names — but a source may echo a
  // full path. Only the trailing name ever leaves the machine.
  const base = raw.split(/[\\/]/).pop() || raw;
  return base.slice(0, 64);
}

export function redactCandidatesForLlm(
  candidates: RankedCliCandidate[],
  runnableByPath?: Map<string, boolean | null>,
): RedactedCliCandidate[] {
  return candidates.slice(0, 8).map((candidate, index) => ({
    index,
    observedName: displayNameFor(candidate.observedName),
    score: Math.round(candidate.score * 10000) / 10000,
    sourceKind: String(candidate.evidences[0]?.sourceId || "unknown").slice(0, 32),
    versionHint: sanitizeVersionHint(
      candidate.evidences.map((item) => item.hint).find((hint) => Boolean(hint)) || null,
    ),
    runnable: runnableByPath?.get(candidate.candidatePath) ?? null,
  }));
}

export function assertNoAbsolutePaths(payload: unknown): boolean {
  const text = JSON.stringify(payload || {});
  if (/[A-Za-z]:[\\/]/.test(text)) return false;
  const home = os.homedir();
  if (home && text.includes(home)) return false;
  return true;
}
