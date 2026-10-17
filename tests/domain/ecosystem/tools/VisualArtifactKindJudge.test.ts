/**
 * VisualArtifactKindJudge tests — deterministic semantic classification for
 * the `emit_visual_artifact` kind (FASE 4). Every case is a fixed
 * input->verdict pair: no randomness, no I/O, no clock dependence.
 */

import { describe, expect, it } from '@jest/globals';
import {
  classifyVisualArtifactKind,
} from '../../../../src/domain/ecosystem/tools/VisualArtifactKindJudge.js';
import type { CanvasNode } from '../../../../src/domain/surface/canvas/domain/CanvasNodeSchemas.js';

const card = (title: string, body: string): CanvasNode => ({
  id: `card-${Math.abs(title.length)}-${body.length}`,
  type: 'card',
  title,
  body,
});

const PIPE_TABLE_BODY = ['| Port | State |', '|------|-------|', '| 22   | open  |', '| 443  | open  |'].join('\n');

describe('VisualArtifactKindJudge — structural series evidence', () => {
  it('classifies a metric node payload as chart', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Weekly performance',
      nodes: [{ id: 'm1', type: 'metric', label: 'Latency', value: 42, unit: 'ms' }],
    });
    expect(verdict).toBe('chart');
  });

  it('classifies a ticker node payload as chart', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Service pulse',
      nodes: [{ id: 't1', type: 'ticker', items: [{ label: 'RPS', value: '1.2k' }] }],
    });
    expect(verdict).toBe('chart');
  });

  it('classifies a metric nested inside a container as chart (recursive walk)', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Overview',
      nodes: [
        {
          id: 'c1',
          type: 'container',
          title: 'Metrics section',
          layout: 'stack',
          children: [{ id: 'm1', type: 'metric', label: 'Error rate', value: '0.1%' }],
        },
      ],
    });
    expect(verdict).toBe('chart');
  });
});

describe('VisualArtifactKindJudge — structural tabular evidence', () => {
  it('classifies a pipe-table body as table', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Port audit',
      nodes: [card('Listeners', PIPE_TABLE_BODY)],
    });
    expect(verdict).toBe('table');
  });

  it('prefers a structural pipe table over metric nodes (tabular beats series)', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Audit summary',
      nodes: [
        card('Rows', PIPE_TABLE_BODY),
        { id: 'm1', type: 'metric', label: 'Open ports', value: 2 },
      ],
    });
    expect(verdict).toBe('table');
  });
});

describe('VisualArtifactKindJudge — approval intent', () => {
  it('classifies an approval title as form_approval', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Q3 budget approval checklist',
      nodes: [card('Budget', 'Total spend request for the quarter.')],
    });
    expect(verdict).toBe('form_approval');
  });

  it('classifies an approval flow step as form_approval', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Release pipeline',
      nodes: [
        {
          id: 'f1',
          type: 'flow',
          title: 'Deploy steps',
          steps: [{ label: 'Build' }, { label: 'Approve deployment' }, { label: 'Ship' }],
        },
      ],
    });
    expect(verdict).toBe('form_approval');
  });

  it('prefers approval intent over structural tabular evidence', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Sign-off required for the audit matrix',
      nodes: [card('Matrix', PIPE_TABLE_BODY)],
    });
    expect(verdict).toBe('form_approval');
  });
});

describe('VisualArtifactKindJudge — code payloads', () => {
  it('classifies a fenced body as code_preview', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Fix suggestion',
      nodes: [card('Patch', '```\nconst port = 443;\n```')],
    });
    expect(verdict).toBe('code_preview');
  });

  it('classifies code tokens in a body as code_preview', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Snippet',
      nodes: [card('Implementation', 'def open_socket(host): ...')],
    });
    expect(verdict).toBe('code_preview');
  });
});

describe('VisualArtifactKindJudge — lexical intents and fallback', () => {
  it('classifies table lexicon in the title as table', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Tabela de portas auditadas',
      nodes: [card('Resumo', 'Três listeners ativos no host.')],
    });
    expect(verdict).toBe('table');
  });

  it('classifies chart lexicon in the title as chart', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Série temporal de latência p95',
      nodes: [card('Leitura', 'O valor subiu em relação à semana passada.')],
    });
    expect(verdict).toBe('chart');
  });

  it('classifies records lexicon in a body as table', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Inventory scan',
      nodes: [card('Findings', '12 records matched the audit rule.')],
    });
    expect(verdict).toBe('table');
  });

  it('falls back to document for plain prose cards', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Incident narrative',
      nodes: [card('What happened', 'The gateway restarted during the deploy window.')],
    });
    expect(verdict).toBe('document');
  });

  it('is deterministic: the same input always yields the same verdict', () => {
    const input = {
      title: 'Port audit',
      nodes: [card('Listeners', PIPE_TABLE_BODY)] as CanvasNode[],
    };
    expect(classifyVisualArtifactKind(input)).toBe(classifyVisualArtifactKind(input));
  });
});
