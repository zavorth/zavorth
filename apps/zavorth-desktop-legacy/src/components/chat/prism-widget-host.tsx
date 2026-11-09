import { useStore } from '@nanostores/react'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'

import { requestComposerSubmit } from '@/app/chat/composer/focus'
import { $desktopWidgets, getDesktopWidget, setDesktopWidgetState, type DesktopWidgetSpec } from '@/store/widgets'

export interface DesktopPrismWidgetHostProps {
  widgetId?: string
  spec?: DesktopWidgetSpec
  fullView?: boolean
  className?: string
}

const PRISM_STATE_MESSAGE = 'zavorth:prism:state-sync'
const PRISM_RESIZE_MESSAGE = 'zavorth:prism:resize'
const PRISM_INTENT_MESSAGE = 'zavorth:prism:intent'

function buildSandboxHtml(spec: DesktopWidgetSpec, mountToken: string, isFullView: boolean): string {
  const initialStateJson = JSON.stringify(spec.state ?? {})
  const title = spec.title || 'Dynamic Widget'

  // Standard macro-template fallback generation for common templates
  let customContent = spec.widgetCode || ''
  if (!customContent && spec.template) {
    if (spec.template === 'metric-card') {
      const metric = spec.report?.value ?? spec.report?.metric ?? '100%'
      const subtitle = spec.report?.label ?? spec.report?.subtitle ?? 'All systems operational'
      customContent = `
        <div style="display:flex; flex-direction:column; justify-content:center; align-items:center; height:100%; text-align:center; padding: 24px;">
          <div style="font-size: 0.75rem; text-transform: uppercase; tracking: 0.05em; color: #a1a1aa; font-weight:600;">${title}</div>
          <div style="font-size: 2.5rem; font-weight: 700; color: #34d399; margin: 8px 0; font-mono;">${metric}</div>
          <div style="font-size: 0.8125rem; color: #71717a;">${subtitle}</div>
        </div>
      `
    } else if (spec.template === 'chart-view') {
      customContent = `
        <div style="padding: 16px; font-family: inherit;">
          <div style="font-size: 0.875rem; font-weight: 600; color: #e4e4e7; margin-bottom: 12px;">${title}</div>
          <div style="display: flex; align-items: flex-end; gap: 8px; height: 140px; padding: 8px; border-bottom: 1px solid rgba(255,255,255,0.1);">
            <div style="flex:1; height: 40%; background: #10b981; border-radius: 4px 4px 0 0;" title="Mon"></div>
            <div style="flex:1; height: 65%; background: #10b981; border-radius: 4px 4px 0 0;" title="Tue"></div>
            <div style="flex:1; height: 85%; background: #10b981; border-radius: 4px 4px 0 0;" title="Wed"></div>
            <div style="flex:1; height: 55%; background: #10b981; border-radius: 4px 4px 0 0;" title="Thu"></div>
            <div style="flex:1; height: 95%; background: #10b981; border-radius: 4px 4px 0 0;" title="Fri"></div>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 0.6875rem; color: #71717a; margin-top: 6px;">
            <span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span>
          </div>
        </div>
      `
    } else if (spec.template === 'interactive-form') {
      customContent = `
        <div style="padding: 16px; font-family: inherit;">
          <div style="font-size: 0.875rem; font-weight: 600; color: #e4e4e7; margin-bottom: 8px;">${title}</div>
          <div style="display: flex; flex-direction: column; gap: 10px;">
            <input id="action-input" type="text" placeholder="Type instructions or data..." style="width:100%; padding: 8px 12px; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12); border-radius: 8px; color: #fff; font-size: 0.8125rem; outline: none;" />
            <button onclick="submitAction()" style="padding: 8px 14px; background: #10b981; border: none; border-radius: 8px; color: #000; font-weight: 600; font-size: 0.8125rem; cursor: pointer;">Execute Action</button>
          </div>
        </div>
        <script>
          function submitAction() {
            var val = document.getElementById('action-input').value;
            if (val) {
              window.zavorth.send(val);
            }
          }
        </script>
      `
    } else if (spec.template === '3d-model' || spec.template === 'threejs') {
      customContent = `
        <div style="display:flex; flex-direction:column; height:100%; padding:16px;">
          <div style="font-size:0.875rem; font-weight:600; color:#e4e4e7; margin-bottom:8px;">${title} (3D Viewport)</div>
          <canvas id="three-canvas" style="flex:1; width:100%; min-height:200px; background:rgba(0,0,0,0.4); border-radius:8px; border:1px solid rgba(255,255,255,0.08);"></canvas>
        </div>
        <script>
          (function() {
            var canvas = document.getElementById('three-canvas');
            var ctx = canvas.getContext('2d');
            var angle = 0;
            function resize() { canvas.width = canvas.clientWidth; canvas.height = canvas.clientHeight; }
            resize();
            window.addEventListener('resize', resize);
            function render() {
              ctx.clearRect(0, 0, canvas.width, canvas.height);
              var cx = canvas.width / 2; var cy = canvas.height / 2;
              var size = Math.min(cx, cy) * 0.65;
              ctx.save(); ctx.translate(cx, cy); ctx.strokeStyle = '#10b981'; ctx.lineWidth = 1.5;
              for (var i = 0; i < 12; i++) {
                var theta = (i / 12) * Math.PI * 2 + angle;
                var r = size * (0.8 + 0.2 * Math.sin(theta * 3 + angle));
                var x = r * Math.cos(theta); var y = (r * 0.5) * Math.sin(theta);
                if (i === 0) ctx.beginPath();
                ctx.lineTo(x, y);
              }
              ctx.closePath(); ctx.stroke(); ctx.restore();
              angle += 0.015; requestAnimationFrame(render);
            }
            render();
          })();
        </script>
      `;
    } else if (spec.template === 'canvas-studio') {
      customContent = `
        <div style="display:flex; flex-direction:column; height:100%; padding:16px;">
          <div style="font-size:0.875rem; font-weight:600; color:#e4e4e7; margin-bottom:8px;">${title} (Canvas Studio)</div>
          <div style="position:relative; flex:1; min-height:220px; background:radial-gradient(circle, rgba(255,255,255,0.06) 1px, transparent 1px); background-size:16px 16px; border:1px solid rgba(255,255,255,0.08); border-radius:8px; padding:16px;">
            <div style="display:flex; gap:12px;">
              <div style="padding:8px 12px; background:rgba(24,24,27,0.9); border:1px solid #10b981; border-radius:6px; color:#fff; font-size:12px;">Node: Gateway</div>
              <div style="padding:8px 12px; background:rgba(24,24,27,0.9); border:1px solid #10b981; border-radius:6px; color:#fff; font-size:12px;">Node: Agent Fabric</div>
            </div>
          </div>
        </div>
      `;
    } else if (spec.template === 'streaming-chart') {
      customContent = `
        <div style="display:flex; flex-direction:column; height:100%; padding:16px;">
          <div style="font-size:0.875rem; font-weight:600; color:#e4e4e7; margin-bottom:8px;">${title} (Live Stream)</div>
          <div style="flex:1; min-height:160px; background:rgba(0,0,0,0.3); border-radius:6px; border:1px solid rgba(255,255,255,0.08); display:flex; align-items:center; justify-content:center; color:#10b981; font-family:monospace;">
            STREAMING ACTIVE
          </div>
        </div>
      `;
    } else {
      customContent = `
        <div style="padding: 20px; font-family: inherit;">
          <div style="font-size: 0.875rem; font-weight: 600; color: #e4e4e7;">${title}</div>
          <pre style="margin-top: 8px; font-size: 0.75rem; color: #a1a1aa; background: rgba(0,0,0,0.2); padding: 10px; border-radius: 8px; overflow: auto;">${JSON.stringify(spec.report ?? {}, null, 2)}</pre>
        </div>
      `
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
      line-height: 1.5;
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
            _listeners.forEach(function(fn) { try { fn(_state); } catch(e){} });
            parent.postMessage({
              type: ${JSON.stringify(PRISM_STATE_MESSAGE)},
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
              type: ${JSON.stringify(PRISM_INTENT_MESSAGE)},
              token: MOUNT_TOKEN,
              prompt: prompt.trim().slice(0, 500)
            }, '*');
          }
        }
      };

      function notifyHeight() {
        var height = Math.max(
          document.body.scrollHeight || 0,
          document.documentElement.scrollHeight || 0
        );
        parent.postMessage({
          type: ${JSON.stringify(PRISM_RESIZE_MESSAGE)},
          token: MOUNT_TOKEN,
          height: height
        }, '*');
      }

      window.addEventListener('load', notifyHeight);
      window.addEventListener('resize', notifyHeight);
      if (typeof ResizeObserver === 'function') {
        new ResizeObserver(notifyHeight).observe(document.body);
      }
    })();
  </script>
</head>
<body>
  ${customContent}
</body>
</html>`
}

export function DesktopPrismWidgetHost({
  widgetId,
  spec: initialSpec,
  fullView = false,
  className
}: DesktopPrismWidgetHostProps) {
  const mountToken = useId()
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const widgets = useStore($desktopWidgets)

  const resolvedWidget: DesktopWidgetSpec = useMemo(() => {
    if (widgetId && widgets[widgetId]) {
      return widgets[widgetId]
    }
    if (initialSpec) {
      return initialSpec
    }
    return {
      id: widgetId || 'widget_generic',
      title: 'Interactive Widget',
      size: fullView ? 'full' : 'inline',
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
  }, [widgetId, widgets, initialSpec, fullView])

  const [frameHeight, setFrameHeight] = useState<number>(fullView ? 600 : 280)

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data !== 'object') return
      const data = event.data as { type?: string; token?: string; height?: number; patch?: Record<string, unknown>; prompt?: string }

      if (data.token !== mountToken) return

      if (data.type === PRISM_RESIZE_MESSAGE && typeof data.height === 'number') {
        if (!fullView) {
          const clamped = Math.max(140, Math.min(800, data.height + 16))
          setFrameHeight(clamped)
        }
      } else if (data.type === PRISM_STATE_MESSAGE && data.patch && resolvedWidget.id) {
        setDesktopWidgetState(resolvedWidget.id, data.patch)
      } else if (data.type === PRISM_INTENT_MESSAGE && typeof data.prompt === 'string') {
        requestComposerSubmit(data.prompt)
      }
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [mountToken, fullView, resolvedWidget.id])

  const srcDoc = useMemo(
    () => buildSandboxHtml(resolvedWidget, mountToken, fullView),
    [resolvedWidget, mountToken, fullView]
  )

  return (
    <div
      className={
        fullView
          ? 'relative h-full w-full overflow-hidden bg-transparent'
          : `relative w-full overflow-hidden rounded-2xl bg-zinc-950/60 border border-white/5 transition-all ${className || ''}`
      }
      style={{ height: fullView ? '100%' : `${frameHeight}px` }}
    >
      <iframe
        ref={iframeRef}
        aria-label={resolvedWidget.title}
        className="h-full w-full border-0 bg-transparent"
        referrerPolicy="no-referrer"
        sandbox="allow-scripts allow-forms allow-popups"
        srcDoc={srcDoc}
        title={resolvedWidget.title}
      />
    </div>
  )
}
