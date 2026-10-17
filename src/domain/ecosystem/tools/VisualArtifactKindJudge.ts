import type { CanvasNode } from '../../surface/canvas/domain/CanvasNodeSchemas.js';

/**
 * VisualArtifactKindJudge — deterministic semantic classifier for the
 * `emit_visual_artifact` kind (FASE 4). Given the artifact title and its
 * validated canvas nodes, it selects the presentation kind that matches the
 * payload shape, preventing format hallucinations from the emitting agent:
 * tabular content routes to `table`, metric/ticker payloads route to
 * `chart`, review/approval intent routes to `form_approval`, code bodies
 * route to `code_preview`, and everything else falls back to `document`.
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

const APPROVAL_PATTERN =
  /\b(approv\w*|sign[\s-]?off|checklist|sign[- ]?off process|aprov\w*|revisão e aprovação|verificar e aprovar)\b/i;

const CODE_PATTERN =
  /(```|~~~|\bfunction\b|\bconst\b|\blet\b|\bclass\b|\bdef\b|\bimport\b|\bexport\b|\bsnippet\b|\bdiff\b|<\w+>|=>|\{\s*$)/;

const TABLE_PATTERN = /\b(rows?|columns?|records?|table|tabela|linhas?|colunas?|registros?|listagem|inventory|matriz)\b/i;

const CHART_PATTERN =
  /\b(chart|graph|trend|time[\s-]?series|series|latency|throughput|p95|p99|histogram|gráfico|grafico|série|serie|tendência|tendencia|evolução|evolucao)\b/i;

/** Collects every searchable text fragment of a node subtree, in document order. */
export function collectNodeText(
  node: CanvasNode,
  sink: { titles: string[]; bodies: string[]; stepLabels: string[]; seriesNodes: number },
): void {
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

/** Counts markdown pipe-table rows (lines starting with `|`) inside a body. */
function countPipeTableRows(bodies: readonly string[]): number {
  let rows = 0;
  for (const body of bodies) {
    for (const line of body.split('\n')) {
      if (line.trimStart().startsWith('|')) rows += 1;
    }
  }
  return rows;
}

function matchesAny(pattern: RegExp, texts: readonly string[]): boolean {
  return texts.some((text) => pattern.test(text));
}

/**
 * Classifies the artifact kind from the payload evidence.
 * Precedence (first match wins):
 *  1. Approval intent in the title or flow-step labels  -> form_approval
 *  2. Pipe-table rows in any body (structural tabular)  -> table
 *  3. Metric or ticker nodes (structural series)        -> chart
 *  4. Code fences / code tokens in any text             -> code_preview
 *  5. Table lexicon in title or bodies                  -> table
 *  6. Chart lexicon in title or bodies                  -> chart
 *  7. Fallback                                          -> document
 */
export function classifyVisualArtifactKind(input: VisualArtifactKindInput): VisualArtifactKind {
  const sink = { titles: [] as string[], bodies: [] as string[], stepLabels: [] as string[], seriesNodes: 0 };
  for (const node of input.nodes) collectNodeText(node, sink);

  const title = input.title ?? '';
  const titleAndBodies = [title, ...sink.titles, ...sink.bodies];

  // 1. Review/approval intent (title carries it, or a flow step asks for it).
  if (APPROVAL_PATTERN.test(title) || matchesAny(APPROVAL_PATTERN, sink.stepLabels)) {
    return 'form_approval';
  }

  // 2. Structural tabular: markdown pipe tables in any body.
  if (countPipeTableRows(sink.bodies) >= 2) {
    return 'table';
  }

  // 3. Structural series: metric/ticker nodes anywhere in the tree are
  //    governed chart inputs.
  if (sink.seriesNodes > 0) {
    return 'chart';
  }

  // 4. Code payloads: fences or code tokens in titles/bodies/step labels.
  if (matchesAny(CODE_PATTERN, titleAndBodies) || matchesAny(CODE_PATTERN, sink.stepLabels)) {
    return 'code_preview';
  }

  // 5. Lexical tabular intent.
  if (matchesAny(TABLE_PATTERN, titleAndBodies)) {
    return 'table';
  }

  // 6. Lexical series/metric intent.
  if (matchesAny(CHART_PATTERN, titleAndBodies)) {
    return 'chart';
  }

  return 'document';
}
