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
  type DesktopWidgetTemplate,
} from '../../../apps/zavorth-desktop/src/core/prism/contracts.js';

import {
  sanitizeFileName,
  escapeHtml,
  generateStandaloneWidgetBundle,
} from '../../../apps/zavorth-desktop/src/core/prism/export.js';

import {
  compileWidgetContent,
} from '../../../apps/zavorth-desktop/src/presentation/zones/workspace/prism/DesktopPrismWidgetHost.js';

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
    const bundle = generateStandaloneWidgetBundle(sampleSpec, sampleInnerHtml, true);

    expect(bundle).toContain('<!DOCTYPE html>');
    expect(bundle).toContain('<html lang="en" data-theme="dark">');
    expect(bundle).toContain('<title>Cluster Health Monitor - Zavorth Standalone Export</title>');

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

    // Standalone export branding header
    expect(bundle).toContain('Zavorth PrismUI Standalone Export');
  });

  it('supports light theme standalone export', () => {
    const lightBundle = generateStandaloneWidgetBundle(sampleSpec, sampleInnerHtml, false);
    expect(lightBundle).toContain('<html lang="en" data-theme="light">');
    expect(lightBundle).toContain('--zv-canvas: #f8fafc;');
    expect(lightBundle).toContain('--text-heading: #09090b;');
  });
});

describe('Desktop PrismUI - Living Surface Template Compilation Parity', () => {
  it('compiles streaming-chart template with real-time ticker and canvas', () => {
    const spec: DesktopWidgetSpec = {
      id: 'stream_1',
      title: 'Active Throughput Stream',
      template: 'streaming-chart',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const html = compileWidgetContent(spec);
    expect(html).toContain('stream-canvas');
    expect(html).toContain('Active Throughput Stream');
    expect(html).toContain('Real-Time Rolling Telemetry');
    expect(html).toContain('stream-rate');
  });

  it('compiles 3d-model / threejs template with interactive viewport and wireframe math', () => {
    const spec: DesktopWidgetSpec = {
      id: 'model_1',
      title: 'Neural Matrix 3D Mesh',
      template: '3d-model',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const html = compileWidgetContent(spec);
    expect(html).toContain('three-canvas');
    expect(html).toContain('Neural Matrix 3D Mesh');
    expect(html).toContain('Interactive 3D Mesh');
    expect(html).toContain('Torus Wireframe');
  });

  it('compiles canvas-studio template with active topology mesh and node coordinates', () => {
    const spec: DesktopWidgetSpec = {
      id: 'canvas_1',
      title: 'Swarm Orchestration Map',
      template: 'canvas-studio',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const html = compileWidgetContent(spec);
    expect(html).toContain('canvas-board');
    expect(html).toContain('Swarm Orchestration Map');
    expect(html).toContain('Gateway Node');
    expect(html).toContain('Vault Guard');
    expect(html).toContain('Vector Store');
  });

  it('compiles media-embed template with responsive player controls', () => {
    const spec: DesktopWidgetSpec = {
      id: 'media_1',
      title: 'Execution Video Walkthrough',
      template: 'media-embed',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const html = compileWidgetContent(spec);
    expect(html).toContain('Execution Video Walkthrough');
    expect(html).toContain('1080p 60fps');
  });

  it('compiles interactive-choice template with option badges and selection handlers', () => {
    const spec: DesktopWidgetSpec = {
      id: 'choice_1',
      title: 'Approve Migration Path',
      template: 'interactive-choice',
      report: {
        question: 'Confirm Deployment Strategy',
        options: [
          { id: 'blue', title: 'Blue-Green Deployment', sub: 'Zero downtime' },
          { id: 'canary', title: 'Canary Release', sub: '5% initial rollout' },
        ],
      },
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const html = compileWidgetContent(spec);
    expect(html).toContain('Confirm Deployment Strategy');
    expect(html).toContain('Blue-Green Deployment');
    expect(html).toContain('Canary Release');
    expect(html).toContain('btn-done');
  });

  it('compiles custom widget code when provided', () => {
    const spec: DesktopWidgetSpec = {
      id: 'custom_1',
      title: 'Custom User Living Surface',
      template: 'custom',
      widgetCode: '<div id="my-custom-matrix">Custom Sovereign Surface</div>',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const html = compileWidgetContent(spec);
    expect(html).toContain('my-custom-matrix');
    expect(html).toContain('Custom Sovereign Surface');
  });
});
