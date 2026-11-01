import {
  PrismWidgetRuntimeService,
  getGlobalPrismWidgetRuntimeService,
  type PrismWidgetSpec,
} from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/services/PrismWidgetRuntimeService.js';

describe('PrismWidgetRuntimeService - Unrestricted Macro-Widgets, 3D & Canvas Studio', () => {
  let runtime: PrismWidgetRuntimeService;

  beforeEach(() => {
    runtime = new PrismWidgetRuntimeService();
  });

  it('generates sandbox HTML for 3D model viewport without template amarras', () => {
    const spec: PrismWidgetSpec = {
      id: 'widget_3d_engine',
      title: 'Neural Swarm Architecture 3D',
      template: '3d-model',
      scene3D: {
        geometry: 'torus',
        wireframe: true,
        color: '#10b981',
        cameraFov: 75,
        autoRotate: true,
        rotationSpeed: 0.02,
      },
    };

    const html = runtime.generateSandboxHtml(spec, 'mount_token_3d_test');

    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('Content-Security-Policy');
    expect(html).toContain('three-canvas');
    expect(html).toContain('Neural Swarm Architecture 3D');
    expect(html).toContain('PrismState');
    expect(html).toContain('window.zavorth');
    expect(html).toContain('#10b981');
  });

  it('generates interactive Canvas Studio board HTML with active topology nodes', () => {
    const spec: PrismWidgetSpec = {
      id: 'widget_canvas_studio',
      title: 'Zavorth Swarm Control Mesh',
      template: 'canvas-studio',
      canvasStudio: {
        nodes: [
          { id: 'node_gw', label: 'Gateway Node', x: 50, y: 80, type: 'gateway', status: 'healthy' },
          { id: 'node_sec', label: 'Vault Guard', x: 220, y: 80, type: 'database', status: 'healthy' },
        ],
        edges: [{ id: 'edge_1', from: 'node_gw', to: 'node_sec', label: 'Encrypted IPC' }],
        zoom: 1.2,
      },
    };

    const html = runtime.generateSandboxHtml(spec, 'mount_token_canvas_test');

    expect(html).toContain('Canvas Studio Board');
    expect(html).toContain('canvas-board');
    expect(html).toContain('Gateway Node');
    expect(html).toContain('Vault Guard');
    expect(html).toContain('mount_token_canvas_test');
  });

  it('manages real-time continuous streaming metrics and dynamic calculation', () => {
    const widgetId = 'widget_stream_telemetry';
    const receivedPoints: number[] = [];

    const unsubscribe = runtime.subscribeToStream(widgetId, (point) => {
      receivedPoints.push(point.value);
    });

    runtime.pushStreamDataPoint(widgetId, { timestamp: 1000, value: 25.5 });
    runtime.pushStreamDataPoint(widgetId, { timestamp: 2000, value: 42.0 });
    runtime.pushStreamDataPoint(widgetId, { timestamp: 3000, value: 12.5 });
    runtime.pushStreamDataPoint(widgetId, { timestamp: 4000, value: 80.0 });

    expect(receivedPoints).toEqual([25.5, 42.0, 12.5, 80.0]);

    const stats = runtime.getStreamStats(widgetId);
    expect(stats).not.toBeNull();
    expect(stats?.count).toBe(4);
    expect(stats?.min).toBe(12.5);
    expect(stats?.max).toBe(80.0);
    expect(stats?.current).toBe(80.0);
    expect(stats?.average).toBeCloseTo((25.5 + 42.0 + 12.5 + 80.0) / 4, 2);

    unsubscribe();
    runtime.pushStreamDataPoint(widgetId, { timestamp: 5000, value: 99.0 });
    expect(receivedPoints).toHaveLength(4); // listener unsubscribed
  });

  it('supports unconstrained raw custom widget code with sandbox bindings', () => {
    const spec: PrismWidgetSpec = {
      id: 'widget_custom_code',
      title: 'Custom Sovereign Matrix',
      template: 'custom',
      widgetCode: `
        <div id="custom-root">
          <h1>Sovereign Dynamic Widget</h1>
          <button onclick="window.PrismState.set({ active: true })">Activate</button>
        </div>
      `,
    };

    const html = runtime.generateSandboxHtml(spec, 'mount_custom_99');

    expect(html).toContain('Sovereign Dynamic Widget');
    expect(html).toContain('window.PrismState.set({ active: true })');
    expect(html).toContain('zavorth:prism:state-sync');
  });
});
