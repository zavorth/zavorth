import type { ThinkingStep } from './ThinkingStepNode.js';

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

  // If text ends with a paragraph break, all chunks are completed;
  // otherwise, the final chunk is still actively streaming.
  const completedParagraphs = (
    hasTrailingParagraphBreak ? paragraphChunks : paragraphChunks.slice(0, -1)
  )
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 0);

  if (completedParagraphs.length > 0) {
    const latest = completedParagraphs[completedParagraphs.length - 1];
    const lines = latest.split('\n').map((line) => line.trim()).filter((line) => line.length > 0);
    return lines[0] ?? '';
  }

  // If no completed paragraph exists yet, check if at least one complete line exists
  const lines = normalized.split('\n');
  if (lines.length > 1) {
    const firstLine = lines[0].trim();
    if (firstLine.length > 0) {
      return firstLine;
    }
  }

  // While typing the first partial line, return empty to prevent token-by-token jumping
  return '';
}

/**
 * Aggregates consecutive or mixed tool/read/edit/search steps into
 * human semantic summaries (e.g. "Read 4 files · edited 2 · ran 1 command").
 */
export function summarizeActivitySteps(steps?: readonly ThinkingStep[]): string {
  if (!steps || steps.length === 0) {
    return '';
  }

  let reads = 0;
  let edits = 0;
  let creates = 0;
  let searches = 0;
  let executions = 0;
  let others = 0;

  for (const step of steps) {
    switch (step.type) {
      case 'read':
        reads += 1;
        break;
      case 'edit':
        edits += 1;
        break;
      case 'create':
        creates += 1;
        break;
      case 'search':
      case 'web_search':
        searches += 1;
        break;
      case 'execute':
        executions += 1;
        break;
      default:
        others += 1;
        break;
    }
  }

  const parts: string[] = [];

  if (reads > 0) {
    parts.push(reads === 1 ? 'Read 1 file' : `Read ${reads} files`);
  }
  if (edits > 0) {
    parts.push(edits === 1 ? 'edited 1' : `edited ${edits}`);
  }
  if (creates > 0) {
    parts.push(creates === 1 ? 'created 1 file' : `created ${creates} files`);
  }
  if (searches > 0) {
    parts.push(searches === 1 ? 'searched 1 query' : `searched ${searches} queries`);
  }
  if (executions > 0) {
    parts.push(executions === 1 ? 'ran 1 command' : `ran ${executions} commands`);
  }
  if (parts.length === 0 && others > 0) {
    parts.push(others === 1 ? '1 tool step' : `${others} tool steps`);
  }

  return parts.join(' · ');
}
