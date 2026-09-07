/**
 * Pure unified-diff text helpers. No DOM, no imports — safe for any runtime.
 */

export const DIFF_CANDIDATE_FIELDS = ['preview', 'diff', 'patch', 'content'] as const;

const UNIFIED_DIFF_RE = /(^|\n)(diff --git |@@\s+-|\+\+\+ b\/|--- a\/)/;

export function extractDiffCandidate(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function looksLikeDiffText(text: unknown): boolean {
  const raw = typeof text === 'string' ? text : '';
  return raw.includes('@@') && UNIFIED_DIFF_RE.test(raw);
}

export function extractApprovalDiff(approval: Record<string, unknown> = {}): string | null {
  for (const field of DIFF_CANDIDATE_FIELDS) {
    const text = extractDiffCandidate(approval[field]);
    if (text.trim() && looksLikeDiffText(text)) {
      return text;
    }
  }
  const payload = (approval as { payload?: Record<string, unknown> }).payload;
  if (payload) {
    for (const field of DIFF_CANDIDATE_FIELDS) {
      const text = extractDiffCandidate(payload[field]);
      if (text.trim() && looksLikeDiffText(text)) {
        return text;
      }
    }
  }
  return null;
}

export function countDiffLines(text: string): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const line of text.split('\n')) {
    if (line.startsWith('+') && !line.startsWith('+++')) added += 1;
    else if (line.startsWith('-') && !line.startsWith('---')) removed += 1;
  }
  return { added, removed };
}

export function diffFileLabel(text: string, fallback: string): string {
  const match = /^\+\+\+ b\/(.+)$/m.exec(text) || /^diff --git a\/.+ b\/(.+)$/m.exec(text);
  return match?.[1] || fallback;
}
