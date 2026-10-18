import type {
  DroppedToolCallCandidate,
  EmulatedToolParsingResult,
} from './emulation/CanonicalToolExtractionPipeline.js';

/**
 * Tool-call reflection policy: the single decision authority for how the
 * runtime reacts to malformed emulated tool calls, mirroring the reference
 * behavior of the hermes turn validator:
 * - per-class strike counters (invalid name / invalid arguments) instead of
 *   one global counter, so repeated JSON mistakes never silence name repair;
 * - mixed batches proceed: valid calls stay executable while dropped
 *   candidates are reported for error-result synthesis by the loop;
 * - truncated tool output refuses further model retries instead of looping;
 * - every assessment produces one structured `toolCallQuality` entry.
 */

export type ToolCallFailureClass = 'invalid-name' | 'invalid-json';

export const TOOL_CALL_MAX_STRIKES = 3;

export interface ToolCallReflectionState {
  readonly strikes: Readonly<Record<ToolCallFailureClass, number>>;
}

export function createToolCallReflectionState(): ToolCallReflectionState {
  return { strikes: { 'invalid-name': 0, 'invalid-json': 0 } };
}

export type ToolCallReflectionAction = 'proceed' | 'reflect' | 'refuse';

export interface ToolCallQualityEntry {
  readonly batchSize: number;
  readonly executable: number;
  readonly nameRepaired: number;
  readonly droppedInvalidName: number;
  readonly argumentsUnparsed: number;
  readonly truncated: boolean;
  readonly action: ToolCallReflectionAction;
}

export interface ToolCallBatchAssessment {
  readonly action: ToolCallReflectionAction;
  readonly reasons: readonly string[];
  readonly state: ToolCallReflectionState;
  readonly quality: ToolCallQualityEntry;
  /** Ids of the extracted calls that remain executable after the assessment. */
  readonly executableCallIds: readonly string[];
  /** Candidates rejected by grounding, kept for error-result synthesis in the loop. */
  readonly droppedCandidates: readonly DroppedToolCallCandidate[];
}

/** Canonical comparison key: trim, lowercase and collapse separators to `_`. */
export function normalizeToolNameKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[\s.\-]+/g, '_')
    .replace(/_+/g, '_');
}

/**
 * Edit distance capped at 2: name repair only ever accepts a distance of 1,
 * so anything above it is collapsed into a single "too far" answer.
 */
function boundedEditDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 1) {
    return 2;
  }
  const cols = b.length + 1;
  let previous: number[] = Array.from({ length: cols }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current: number[] = new Array<number>(cols).fill(0);
    current[0] = i;
    for (let j = 1; j < cols; j += 1) {
      const substitutionCost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + substitutionCost,
      );
    }
    previous = current;
  }
  return previous[cols - 1] ?? 2;
}

/**
 * Resolves a model-emitted tool name to the canonical offered name:
 * exact match, then case-insensitive match, then unique separator-normalized
 * match, then a unique single-edit repair. Ambiguity always resolves to null
 * (drop) instead of guessing a wrong tool.
 */
export function resolveToolName(candidate: string, offeredNames: readonly string[]): string | null {
  const trimmed = candidate.trim();
  if (!trimmed) {
    return null;
  }
  for (const offered of offeredNames) {
    if (offered === trimmed) {
      return offered;
    }
  }
  for (const offered of offeredNames) {
    if (offered.toLowerCase() === trimmed.toLowerCase()) {
      return offered;
    }
  }
  const key = normalizeToolNameKey(trimmed);
  const normalizedMatches = offeredNames.filter((offered) => normalizeToolNameKey(offered) === key);
  if (normalizedMatches.length > 1) {
    return null;
  }
  const normalizedOnly = normalizedMatches[0];
  if (normalizedOnly !== undefined) {
    return normalizedOnly;
  }
  const fuzzyMatches = offeredNames.filter(
    (offered) => boundedEditDistance(normalizeToolNameKey(offered), key) <= 1,
  );
  return fuzzyMatches.length === 1 ? fuzzyMatches[0] ?? null : null;
}

/**
 * Deterministic intent probe used only for truncation refusal: the content
 * plausibly aimed at a tool call (tag, JSON key or offered name mention).
 */
function hasToolIntentSignal(content: string | null, offeredTools?: readonly string[]): boolean {
  const text = (content || '').toLowerCase();
  if (!text) {
    return false;
  }
  if (text.includes('<tool') || text.includes('"tool')) {
    return true;
  }
  return (offeredTools || []).some((name) => Boolean(name) && text.includes(name.toLowerCase()));
}

/**
 * Truncated tool output (the provider hit its completion budget mid tool call)
 * must refuse retries: re-asking inside a cut-off generation only loops.
 */
export function isTruncatedToolOutput(input: {
  content: string | null;
  finishReason: string;
  offeredTools?: readonly string[];
}): boolean {
  return input.finishReason === 'length' && hasToolIntentSignal(input.content, input.offeredTools);
}

/**
 * Builds the one-turn reflection prompt for an unrecognized tool dialect,
 * derived from the emulation format actually offered on the route so the
 * retry teaches the same contract that was injected in the request phase.
 */
export function buildToolCallReflectionPrompt(input: {
  format?: 'XML_TAGS' | 'JSON_BLOCKS';
  toolNames: readonly string[];
}): string {
  const toolList = input.toolNames.join(', ');
  const head = 'Your previous reply intended to call a tool but the format was not recognized.';
  if (input.format === 'JSON_BLOCKS') {
    return [
      head,
      'Re-emit ONLY the tool call as a single JSON code block:',
      '```json',
      '{"tool": "tool_name", "parameters": {"param": "value"}}',
      '```',
      `Available tools: ${toolList}`,
    ].join('\n');
  }
  return [
    head,
    'Re-emit ONLY the tool call using exactly this XML format:',
    '<tool_call>',
    '  <name>tool_name</name>',
    '  <parameters>{"param": "value"}</parameters>',
    '</tool_call>',
    `Available tools: ${toolList}`,
  ].join('\n');
}

/**
 * Assesses one extraction outcome against the per-class strike state and
 * decides the reflection action: proceed (executable calls or nothing to do),
 * reflect (one more model attempt is warranted) or refuse (strike limit or
 * truncation — stop asking the model).
 */
export function assessToolCallBatch(input: {
  parsed: Pick<EmulatedToolParsingResult, 'toolCalls' | 'receipts'> & {
    droppedCandidates?: readonly DroppedToolCallCandidate[];
  };
  truncated?: boolean;
  state?: ToolCallReflectionState;
  maxStrikes?: number;
}): ToolCallBatchAssessment {
  const maxStrikes = input.maxStrikes ?? TOOL_CALL_MAX_STRIKES;
  const state = input.state ?? createToolCallReflectionState();
  const dropped = input.parsed.droppedCandidates ?? [];
  const receipts = input.parsed.receipts;
  const executableCallIds = input.parsed.toolCalls.map((call) => call.id);

  const baseQuality = {
    batchSize: input.parsed.toolCalls.length + dropped.length,
    executable: input.parsed.toolCalls.length,
    nameRepaired: receipts.filter((receipt) => receipt.nameRepaired).length,
    droppedInvalidName: dropped.length,
    argumentsUnparsed: receipts.filter((receipt) => receipt.argumentsUnparsed).length,
    truncated: input.truncated === true,
  };

  if (baseQuality.truncated) {
    return {
      action: 'refuse',
      reasons: ['tool output was truncated mid tool call; not retrying per reflection policy'],
      state,
      quality: { ...baseQuality, action: 'refuse' },
      executableCallIds,
      droppedCandidates: dropped,
    };
  }

  const nextState: ToolCallReflectionState = {
    strikes: {
      'invalid-name': Math.min(maxStrikes, state.strikes['invalid-name'] + baseQuality.droppedInvalidName),
      'invalid-json': Math.min(maxStrikes, state.strikes['invalid-json'] + baseQuality.argumentsUnparsed),
    },
  };

  const reasons: string[] = [];
  let action: ToolCallReflectionAction;
  if (nextState.strikes['invalid-name'] >= maxStrikes) {
    action = 'refuse';
    reasons.push(`invalid tool-name strike limit reached (${maxStrikes})`);
  } else if (nextState.strikes['invalid-json'] >= maxStrikes) {
    action = 'refuse';
    reasons.push(`invalid tool-arguments strike limit reached (${maxStrikes})`);
  } else if (baseQuality.executable > 0) {
    action = 'proceed';
    reasons.push('mixed batch: valid calls remain executable');
  } else if (baseQuality.droppedInvalidName > 0 || baseQuality.argumentsUnparsed > 0) {
    action = 'reflect';
    reasons.push('no executable calls and invalid candidates present; one reflection attempt is warranted');
  } else {
    action = 'proceed';
    reasons.push('no tool-call activity requiring reflection');
  }

  return {
    action,
    reasons,
    state: nextState,
    quality: { ...baseQuality, action },
    executableCallIds,
    droppedCandidates: dropped,
  };
}
