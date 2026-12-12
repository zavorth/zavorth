import { describe, expect, it } from 'vitest';
import {
  extractCompleteOpenUiDslLines,
  translateOpenUiToPrismTree,
} from '../src/core/prism/openuiAdapter';
import {
  translateAgUiEventToPrismTree,
  translateAgUiStreamToPrismTree,
} from '../src/core/prism/aguiAdapter';
import { translateA2uiToPrismTree } from '../src/core/prism/a2uiAdapter';
import { translateAnyGenerativeUiToPrismTree } from '../src/core/prism/prismAdapterRegistry';
import {
  applyRemoteWidgetStateDelta,
  getDesktopWidget,
  registerWidgetStateSyncDispatcher,
  resetDesktopWidgetState,
  setDesktopWidgetState,
  upsertDesktopWidget,
  type WidgetStateSyncEvent,
} from '../src/core/prism/widgetsStore';

describe('PrismUI Universal Adapters (OpenUI + AG-UI + A2UI -> PrismBlockNode)', () => {
  it('translates OpenUI streaming DSL lines (including commas inside quotes) into native PrismBlockTreeDocument', () => {
    const dsl = [
      'Card("Pipeline Health", "Live Telemetry")',
      'Metric("Revenue", "$1,250,000", "USD")',
      'Badge("Online")',
      'Button("Run Diagnostics", "run diagnostics")',
    ].join('\n');

    const doc = translateOpenUiToPrismTree(dsl);
    expect(doc).not.toBeNull();
    const root = doc?.blocks[0];
    expect(root?.type).toBe('stack');
    if (root?.type === 'stack') {
      expect(root.children.length).toBe(4);
      expect(root.children[0]).toMatchObject({ type: 'heading', text: 'Pipeline Health' });
      expect(root.children[1]).toMatchObject({
        type: 'metric',
        label: 'Revenue',
        value: '$1,250,000',
        suffix: 'USD',
      });
      expect(root.children[3]).toMatchObject({ type: 'button', label: 'Run Diagnostics' });
    }
  });

  it('buffers incremental OpenUI DSL lines during streaming without leaking incomplete trailing tokens', () => {
    const partial = [
      'Heading("Live Stream")',
      'Metric("Latency", "38", "ms")',
      'Metric("Active", "4',
    ].join('\n');

    const complete = extractCompleteOpenUiDslLines(partial);
    expect(complete).toBe('Heading("Live Stream")\nMetric("Latency", "38", "ms")');
  });

  it('translates AG-UI protocol events, RFC 6902 STATE_DELTA patches, and streams into native PrismBlockTreeDocument', () => {
    const single = translateAgUiEventToPrismTree({
      type: 'STATE_DELTA',
      delta: [
        { op: 'replace', path: '/activeAgents', value: 4 },
        { op: 'add', path: '/status', value: 'healthy' },
      ],
    });
    expect(single).not.toBeNull();
    expect(single?.blocks[0]?.type).toBe('grid');

    const stream = translateAgUiStreamToPrismTree([
      { type: 'STATE_SNAPSHOT', snapshot: { activeAgents: 2, queueDepth: 5 } },
      { type: 'STATE_DELTA', delta: [{ op: 'replace', path: '/activeAgents', value: 4 }] },
      { type: 'TOOL_CALL_START', toolCallName: 'fetch_metrics' },
      { type: 'TEXT_MESSAGE_CONTENT', delta: 'Cluster ' },
      { type: 'TEXT_MESSAGE_CONTENT', delta: 'healthy.' },
    ]);
    expect(stream).not.toBeNull();
    expect(stream?.initialState).toMatchObject({ activeAgents: 4, queueDepth: 5 });
    const streamRoot = stream?.blocks[0];
    if (streamRoot?.type === 'stack') {
      expect(streamRoot.children).toHaveLength(3);
      expect(streamRoot.children[2]).toMatchObject({ type: 'text', content: 'Cluster healthy.' });
    }
  });

  it('preserves A2UI dataModel inside PrismBlockTreeDocument initialState', () => {
    const doc = translateA2uiToPrismTree({
      dataModel: { budget: 1500, plan: 'Pro' },
      components: [
        { component: 'Heading', props: { text: 'Budget Planner' } },
      ],
    });
    expect(doc).not.toBeNull();
    expect(doc?.initialState).toMatchObject({ budget: 1500, plan: 'Pro' });
  });

  it('supports bidirectional AG-UI RFC 6902 widget state sync without echo loops and real reset', () => {
    const emitted: WidgetStateSyncEvent[] = [];
    const unsub = registerWidgetStateSyncDispatcher((evt) => emitted.push(evt));

    try {
      const widget = upsertDesktopWidget({
        id: 'test-bidir-widget',
        title: 'Bidir Test',
        template: 'ui-tree',
        state: { threshold: 10 },
      });

      setDesktopWidgetState(widget.id, { threshold: 25 });
      expect(emitted).toHaveLength(1);
      expect(emitted[0]?.delta).toEqual([{ op: 'replace', path: '/threshold', value: 25 }]);

      // Inbound remote STATE_DELTA must update local store WITHOUT re-emitting
      const applied = applyRemoteWidgetStateDelta(widget.id, [
        { op: 'replace', path: '/threshold', value: 42 },
        { op: 'add', path: '/mode', value: 'turbo' },
      ]);
      expect(applied).toBe(true);
      expect(emitted).toHaveLength(1);
      expect(getDesktopWidget(widget.id)?.state).toMatchObject({ threshold: 42, mode: 'turbo' });

      // Reset must clear state keys and emit remove ops
      resetDesktopWidgetState(widget.id);
      expect(getDesktopWidget(widget.id)?.state).toEqual({});
      expect(emitted).toHaveLength(2);
      expect(emitted[1]?.delta.every((op) => op.op === 'remove')).toBe(true);
    } finally {
      unsub();
    }
  });

  it('routes Prism, A2UI, OpenUI, and AG-UI uniformly via prismAdapterRegistry', () => {
    const prismRes = translateAnyGenerativeUiToPrismTree({
      blocks: [{ type: 'heading', text: 'Native Prism' }],
    });
    expect(prismRes?.format).toBe('prism');

    const a2uiRes = translateAnyGenerativeUiToPrismTree({
      root: {
        component: 'Heading',
        props: { text: 'From A2UI' },
      },
    });
    expect(a2uiRes?.format).toBe('a2ui');

    const openUiRes = translateAnyGenerativeUiToPrismTree('Metric("CPU", "18%")');
    expect(openUiRes?.format).toBe('openui');

    const agUiRes = translateAnyGenerativeUiToPrismTree({
      type: 'TEXT_MESSAGE_CONTENT',
      delta: 'Streamed via AG-UI',
    });
    expect(agUiRes?.format).toBe('agui');
  });

  it('auto-groups consecutive metrics into horizontal grids and parses math, sources, audio, and video blocks', () => {
    const rich = translateAnyGenerativeUiToPrismTree({
      blocks: [
        { type: 'heading', text: 'Relativity & Energy' },
        { type: 'math', expression: 'E = \\frac{1}{2} m v^2', caption: 'Kinetic energy' },
        { type: 'metric', label: 'Mass', value: 10, suffix: 'kg' },
        { type: 'metric', label: 'Velocity', value: 4, suffix: 'm/s' },
        {
          type: 'sources',
          label: 'Sources',
          items: [{ title: 'GrapheneOS Docs', url: 'https://grapheneos.org/features' }],
        },
        { type: 'audio', src: 'https://example.com/clip.mp3', title: 'Summary Audio' },
        { type: 'video', src: 'https://example.com/demo.mp4', title: 'Cell Mitosis' },
      ],
    });
    expect(rich).not.toBeNull();
    const blocks = rich?.document.blocks ?? [];
    expect(blocks.some((b) => b.type === 'math')).toBe(true);
    expect(blocks.some((b) => b.type === 'grid')).toBe(true);
    expect(blocks.some((b) => b.type === 'sources')).toBe(true);
    expect(blocks.some((b) => b.type === 'audio')).toBe(true);
    expect(blocks.some((b) => b.type === 'video')).toBe(true);
  });
});
