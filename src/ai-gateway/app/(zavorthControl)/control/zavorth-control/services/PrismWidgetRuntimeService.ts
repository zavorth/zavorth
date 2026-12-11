import { createHash } from 'node:crypto';
import { logger } from '@/shared/utils/logger';

export type PrismWidgetTemplate =
  | 'metric-card'
  | 'chart-view'
  | 'interactive-form'
  | '3d-model'
  | 'canvas-studio'
  | 'streaming-chart'
  | 'custom';

export interface Prism3DSceneSpec {
  readonly geometry: 'cube' | 'sphere' | 'torus' | 'cylinder' | 'wireframe-grid' | 'custom';
  readonly wireframe?: boolean;
  readonly color?: string;
  readonly cameraFov?: number;
  readonly autoRotate?: boolean;
  readonly rotationSpeed?: number;
}

export interface PrismCanvasStudioNode {
  readonly id: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly type?: 'service' | 'agent' | 'database' | 'gateway';
  readonly status?: 'healthy' | 'warning' | 'error';
}

export interface PrismCanvasStudioEdge {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly label?: string;
}

export interface PrismCanvasStudioSpec {
  readonly nodes: readonly PrismCanvasStudioNode[];
  readonly edges: readonly PrismCanvasStudioEdge[];
  readonly zoom?: number;
}

export interface PrismDataPoint {
  readonly timestamp: number;
  readonly value: number;
  readonly label?: string;
}

export interface PrismWidgetSpec {
  readonly id: string;
  readonly title: string;
  readonly template: PrismWidgetTemplate;
  readonly state?: Readonly<Record<string, unknown>>;
  readonly report?: Readonly<Record<string, unknown>>;
  readonly scene3D?: Prism3DSceneSpec;
  readonly canvasStudio?: PrismCanvasStudioSpec;
  readonly widgetCode?: string;
  readonly streamingBufferLimit?: number;
}

export interface PrismStreamStats {
  readonly count: number;
  readonly min: number;
  readonly max: number;
  readonly average: number;
  readonly current: number;
}

export class PrismWidgetRuntimeService {
  private readonly streamBuffers: Map<string, PrismDataPoint[]> = new Map();
  private readonly bufferLimits: Map<string, number> = new Map();
  private readonly listeners: Map<string, Set<(point: PrismDataPoint) => void>> = new Map();

  public pushStreamDataPoint(widgetId: string, point: PrismDataPoint): void {
    const limit = this.bufferLimits.get(widgetId) ?? 100;
    const buffer = this.streamBuffers.get(widgetId) ?? [];
    buffer.push(point);
    if (buffer.length > limit) {
      buffer.splice(0, buffer.length - limit);
    }
    this.streamBuffers.set(widgetId, buffer);

    const subs = this.listeners.get(widgetId);
    if (subs) {
      for (const listener of subs) {
        try {
          listener(point);
        } catch (err) {
          logger.error('Failed to notify stream listener:', err);
        }
      }
    }
  }

  public getStreamBuffer(widgetId: string): readonly PrismDataPoint[] {
    return this.streamBuffers.get(widgetId) ?? [];
  }

  public getStreamStats(widgetId: string): PrismStreamStats | null {
    const buffer = this.streamBuffers.get(widgetId);
    if (!buffer || buffer.length === 0) {
      return null;
    }
    const values = buffer.map((p) => p.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const sum = values.reduce((acc, v) => acc + v, 0);
    const current = values[values.length - 1];

    return {
      count: values.length,
      min,
      max,
      average: sum / values.length,
      current,
    };
  }

  public subscribeToStream(
    widgetId: string,
    listener: (point: PrismDataPoint) => void,
  ): () => void {
    if (!this.listeners.has(widgetId)) {
      this.listeners.set(widgetId, new Set());
    }
    this.listeners.get(widgetId)!.add(listener);
    return () => {
      this.listeners.get(widgetId)?.delete(listener);
    };
  }

  public generateSandboxHtml(spec: PrismWidgetSpec, mountToken: string): string {
    const title = spec.title || 'Prism Dynamic Widget';
    const initialStateJson = JSON.stringify(spec.state ?? {});

    let contentHtml = spec.widgetCode || '';
    if (!contentHtml) {
      switch (spec.template) {
        case '3d-model': {
          const scene = spec.scene3D ?? {
            geometry: 'torus',
            wireframe: true,
            color: '#10b981',
            autoRotate: true,
            rotationSpeed: 0.015,
          };
          contentHtml = `
            <div style="display:flex; flex-direction:column; height:100%; padding:16px;">
              <div style="font-weight:600; color:#e4e4e7; margin-bottom:8px;">${title} (3D Viewport)</div>
              <canvas id="three-canvas" style="flex:1; width:100%; min-height:220px; background:rgba(0,0,0,0.4); border-radius:8px; border:1px solid rgba(255,255,255,0.08);"></canvas>
            </div>
            <script>
              (function() {
                var canvas = document.getElementById('three-canvas');
                var ctx = canvas.getContext('2d');
                var angle = 0;
                var autoRotate = ${scene.autoRotate !== false};
                var speed = ${scene.rotationSpeed ?? 0.02};
                var color = '${scene.color ?? '#10b981'}';

                function resize() {
                  canvas.width = canvas.clientWidth;
                  canvas.height = canvas.clientHeight;
                }
                resize();
                window.addEventListener('resize', resize);

                function render() {
                  ctx.clearRect(0, 0, canvas.width, canvas.height);
                  var cx = canvas.width / 2;
                  var cy = canvas.height / 2;
                  var size = Math.min(cx, cy) * 0.65;

                  ctx.save();
                  ctx.translate(cx, cy);
                  ctx.strokeStyle = color;
                  ctx.lineWidth = 1.5;

                  // Procedural 3D wireframe projection simulation
                  var points = 12;
                  for (var i = 0; i < points; i++) {
                    var theta = (i / points) * Math.PI * 2 + angle;
                    var r = size * (0.8 + 0.2 * Math.sin(theta * 3 + angle));
                    var x = r * Math.cos(theta);
                    var y = (r * 0.5) * Math.sin(theta);
                    if (i === 0) ctx.beginPath();
                    ctx.lineTo(x, y);
                  }
                  ctx.closePath();
                  ctx.stroke();
                  ctx.restore();

                  if (autoRotate) angle += speed;
                  requestAnimationFrame(render);
                }
                render();
              })();
            </script>
          `;
          break;
        }

        case 'canvas-studio': {
          const studio = spec.canvasStudio ?? {
            nodes: [
              { id: 'gw', label: 'API Gateway', x: 40, y: 50, type: 'gateway', status: 'healthy' },
              { id: 'ag', label: 'Agent Swarm', x: 220, y: 50, type: 'agent', status: 'healthy' },
              { id: 'db', label: 'Encrypted Vault', x: 130, y: 150, type: 'database', status: 'healthy' },
            ],
            edges: [
              { id: 'e1', from: 'gw', to: 'ag', label: 'IPC Wire' },
              { id: 'e2', from: 'ag', to: 'db', label: 'Opaque Read' },
            ],
            zoom: 1,
          };

          const nodesJson = JSON.stringify(studio.nodes);
          const edgesJson = JSON.stringify(studio.edges);

          contentHtml = `
            <div style="display:flex; flex-direction:column; height:100%; padding:16px;">
              <div style="font-weight:600; color:#e4e4e7; margin-bottom:8px;">${title} (Canvas Studio Board)</div>
              <div id="canvas-board" style="position:relative; flex:1; min-height:240px; background:radial-gradient(circle, rgba(255,255,255,0.05) 1px, transparent 1px); background-size:16px 16px; border:1px solid rgba(255,255,255,0.08); border-radius:8px; overflow:hidden;"></div>
            </div>
            <script>
              (function() {
                var board = document.getElementById('canvas-board');
                var nodes = ${nodesJson};
                var edges = ${edgesJson};

                nodes.forEach(function(node) {
                  var el = document.createElement('div');
                  el.style.position = 'absolute';
                  el.style.left = node.x + 'px';
                  el.style.top = node.y + 'px';
                  el.style.padding = '8px 12px';
                  el.style.background = 'rgba(24, 24, 27, 0.9)';
                  el.style.border = '1px solid #10b981';
                  el.style.borderRadius = '6px';
                  el.style.fontSize = '12px';
                  el.style.fontWeight = '500';
                  el.style.color = '#fff';
                  el.innerText = node.label + ' [' + (node.status || 'ok') + ']';
                  board.appendChild(el);
                });
              })();
            </script>
          `;
          break;
        }

        case 'streaming-chart': {
          contentHtml = `
            <div style="display:flex; flex-direction:column; height:100%; padding:16px;">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                <div style="font-weight:600; color:#e4e4e7;">${title}</div>
                <div id="live-rate" style="font-size:11px; font-mono:true; color:#10b981;">● STREAMING</div>
              </div>
              <canvas id="stream-canvas" style="flex:1; width:100%; min-height:160px; background:rgba(0,0,0,0.3); border-radius:6px; border:1px solid rgba(255,255,255,0.08);"></canvas>
            </div>
            <script>
              (function() {
                var canvas = document.getElementById('stream-canvas');
                var ctx = canvas.getContext('2d');
                var points = [];

                window.PrismState.subscribe(function(state) {
                  if (state && typeof state.value === 'number') {
                    points.push(state.value);
                    if (points.length > 50) points.shift();
                    renderChart();
                  }
                });

                function renderChart() {
                  ctx.clearRect(0, 0, canvas.width, canvas.height);
                  if (points.length < 2) return;
                  var max = Math.max.apply(null, points.concat([10]));
                  var min = Math.min.apply(null, points.concat([0]));
                  var range = max - min || 1;

                  ctx.beginPath();
                  ctx.strokeStyle = '#10b981';
                  ctx.lineWidth = 2;
                  points.forEach(function(p, i) {
                    var x = (i / (points.length - 1)) * canvas.width;
                    var y = canvas.height - ((p - min) / range) * (canvas.height - 20) - 10;
                    if (i === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                  });
                  ctx.stroke();
                }
              })();
            </script>
          `;
          break;
        }

        default:
          contentHtml = `
            <div style="padding: 16px;">
              <div style="font-weight:600; color:#e4e4e7;">${title}</div>
              <pre style="font-size:11px; color:#a1a1aa; margin-top:8px;">${JSON.stringify(spec.report ?? {}, null, 2)}</pre>
            </div>
          `;
          break;
      }
    }

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; frame-src https: blob: data:; img-src https: data: blob:; connect-src https: wss:; style-src 'self' 'unsafe-inline' https:; font-src 'self' data: https:; script-src 'self' 'unsafe-inline' 'unsafe-eval' https: blob:;" />
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      min-height: 100%;
      background: transparent;
      color: #e4e4e7;
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 13px;
    }
  </style>
  <script>
    (function() {
      var MOUNT_TOKEN = ${JSON.stringify(mountToken)};
      var _state = ${initialStateJson};
      var _listeners = [];

      window.PrismState = {
        get: function(key) {
          if (!key) return Object.assign({}, _state);
          return _state[key];
        },
        set: function(patch) {
          if (patch && typeof patch === 'object') {
            Object.assign(_state, patch);
            _listeners.forEach(function(fn) { try { fn(_state); } catch(e) { window.__zvLastListenerError = String(e); } });
            parent.postMessage({
              type: 'zavorth:prism:state-sync',
              token: MOUNT_TOKEN,
              patch: patch
            }, '*');
          }
        },
        subscribe: function(fn) {
          if (typeof fn === 'function') {
            _listeners.push(fn);
            return function() {
              var idx = _listeners.indexOf(fn);
              if (idx >= 0) _listeners.splice(idx, 1);
            };
          }
          return function(){};
        }
      };

      window.zavorth = {
        send: function(prompt) {
          if (typeof prompt === 'string' && prompt.trim()) {
            parent.postMessage({
              type: 'zavorth:prism:intent',
              token: MOUNT_TOKEN,
              prompt: prompt.trim().slice(0, 500)
            }, '*');
          }
        }
      };
    })();
  </script>
</head>
<body>
  ${contentHtml}
</body>
</html>`;
  }
}

let globalPrismRuntimeInstance: PrismWidgetRuntimeService | null = null;

export function getGlobalPrismWidgetRuntimeService(): PrismWidgetRuntimeService {
  if (!globalPrismRuntimeInstance) {
    globalPrismRuntimeInstance = new PrismWidgetRuntimeService();
  }
  return globalPrismRuntimeInstance;
}
