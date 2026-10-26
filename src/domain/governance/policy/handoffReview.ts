import { detectPromptInjectionIndicators } from '../../domain/security/UntrustedContent.js';
import { HandoffAuditor } from './handoffAuditor.js';

export type HandoffStep = {
  toolName: string;
  capabilities?: string[];
  target?: string;
};

export type HandoffReview = {
  rule: string;
  stage: string;
  reasons: string[];
  steps: number;
};

export type HandoffTextReview = {
  injectionRules: string[];
  scannedChars: number;
};

/**
 * Cumulative handoff review. Replays a tool-step transcript through a fresh
 * auditor so fragmented sequences (benign in isolation, malicious together)
 * are judged as a whole at every handoff boundary.
 */
export function reviewHandoffTranscript(steps: HandoffStep[]): HandoffReview | null {
  const auditor = new HandoffAuditor();
  for (const step of steps.slice(0, 200)) {
    auditor.record({
      toolName: String(step.toolName || 'unknown-tool'),
      capabilities: Array.isArray(step.capabilities) ? step.capabilities.map(String).slice(0, 20) : [],
      target: typeof step.target === 'string' ? step.target.slice(0, 1024) : undefined,
    });
  }
  const finding = auditor.audit();
  if (!finding) {
    return null;
  }
  return { ...finding, steps: Math.min(steps.length, 200) };
}

/**
 * Screens handoff-assembled text (resume prompts, carry-forward notes) for
 * injected instructions smuggled in from untrusted surfaces. Advisory: flags,
 * never rewrites, so operator context is preserved verbatim.
 */
export function reviewHandoffText(...texts: Array<string | null | undefined>): HandoffTextReview {
  const combined = texts.filter((text): text is string => typeof text === 'string' && text.trim().length > 0).join('\n');
  if (!combined) {
    return { injectionRules: [], scannedChars: 0 };
  }
  const findings = detectPromptInjectionIndicators(combined.slice(0, 20000));
  return {
    injectionRules: Array.from(new Set(findings.map((finding) => finding.rule))).sort(),
    scannedChars: Math.min(combined.length, 20000),
  };
}
