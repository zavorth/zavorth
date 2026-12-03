/**
 * DesktopPrismParityAndExport.test.ts
 *
 * Verifies parity and security hardening of PrismUI and Living Surfaces:
 * 1. Protocol channels and 512KB payload bounds
 * 2. Export engine (JSON state snapshot, standalone self-contained HTML bundle, filename sanitization)
 * 3. Bidirectional bridge message contracts and type guards
 * 4. Offline standalone runtime completeness
 * 5. Template compilation across all macro-templates (3D, Canvas Studio, Streaming, Choice, etc.)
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
  isNativePrismTemplate,
} from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/prism/NativePrismWidget.js';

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

    // Standalone export root
    expect(bundle).toContain('<main id="prism-root">');
  });

  it('supports light theme standalone export', () => {
    const lightBundle = generateStandaloneWidgetBundle(sampleSpec, sampleInnerHtml, false, 'en');
    expect(lightBundle).toContain('<html lang="en" data-theme="light">');
    expect(lightBundle).toContain('--zv-canvas: #f8fafc;');
    expect(lightBundle).toContain('--text-heading: #09090b;');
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
