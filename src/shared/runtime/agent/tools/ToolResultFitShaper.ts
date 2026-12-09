export interface ToolResultFitOptions {
  readonly maxChars?: number;
  readonly headItems?: number;
  readonly tailItems?: number;
}

export interface ShapedToolResult {
  readonly text: string;
  readonly shaped: boolean;
  readonly originalChars: number;
  readonly finalChars: number;
  readonly strategy: 'passthrough' | 'json-array-summary' | 'line-head-tail' | 'char-head-tail';
}

const DEFAULT_MAX_CHARS = 12_000;
const DEFAULT_HEAD_ITEMS = 6;
const DEFAULT_TAIL_ITEMS = 3;

function tryShapeJsonArray(
  raw: string,
  maxChars: number,
  headItems: number,
  tailItems: number,
): string | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('[')) return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (!Array.isArray(parsed) || parsed.length <= headItems + tailItems) return null;
    const head = parsed.slice(0, headItems);
    const tail = parsed.slice(parsed.length - tailItems);
    const omitted = parsed.length - head.length - tail.length;
    const summaryPayload = {
      _shaped: true,
      totalItems: parsed.length,
      omittedItems: omitted,
      head,
      tail,
    };
    const serialized = JSON.stringify(summaryPayload, null, 2);
    if (serialized.length <= maxChars) return serialized;
    return `${serialized.slice(0, Math.max(256, maxChars - 64))}\n/* ... truncated (${parsed.length} total items) */`;
  } catch {
    return null;
  }
}

/**
 * Shapes oversized tool or connector outputs to fit within the active prompt
 * budget while preserving structural summaries, head items, and tail items
 * instead of blind character slicing.
 */
export function shapeToolResultToFit(
  rawOutput: string,
  options: ToolResultFitOptions = {},
): ShapedToolResult {
  const maxChars = Math.max(256, options.maxChars ?? DEFAULT_MAX_CHARS);
  const headItems = Math.max(1, options.headItems ?? DEFAULT_HEAD_ITEMS);
  const tailItems = Math.max(1, options.tailItems ?? DEFAULT_TAIL_ITEMS);
  const originalChars = rawOutput.length;

  if (originalChars <= maxChars) {
    return {
      text: rawOutput,
      shaped: false,
      originalChars,
      finalChars: originalChars,
      strategy: 'passthrough',
    };
  }

  const jsonShaped = tryShapeJsonArray(rawOutput, maxChars, headItems, tailItems);
  if (jsonShaped !== null) {
    return {
      text: jsonShaped,
      shaped: true,
      originalChars,
      finalChars: jsonShaped.length,
      strategy: 'json-array-summary',
    };
  }

  const lines = rawOutput.split(/\r?\n/);
  if (lines.length > headItems + tailItems + 2) {
    const headLines = lines.slice(0, headItems * 4);
    const tailLines = lines.slice(Math.max(headLines.length, lines.length - tailItems * 4));
    const omittedLines = Math.max(0, lines.length - headLines.length - tailLines.length);
    const marker = `\n... [${omittedLines} middle lines omitted to fit budget] ...\n`;
    const combined = `${headLines.join('\n')}${marker}${tailLines.join('\n')}`;
    if (combined.length <= maxChars) {
      return {
        text: combined,
        shaped: true,
        originalChars,
        finalChars: combined.length,
        strategy: 'line-head-tail',
      };
    }
  }

  const tailBudget = Math.floor(maxChars * 0.3);
  const headBudget = Math.max(128, maxChars - tailBudget - 64);
  const omittedChars = Math.max(0, originalChars - headBudget - tailBudget);
  const text = `${rawOutput.slice(0, headBudget)}\n... [${omittedChars} chars omitted] ...\n${rawOutput.slice(originalChars - tailBudget)}`;

  return {
    text,
    shaped: true,
    originalChars,
    finalChars: text.length,
    strategy: 'char-head-tail',
  };
}
