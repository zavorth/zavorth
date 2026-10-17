import type { CanvasNode } from '../../surface/canvas/domain/CanvasNodeSchemas.js';

/**
 * VisualArtifactKindJudge — deterministic, language-neutral classifier for
 * the `emit_visual_artifact` kind. Every decision is driven by structural
 * evidence only: governed schema node families and universal text syntax
 * (markdown pipe tables, fenced code blocks, task-list checkboxes, numeric
 * key/value series). No keyword lexicons are used, so content written in any
 * language receives the same routing; when no structural evidence exists the
 * verdict degrades gracefully to `document`.
 *
 * Pure and synchronous: zero I/O, zero randomness — the same input always
 * yields the same verdict. Rules run in a fixed precedence order (documented
 * per rule below); the first matching rule wins.
 */

export type VisualArtifactKind = 'chart' | 'table' | 'form_approval' | 'code_preview' | 'document';

export interface VisualArtifactKindInput {
  title: string;
  nodes: readonly CanvasNode[];
}

const CHECKBOX_PATTERN = /^\s*(?:[-*+]\s*)?\[[ xX]\]\s/;
const PIPE_ROW_PATTERN = /^\s*\|/;
const FENCE_PATTERN = /^\s*(```|~~~)/;
const NUMERIC_SERIES_PATTERN = /^\s*(?:[-*]\s*)?[^:\n]{1,60}:\s*(-?\d+(?:[.,]\d+)?)/;

interface NodeEvidence {
  titles: string[];
  bodies: string[];
  stepLabels: string[];
  seriesNodes: number;
}

/** Collects every searchable text fragment of a node subtree, in document order. */
export function collectNodeText(node: CanvasNode, sink: NodeEvidence): void {
  if (node.type === 'metric' || node.type === 'ticker') sink.seriesNodes += 1;
  if (node.type === 'container') {
    if (node.title) sink.titles.push(node.title);
    for (const child of node.children) collectNodeText(child, sink);
    return;
  }
  if (node.type === 'card') {
    sink.titles.push(node.title);
    sink.bodies.push(node.body);
    return;
  }
  if (node.type === 'metric') {
    sink.titles.push(node.label);
    return;
  }
  if (node.type === 'flow') {
    sink.titles.push(node.title);
    for (const step of node.steps) sink.stepLabels.push(step.label);
    return;
  }
  // ticker
  for (const item of node.items) sink.titles.push(item.label);
}

/** Counts lines matching a structural pattern across all collected bodies. */
function countMatchingLines(texts: readonly string[], pattern: RegExp): number {
  let count = 0;
  for (const text of texts) {
    for (const line of text.split('\n')) {
      if (pattern.test(line)) count += 1;
    }
  }
  return count;
}

/**
 * Classifies the artifact kind from structural payload evidence.
 * Precedence (first match wins):
 *  1. Task-list checkbox items (neutral approval-workflow syntax) -> form_approval
 *  2. Markdown pipe-table rows (>= 2) in any body                 -> table
 *  3. Metric or ticker nodes anywhere in the tree                 -> chart
 *  4. Fenced code blocks (>= 2 fence markers) in any body         -> code_preview
 *  5. Numeric key/value series (>= 3 `label: number` lines)       -> chart
 *  6. No structural evidence                                      -> document
 */
export function classifyVisualArtifactKind(input: VisualArtifactKindInput): VisualArtifactKind {
  const sink: NodeEvidence = { titles: [], bodies: [], stepLabels: [], seriesNodes: 0 };
  for (const node of input.nodes) collectNodeText(node, sink);

  if (
    countMatchingLines(sink.bodies, CHECKBOX_PATTERN) >= 1 ||
    countMatchingLines(sink.stepLabels, CHECKBOX_PATTERN) >= 1
  ) {
    return 'form_approval';
  }

  if (countMatchingLines(sink.bodies, PIPE_ROW_PATTERN) >= 2) {
    return 'table';
  }

  if (sink.seriesNodes > 0) {
    return 'chart';
  }

  if (countMatchingLines(sink.bodies, FENCE_PATTERN) >= 2) {
    return 'code_preview';
  }

  if (countMatchingLines(sink.bodies, NUMERIC_SERIES_PATTERN) >= 3) {
    return 'chart';
  }

  return 'document';
}

const NUMERIC_TOKEN_PATTERN = /\b\d+(?:[.,]\d+)?\b/g;

/**
 * Detects payloads whose verdict was `document` but whose bodies still hint
 * at unrecognized structure: either a high density of numeric values (a
 * possible series written in prose) or delimiter-separated cell rows (a
 * possible table without pipe syntax). Used to decide whether escalating to
 * the tier-2 LLM proposal is worth the call; plain prose never escalates.
 */
export function hasAmbiguousStructure(nodes: readonly CanvasNode[]): boolean {
  const sink: NodeEvidence = { titles: [], bodies: [], stepLabels: [], seriesNodes: 0 };
  for (const node of nodes) collectNodeText(node, sink);

  let numericTokens = 0;
  for (const body of sink.bodies) {
    numericTokens += (body.match(NUMERIC_TOKEN_PATTERN) ?? []).length;
  }
  if (numericTokens >= 4) return true;

  let delimitedRows = 0;
  for (const body of sink.bodies) {
    for (const line of body.split('\n')) {
      if (line.split(/[,;\t]/).length >= 3) delimitedRows += 1;
    }
  }
  return delimitedRows >= 3;
}
