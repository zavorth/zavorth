/**
 * CanvasStreamingGenerationService tests — the progressive canvas parse
 * contract (D3): structural repair of truncated JSON payloads, canonical
 * schema validation, deterministic G4-parity partial salvage, and the
 * accumulating assembler. Node environment; no network, no provider.
 */

import { describe, expect, it } from '@jest/globals';
import {
  CanvasProgressiveDocumentAssembler,
  parsePartialCanvasDocument,
} from '../../../../../src/domain/surface/canvas/application/services/CanvasStreamingGenerationService.js';
import { DIAGNOSTIC_CARD_TITLE_PREFIX } from '../../../../../src/domain/surface/canvas/presentation/nodes/diagnostic.js';
import type { CanvasNode } from '../../../../../src/domain/surface/canvas/domain/CanvasNodeSchemas.js';

/** Type-safe accessor: asserts the node is a card so members are reachable. */
function expectCard(node: CanvasNode | undefined): { title: string; body: string } {
  if (!node || node.type !== 'card') {
    throw new Error(`expected a card node, got type "${node?.type ?? 'undefined'}"`);
  }
  return node;
}

const FULL_DOC = {
  schemaVersion: '1.0.0',
  canvasId: 'canvas-stream-1',
  title: 'Streamed canvas',
  nodes: [
    { id: 'node-1', type: 'card', title: 'First', body: 'First body' },
    { id: 'node-2', type: 'metric', label: 'Latency', value: 42, unit: 'ms' },
    {
      id: 'node-3',
      type: 'flow',
      title: 'Deploy',
      steps: [{ label: 'Build', status: 'done' }],
    },
  ],
};
const FULL_DOC_JSON = JSON.stringify(FULL_DOC);

describe('parsePartialCanvasDocument — truncated payload repair', () => {
  it('returns the complete nodes so far when cut mid-node inside the nodes array', () => {
    // Cut inside node-3's object (after node-2 has fully closed).
    const cut = FULL_DOC_JSON.indexOf('"node-3"');
    expect(cut).toBeGreaterThan(0);
    const truncated = FULL_DOC_JSON.slice(0, cut);

    const document = parsePartialCanvasDocument(truncated);

    // The salvage contract accepts the repaired root (identity fields precede
    // the array in this payload), so a document IS returned with the
    // complete nodes so far.
    expect(document).not.toBeNull();
    expect(document?.canvasId).toBe('canvas-stream-1');
    expect(document?.title).toBe('Streamed canvas');
    expect(document?.nodes.map((node) => node.id)).toEqual(['node-1', 'node-2']);
  });

  it('repairs a cut that lands inside a nested node member (unterminated string)', () => {
    const cut = FULL_DOC_JSON.indexOf('"Deploy"');
    expect(cut).toBeGreaterThan(0);
    const truncated = FULL_DOC_JSON.slice(0, cut);

    const document = parsePartialCanvasDocument(truncated);

    // The complete nodes so far survive untouched; the in-flight node-3 has
    // a parseable partial shell ({"id":"node-3","type":"flow"}) that is not
    // schema-valid, so the G4-parity salvage replaces it with a diagnostic
    // card — the deepest parseable repair keeps maximum streamed content.
    expect(document).not.toBeNull();
    const ids = document?.nodes.map((node) => node.id) ?? [];
    expect(ids).toContain('node-1');
    expect(ids).toContain('node-2');
    expect(ids).toHaveLength(3);
    const partialNode = document?.nodes[2];
    expect(partialNode?.type).toBe('card');
    expect(expectCard(partialNode).title.startsWith(DIAGNOSTIC_CARD_TITLE_PREFIX)).toBe(true);
  });

  it('returns null for garbage input and never throws', () => {
    expect(parsePartialCanvasDocument('this is not json at all')).toBeNull();
    expect(parsePartialCanvasDocument('{ broken')).toBeNull();
    expect(parsePartialCanvasDocument('{"a"')).toBeNull();
    expect(parsePartialCanvasDocument('{"a": ')).toBeNull();
    expect(parsePartialCanvasDocument('{"a": "va')).toBeNull();
    expect(parsePartialCanvasDocument('["unterminated')).toBeNull();
    expect(parsePartialCanvasDocument('{"a": "b", "title"')).toBeNull();
  });

  it('returns null for an empty or whitespace-only string', () => {
    expect(parsePartialCanvasDocument('')).toBeNull();
    expect(parsePartialCanvasDocument('   \n\t ')).toBeNull();
  });

  it('parses full valid JSON into the full document', () => {
    const document = parsePartialCanvasDocument(FULL_DOC_JSON);

    expect(document).toEqual(FULL_DOC);
  });

  it('parses full valid JSON wrapped in markdown fences or prose', () => {
    expect(parsePartialCanvasDocument('```json\n' + FULL_DOC_JSON + '\n```')).toEqual(FULL_DOC);
    expect(parsePartialCanvasDocument('Here is the canvas:\n' + FULL_DOC_JSON)).toEqual(FULL_DOC);
  });

  it('keeps only complete members: a trailing dangling key never survives', () => {
    const truncated = '{"canvasId": "c-9", "title": "T", "nodes": [], "schemaVersion"';
    const document = parsePartialCanvasDocument(truncated);

    // The dangling key is dropped; the repaired root has no nodes content
    // to salvage (empty array) but IS schema-valid with zero nodes.
    expect(document).not.toBeNull();
    expect(document?.canvasId).toBe('c-9');
    expect(document?.nodes).toEqual([]);
  });

  it('drops duplicate node ids (first occurrence wins, whole-document scope)', () => {
    const payload = JSON.stringify({
      schemaVersion: '1.0.0',
      canvasId: 'c-dup',
      title: 'Duplicates',
      nodes: [
        { id: 'dup', type: 'card', title: 'First', body: 'kept' },
        { id: 'dup', type: 'card', title: 'Second', body: 'dropped' },
      ],
    });

    const document = parsePartialCanvasDocument(payload);

    expect(document?.nodes).toHaveLength(1);
    expect(document?.nodes[0]).toEqual({ id: 'dup', type: 'card', title: 'First', body: 'kept' });
  });

  it('is pure: the same input produces the same output', () => {
    const truncated = FULL_DOC_JSON.slice(0, FULL_DOC_JSON.indexOf('"node-3"'));
    expect(parsePartialCanvasDocument(truncated)).toEqual(parsePartialCanvasDocument(truncated));
  });
});

describe('parsePartialCanvasDocument — partial salvage parity', () => {
  it('keeps valid nodes and replaces unrecoverable ones with diagnostic cards', () => {
    const truncated =
      '{"schemaVersion":"1.0.0","canvasId":"c-salv","title":"Salvage","nodes":' +
      '[{"id":"n1","type":"card","title":"A","body":"B"},{"id":"bad","type":"mystery"},';

    const document = parsePartialCanvasDocument(truncated);

    expect(document).not.toBeNull();
    expect(document?.canvasId).toBe('c-salv');
    expect(document?.nodes).toHaveLength(2);
    expect(document?.nodes[0]).toEqual({ id: 'n1', type: 'card', title: 'A', body: 'B' });
    const diagnostic = document?.nodes[1];
    expect(diagnostic?.type).toBe('card');
    const diagnosticCard = expectCard(diagnostic);
    expect(diagnosticCard.title.startsWith(DIAGNOSTIC_CARD_TITLE_PREFIX)).toBe(true);
    expect(diagnosticCard.body).toContain('bad');
    expect(diagnosticCard.body).toContain('mystery');
  });

  it('returns null when zero nodes are salvageable', () => {
    const truncated =
      '{"schemaVersion":"1.0.0","canvasId":"c-none","title":"Nothing","nodes":[{"type":"mystery"},';

    expect(parsePartialCanvasDocument(truncated)).toBeNull();
  });

  it('salvages container children recursively and replaces an invalid container shell', () => {
    const truncated =
      '{"schemaVersion":"1.0.0","canvasId":"c-nest","title":"Nested","nodes":' +
      '[{"id":"wrap","type":"container","layout":"grid","children":[{"id":"inner","type":"card","title":"I","body":"K"}]},' +
      '{"id":"broken","type":"container","layout":"diagonal","children":[{"id":"lost","type":"card","title":"L","body":"M"}]},';

    const document = parsePartialCanvasDocument(truncated);

    expect(document).not.toBeNull();
    expect(document?.nodes).toHaveLength(2);
    const container = document?.nodes[0];
    expect(container?.type).toBe('container');
    if (container?.type === 'container') {
      expect(container.children.map((child) => child.id)).toEqual(['inner']);
    }
    // G4 shell-first salvage: the invalid layout fails the container base
    // shell, so the whole node (with its 1 child) becomes a diagnostic card.
    const diagnostic = document?.nodes[1];
    expect(diagnostic?.type).toBe('card');
    const diagnosticCard = expectCard(diagnostic);
    expect(diagnosticCard.title.startsWith(DIAGNOSTIC_CARD_TITLE_PREFIX)).toBe(true);
    expect(diagnosticCard.body).toContain('broken');
    expect(diagnosticCard.body).toContain('invalid container structure');
  });
});

describe('CanvasProgressiveDocumentAssembler', () => {
  it('accumulates chunks progressively and returns the best document so far', () => {
    const assembler = new CanvasProgressiveDocumentAssembler();

    // Nothing salvageable before the first structural token.
    expect(assembler.push('```json\n')).toBeNull();
    expect(assembler.rawLength).toBe(8);

    // Push the rest in small chunks; every push is a total function.
    const body = FULL_DOC_JSON;
    const chunkSize = 7;
    let seenNodes = 0;
    let consumed = 8;
    for (let i = 0; i < body.length; i += chunkSize) {
      const document = assembler.push(body.slice(i, i + chunkSize));
      consumed += Math.min(chunkSize, body.length - i);
      expect(assembler.rawLength).toBe(consumed);
      if (document !== null) {
        expect(document.nodes.length).toBeGreaterThanOrEqual(seenNodes);
        seenNodes = document.nodes.length;
      }
    }

    // Once node-1 and node-2 are complete, the best document so far holds them.
    const afterNode2 = assembler.push('');
    expect(afterNode2).not.toBeNull();

    const final = assembler.finish();
    expect(final).toEqual(FULL_DOC);
    expect(assembler.rawLength).toBe(8 + body.length);
  });

  it('finish returns null for unparseable accumulations', () => {
    const assembler = new CanvasProgressiveDocumentAssembler();
    assembler.push('totally ');
    assembler.push('not json');
    expect(assembler.rawLength).toBe('totally not json'.length);
    expect(assembler.finish()).toBeNull();
  });

  it('exposes a live document as soon as the first complete node exists', () => {
    const assembler = new CanvasProgressiveDocumentAssembler();
    const prefix =
      '{"schemaVersion":"1.0.0","canvasId":"c-live","title":"Live","nodes":' +
      '[{"id":"first","type":"card","title":"One","body":"Uno"}],';
    assembler.push(prefix);

    const document = assembler.finish();

    expect(document).not.toBeNull();
    expect(document?.canvasId).toBe('c-live');
    expect(document?.nodes.map((node) => node.id)).toEqual(['first']);
  });
});
