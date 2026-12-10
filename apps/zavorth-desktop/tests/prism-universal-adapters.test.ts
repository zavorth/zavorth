import { describe, expect, it } from 'vitest';
import { translateOpenUiToPrismTree } from '../src/core/prism/openuiAdapter';
import {
  translateAgUiEventToPrismTree,
  translateAgUiStreamToPrismTree,
} from '../src/core/prism/aguiAdapter';
import { translateAnyGenerativeUiToPrismTree } from '../src/core/prism/prismAdapterRegistry';

describe('PrismUI Universal Adapters (OpenUI + AG-UI + A2UI -> PrismBlockNode)', () => {
  it('translates OpenUI streaming DSL lines into native PrismBlockTreeDocument', () => {
    const dsl = [
      'Heading("Pipeline Health", "Live Telemetry")',
      'Metric("Latency", "42", "ms")',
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
      expect(root.children[1]).toMatchObject({ type: 'metric', label: 'Latency', value: '42', suffix: 'ms' });
      expect(root.children[3]).toMatchObject({ type: 'button', label: 'Run Diagnostics' });
    }
  });

  it('translates AG-UI protocol events and streams into native PrismBlockTreeDocument', () => {
    const single = translateAgUiEventToPrismTree({
      type: 'STATE_SNAPSHOT',
      snapshot: { activeAgents: 3, queueDepth: 0 },
    });
    expect(single).not.toBeNull();
    expect(single?.blocks[0]?.type).toBe('grid');

    const stream = translateAgUiStreamToPrismTree([
      { type: 'TOOL_CALL_START', toolCallName: 'fetch_metrics' },
      { type: 'TEXT_MESSAGE_CONTENT', delta: 'Cluster healthy.' },
    ]);
    expect(stream).not.toBeNull();
    const streamRoot = stream?.blocks[0];
    if (streamRoot?.type === 'stack') {
      expect(streamRoot.children).toHaveLength(2);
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
});
