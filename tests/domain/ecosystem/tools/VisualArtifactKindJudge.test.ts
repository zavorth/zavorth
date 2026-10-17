/**
 * VisualArtifactKindJudge tests — deterministic, language-neutral
 * classification for the `emit_visual_artifact` kind. Every case is a fixed
 * input->verdict pair driven by structural evidence only; the neutrality
 * cases prove that content in any language routes identically.
 */

import { describe, expect, it } from '@jest/globals';
import { classifyVisualArtifactKind } from '../../../../src/domain/ecosystem/tools/VisualArtifactKindJudge.js';
import type { CanvasNode } from '../../../../src/domain/surface/canvas/domain/CanvasNodeSchemas.js';

const card = (title: string, body: string): CanvasNode => ({
  id: `card-${Math.abs(title.length)}-${body.length}`,
  type: 'card',
  title,
  body,
});

const PIPE_TABLE_BODY = ['| Port | State |', '|------|-------|', '| 22   | open  |', '| 443  | open  |'].join('\n');

const NUMERIC_SERIES_BODY = ['Mon: 42', 'Tue: 38', 'Wed: 51'].join('\n');

const CHECKLIST_BODY = ['- [ ] Build the bundle', '- [x] Review the diff', '- [ ] Sign off the release'].join('\n');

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

  it('classifies a numeric key/value series body as chart (neutral series syntax)', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Overview',
      nodes: [card('Readings', NUMERIC_SERIES_BODY)],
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

describe('VisualArtifactKindJudge — approval workflow syntax', () => {
  it('classifies task-list checkbox items as form_approval', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Release readiness',
      nodes: [card('Checklist', CHECKLIST_BODY)],
    });
    expect(verdict).toBe('form_approval');
  });

  it('classifies a checkbox inside a flow step label as form_approval', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Deploy pipeline',
      nodes: [
        {
          id: 'f1',
          type: 'flow',
          title: 'Steps',
          steps: [{ label: 'Build' }, { label: '[ ] Approve deployment' }, { label: 'Ship' }],
        },
      ],
    });
    expect(verdict).toBe('form_approval');
  });

  it('prefers approval syntax over structural tabular evidence', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Audit sign-off',
      nodes: [card('Matrix', `- [ ] Confirm each row\n${PIPE_TABLE_BODY}`)],
    });
    expect(verdict).toBe('form_approval');
  });
});

describe('VisualArtifactKindJudge — code block marking', () => {
  it('classifies a fenced body as code_preview', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Fix suggestion',
      nodes: [card('Patch', '```\nconst port = 443;\n```')],
    });
    expect(verdict).toBe('code_preview');
  });

  it('does not infer code_preview from bare code tokens without block marking', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Snippet',
      nodes: [card('Implementation', 'def open_socket(host): ...')],
    });
    expect(verdict).toBe('document');
  });
});

describe('VisualArtifactKindJudge — language neutrality', () => {
  it('routes a Spanish-titled numeric series to chart', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Serie temporal de latencia',
      nodes: [card('Lecturas', NUMERIC_SERIES_BODY)],
    });
    expect(verdict).toBe('chart');
  });

  it('routes a French-titled pipe table to table', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Audit des ports',
      nodes: [card('Écouteurs', PIPE_TABLE_BODY)],
    });
    expect(verdict).toBe('table');
  });

  it('routes a German-titled fenced block to code_preview', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Korrekturvorschlag',
      nodes: [card('Patch', '```ts\nconst port = 443;\n```')],
    });
    expect(verdict).toBe('code_preview');
  });

  it('routes a Turkish-titled checklist to form_approval', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Yayın hazır kontrolü',
      nodes: [card('Kontrol listesi', CHECKLIST_BODY)],
    });
    expect(verdict).toBe('form_approval');
  });

  it('degrades any language without structural evidence to document', () => {
    const verdict = classifyVisualArtifactKind({
      title: 'Eventuelle Vorfälle',
      nodes: [card('Zusammenfassung', 'Das Gateway wurde während des Einsatzes neu gestartet.')],
    });
    expect(verdict).toBe('document');
  });
});

describe('VisualArtifactKindJudge — fallback and determinism', () => {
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
