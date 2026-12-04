/**
 * DesktopPrismParityAndExport.test.ts
 *
 * Verifies parity and security hardening of PrismUI and Living Surfaces:
 * 1. Protocol channels and 512KB payload bounds
 * 2. Export engine (JSON state snapshot, standalone self-contained HTML bundle, filename sanitization)
 * 3. Bidirectional bridge message contracts and type guards
 * 4. Offline standalone runtime completeness
 * 5. Native Prism block-tree compilation for streaming, canvas, media, choice and custom surfaces
 */

import {
  PRISM_CHANNELS,
  MAX_WIDGET_PAYLOAD_BYTES,
  isPrismBridgeMessage,
  type DesktopWidgetSpec,
} from '../../../apps/zavorth-desktop/src/core/prism/contracts.js';

import {
  sanitizeFileName,
  escapeHtml,
  generateStandaloneWidgetBundle,
} from '../../../apps/zavorth-desktop/src/core/prism/export.js';

import {
  evaluatePrismFormula,
  parsePrismBlockTree,
} from '../../../apps/zavorth-desktop/src/core/prism/prismBlockSchema.js';

import { isNativePrismTemplate } from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/prism/NativePrismWidget.js';
import { PrismWidgetSurface } from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/prism/PrismWidgetSurface.js';

describe('Desktop PrismUI - Protocol Channels & Security Hardening', () => {
  it('enforces 512 KB maximum safe payload boundary', () => {
    expect(MAX_WIDGET_PAYLOAD_BYTES).toBe(512 * 1024);
  });

  it('declares all canonical bridge channels including snapshots and tool calls', () => {
    expect(PRISM_CHANNELS.STATE_SYNC).toBe('zavorth:prism:state-sync');
    expect(PRISM_CHANNELS.STATE_UPDATE).toBe('zavorth:prism:state-update');
    expect(PRISM_CHANNELS.INTENT).toBe('zavorth:prism:intent');
    expect(PRISM_CHANNELS.EVENT).toBe('zavorth:prism:event');
    expect(PRISM_CHANNELS.RESIZE).toBe('zavorth:prism:resize');
    expect(PRISM_CHANNELS.THEME).toBe('zavorth:prism:theme');
    expect(PRISM_CHANNELS.SNAPSHOT_REQUEST).toBe('zavorth:prism:snapshot-request');
    expect(PRISM_CHANNELS.SNAPSHOT_REPLY).toBe('zavorth:prism:snapshot-reply');
    expect(PRISM_CHANNELS.CALL_TOOL).toBe('zavorth:prism:call-tool');
    expect(PRISM_CHANNELS.ERROR).toBe('zavorth:prism:error');
  });

  it('validates bridge message format via type guard', () => {
    expect(isPrismBridgeMessage(null)).toBe(false);
    expect(isPrismBridgeMessage('invalid string')).toBe(false);
    expect(isPrismBridgeMessage({})).toBe(false);
    expect(isPrismBridgeMessage({ type: 'other:event', token: 'tok_1' })).toBe(false);

    expect(
      isPrismBridgeMessage({
        type: PRISM_CHANNELS.STATE_SYNC,
        token: 'mount_token_test',
        patch: { count: 42 },
      })
    ).toBe(true);

    expect(
      isPrismBridgeMessage({
        type: PRISM_CHANNELS.SNAPSHOT_REPLY,
        token: 'mount_token_test',
        id: 'snap_123',
        dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      })
    ).toBe(true);
  });
});

describe('Desktop PrismUI - Filename Sanitization & String Escaping', () => {
  it('sanitizes titles with special characters, accents, and excessive dashes', () => {
    expect(sanitizeFileName('Living Surface 2026!')).toBe('living-surface-2026');
    expect(sanitizeFileName('  ---Swarm Mesh @ Real-time---  ')).toBe('swarm-mesh-real-time');
    expect(sanitizeFileName('Relatório de Auditoria #12')).toBe('relat-rio-de-auditoria-12');
    expect(sanitizeFileName('')).toBe('widget');
    expect(sanitizeFileName('   ')).toBe('widget');
    expect(sanitizeFileName('---')).toBe('widget');
  });

  it('escapes dangerous HTML characters to prevent XSS in standalone bundles', () => {
    expect(escapeHtml('<script>alert("xss")</script>')).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'
    );
    expect(escapeHtml("Test 'single quotes' & ampersands")).toBe(
      'Test &#39;single quotes&#39; &amp; ampersands'
    );
  });
});

describe('Desktop PrismUI - Standalone Self-Contained Bundle Engine', () => {
  const sampleSpec: DesktopWidgetSpec = {
    id: 'widget_telemetry_board',
    title: 'Cluster Health Monitor',
    template: 'streaming-chart',
    state: { activeNodes: 12, memoryUsageMb: 512 },
    report: { region: 'us-east-1', status: 'operational' },
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  const sampleInnerHtml = `
    <div id="telemetry-chart">
      <h2>Live Cluster Data</h2>
      <canvas id="chart-canvas" width="400" height="200"></canvas>
    </div>
  `;

  it('generates a valid, self-contained HTML5 offline bundle without external network scripts', () => {
    const bundle = generateStandaloneWidgetBundle(sampleSpec, sampleInnerHtml, true, 'en');

    expect(bundle).toContain('<!DOCTYPE html>');
    expect(bundle).toContain('<html lang="en" data-theme="dark">');
    expect(bundle).toContain('<title>Cluster Health Monitor</title>');
    expect(bundle).toContain('<main id="prism-root">');

    // Embedded CSS Variables
    expect(bundle).toContain('--zv-canvas: #090a0f;');
    expect(bundle).toContain('--zv-accent: #10b981;');
    expect(bundle).toContain('--text-heading: #f4f4f5;');

    // Embedded In-Memory PrismState runtime (Zero host dependency)
    expect(bundle).toContain('window.PrismState = {');
    expect(bundle).toContain('"activeNodes":12');
    expect(bundle).toContain('"memoryUsageMb":512');
    expect(bundle).toContain('window.zavorth = {');

    // Injected widget DOM content
    expect(bundle).toContain('telemetry-chart');
    expect(bundle).toContain('Live Cluster Data');
    expect(bundle).toContain('chart-canvas');

    // No external network dependencies: the bundle is offline-complete.
    expect(bundle).not.toMatch(/<script[^>]+\bsrc=/iu);
    expect(bundle).not.toMatch(/<link[^>]+\bhref=/iu);
  });

  it('supports light theme standalone export', () => {
    const lightBundle = generateStandaloneWidgetBundle(sampleSpec, sampleInnerHtml, false, 'en');
    expect(lightBundle).toContain('<html lang="en" data-theme="light">');
    expect(lightBundle).toContain('--zv-canvas: #f8fafc;');
    expect(lightBundle).toContain('--text-heading: #09090b;');
  });
});

describe('Desktop PrismUI - Native Block Tree Parity', () => {
  it('parses a streaming chart spec with a bound metric formula and slider state', () => {
    const doc = parsePrismBlockTree({
      blocks: [
        { type: 'heading', text: 'Active Throughput Stream', subtitle: 'Real-Time Rolling Telemetry' },
        { type: 'metric', label: 'Requests per minute', formula: 'ratePerSecond * 60', decimals: 0 },
        { type: 'slider', stateKey: 'ratePerSecond', label: 'Ingest rate', min: 0, max: 100, defaultValue: 12 },
      ],
    });

    expect(doc.blocks.map((block) => block.type)).toEqual(['heading', 'metric', 'slider']);
    expect(doc.blocks[0]).toMatchObject({
      type: 'heading',
      text: 'Active Throughput Stream',
      subtitle: 'Real-Time Rolling Telemetry',
    });
    expect(doc.initialState).toEqual({ ratePerSecond: 12 });
    expect(evaluatePrismFormula('ratePerSecond * 60', doc.initialState)).toBe(720);
    // Division by zero and unknown identifiers fail closed instead of producing Infinity/NaN.
    expect(evaluatePrismFormula('ratePerSecond / 0', doc.initialState)).toBeNull();
    expect(evaluatePrismFormula('unknownKey + 1', doc.initialState)).toBeNull();
  });

  it('composes a canvas topology grid with bound nodes and file items', () => {
    const doc = parsePrismBlockTree({
      blocks: [
        {
          type: 'grid',
          columns: 3,
          children: [
            { type: 'heading', text: 'Swarm Orchestration Map' },
            { type: 'badge', text: 'Gateway Node', tone: 'success' },
            { type: 'file-item', title: 'Vault Guard', filePath: 'src/security/VaultGuard.ts', badge: 'active' },
            {
              type: 'stack',
              direction: 'vertical',
              children: [
                { type: 'text', content: 'Vector Store', tone: 'muted' },
                { type: 'badge', text: 'Vector Store', tone: 'accent' },
              ],
            },
          ],
        },
      ],
    });

    const grid = doc.blocks[0];
    expect(grid).toMatchObject({ type: 'grid', columns: 3 });
    if (!grid || grid.type !== 'grid') throw new Error('Expected a grid block');
    expect(grid.children).toHaveLength(4);
    expect(grid.children[1]).toMatchObject({ type: 'badge', text: 'Gateway Node', tone: 'success' });
    expect(grid.children[2]).toMatchObject({
      type: 'file-item',
      title: 'Vault Guard',
      fileName: 'VaultGuard.ts',
      badge: 'active',
    });
    expect(grid.children[3]).toMatchObject({ type: 'stack', direction: 'vertical' });
  });

  it('keeps media embeds on http(s) sources and drops unsafe links', () => {
    const doc = parsePrismBlockTree({
      blocks: [
        {
          type: 'media-gallery',
          items: [
            {
              src: 'https://cdn.example.com/walkthrough.png',
              title: 'Execution Video Walkthrough',
              sourceUrl: 'https://example.com/videos/1',
            },
            {
              src: 'https://cdn.example.com/thumb.png',
              title: 'Thumbnail',
              sourceUrl: 'javascript:alert(1)',
            },
          ],
        },
        { type: 'link', label: 'Unsafe link', url: 'javascript:alert(1)' },
      ],
    });

    const gallery = doc.blocks[0];
    expect(gallery).toMatchObject({ type: 'media-gallery' });
    if (!gallery || gallery.type !== 'media-gallery') throw new Error('Expected a media gallery');
    expect(gallery.items).toHaveLength(2);
    expect(gallery.items[0]).toMatchObject({
      title: 'Execution Video Walkthrough',
      sourceUrl: 'https://example.com/videos/1',
    });
    expect(gallery.items[1]?.sourceUrl).toBeUndefined();
    // A link with a non-http(s) protocol never reaches the tree.
    expect(doc.blocks).toHaveLength(1);
  });

  it('compiles interactive choice into a radio group with intent buttons', () => {
    const doc = parsePrismBlockTree({
      blocks: [
        { type: 'heading', text: 'Confirm Deployment Strategy' },
        {
          type: 'radio-group',
          stateKey: 'strategy',
          label: 'Deployment strategy',
          layout: 'stack',
          options: [
            { id: 'blue', label: 'Blue-Green Deployment' },
            { id: 'canary', title: 'Canary Release' },
          ],
        },
        { type: 'button', label: 'Apply strategy', intentPrompt: 'Apply the selected deployment strategy' },
      ],
    });

    expect(doc.blocks.map((block) => block.type)).toEqual(['heading', 'radio-group', 'button']);
    const radio = doc.blocks[1];
    if (!radio || radio.type !== 'radio-group') throw new Error('Expected a radio group');
    expect(radio.options).toEqual([
      { id: 'blue', label: 'Blue-Green Deployment' },
      { id: 'canary', label: 'Canary Release' },
    ]);
    expect(radio.layout).toBe('stack');
    expect(doc.blocks[2]).toMatchObject({
      type: 'button',
      variant: 'primary',
      intentPrompt: 'Apply the selected deployment strategy',
    });
    expect(isNativePrismTemplate('interactive-choice')).toBe(true);
  });

  it('routes custom widget code to the sandbox host and unknown templates to an explicit unsupported state', () => {
    const custom: DesktopWidgetSpec = {
      id: 'custom_1',
      title: 'Custom User Living Surface',
      template: 'custom',
      widgetCode: '<div id="my-custom-matrix">Custom Sovereign Surface</div>',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const customSurface = PrismWidgetSurface({ widget: custom }) as unknown as {
      props: { spec: DesktopWidgetSpec };
      type: { render?: unknown };
    };
    expect(customSurface.props.spec).toBe(custom);
    expect(typeof customSurface.type.render).toBe('function');

    const metricWidget: DesktopWidgetSpec = {
      id: 'metric_1',
      title: 'Cluster Health',
      template: 'metric-card',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const nativeSurface = PrismWidgetSurface({ widget: metricWidget }) as unknown as {
      type: { name?: string };
    };
    expect(nativeSurface.type.name).toBe('NativePrismWidget');
    expect(isNativePrismTemplate('metric-card')).toBe(true);

    const unsupportedSurface = PrismWidgetSurface({
      widget: {
        id: 'legacy_1',
        title: 'Legacy HTML Surface',
        template: 'threejs',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
    }) as unknown as { type: { name?: string } };
    expect(isNativePrismTemplate('threejs')).toBe(false);
    expect(unsupportedSurface.type.name).toBe('UnsupportedWidgetState');
  });
});

describe('Desktop PrismUI - Native Template Routing', () => {
  // Templates outside the native set require model-authored widgetCode and are
  // rendered by the sandboxed iframe host instead of a compiled template.
  const routingCases: Array<[string, boolean]> = [
    ['streaming-chart', true],
    ['interactive-choice', true],
    ['3d-model', false],
    ['canvas-studio', false],
    ['media-embed', false],
    ['custom', false],
  ];
  it.each(routingCases)('routes %s to a native renderer: %s', (template, expected) => {
    expect(isNativePrismTemplate(template)).toBe(expected);
  });
});
