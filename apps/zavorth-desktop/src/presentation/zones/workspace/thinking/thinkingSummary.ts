import type { ThinkingStep } from './ThinkingStepNode.js';
import type { SessionLiveSteps } from '../../../../core/session/sessionSliceStore.js';

/**
 * Returns only the first line of the latest completed paragraph while streaming.
 * Completed paragraphs are delimited by double newlines (\n\n).
 * This prevents frantic token-by-token UI line jumping.
 */
export function extractStableReasoningSummary(rawText: string): string {
  if (!rawText || !rawText.trim()) {
    return '';
  }

  const normalized = rawText.replace(/\r\n/g, '\n');
  const hasTrailingParagraphBreak = /\n\s*\n\s*$/.test(normalized);
  const paragraphChunks = normalized.split(/\n\s*\n/);

  const completedParagraphs = (
    hasTrailingParagraphBreak ? paragraphChunks : paragraphChunks.slice(0, -1)
  )
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 0);

  if (completedParagraphs.length > 0) {
    const latest = completedParagraphs[completedParagraphs.length - 1] ?? '';
    const lines = latest
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    return lines[0] ?? '';
  }

  const lines = normalized.split('\n');
  if (lines.length > 1) {
    const firstLine = lines[0]?.trim() ?? '';
    if (firstLine.length > 0) {
      return firstLine;
    }
  }

  return '';
}

/**
 * Resolves the live dynamic human-readable status label for the current task.
 * Prefers the active `update_steps` title, then the active running tool step,
 * then explicit runtime status, then stable reasoning summary, falling back to
 * the localized active label. Never hardcodes English verbs.
 */
export function resolveDynamicThinkingLabel(params: {
  readonly isCompleted: boolean;
  readonly liveSteps?: SessionLiveSteps | null | undefined;
  readonly steps?: readonly ThinkingStep[] | undefined;
  readonly activeStatusText?: string | undefined;
  readonly thinkingText?: string | undefined;
  readonly elapsedSeconds?: number | undefined;
  readonly localizedActiveFallback: string;
  readonly localizedCompletedLabel: string;
  readonly formatElapsed: (seconds: number) => string;
}): string {
  if (!params.isCompleted) {
    const activeLiveStep = params.liveSteps?.steps.find((s) => s.status === 'in_progress');
    if (activeLiveStep?.title.trim()) {
      return activeLiveStep.title.trim();
    }

    const runningToolStep = [...(params.steps ?? [])]
      .reverse()
      .find((s) => s.status === 'running' && s.label.trim().length > 0);
    if (runningToolStep) {
      return runningToolStep.label.trim();
    }

    if (params.activeStatusText?.trim()) {
      return params.activeStatusText.trim();
    }

    const stableReasoning = params.thinkingText
      ? extractStableReasoningSummary(params.thinkingText)
      : '';
    if (stableReasoning) {
      return stableReasoning;
    }

    return params.localizedActiveFallback;
  }

  if (typeof params.elapsedSeconds === 'number' && params.elapsedSeconds > 0) {
    return `${params.localizedCompletedLabel} · ${params.formatElapsed(params.elapsedSeconds)}`;
  }

  return params.localizedCompletedLabel;
}

/**
 * Produces a dynamic, language-agnostic summary of executed activity steps
 * using the actual task labels emitted during the run (no hardcoded English verbs).
 */
export function summarizeActivitySteps(
  steps?: readonly ThinkingStep[],
  formatStepsCount?: (count: number) => string,
): string {
  if (!steps || steps.length === 0) {
    return '';
  }

  const meaningfulLabels = steps
    .map((s) => s.label.trim())
    .filter((label) => label.length > 0);

  if (meaningfulLabels.length === 1) {
    return meaningfulLabels[0]!;
  }

  if (formatStepsCount) {
    return formatStepsCount(steps.length);
  }

  return `${steps.length}`;
}
