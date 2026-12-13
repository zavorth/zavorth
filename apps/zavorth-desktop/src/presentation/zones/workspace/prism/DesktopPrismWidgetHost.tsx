import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import {
  PRISM_CHANNELS,
  type DesktopWidgetSpec,
} from '../../../../core/prism/contracts.js';
import {
  $desktopWidgets,
  setDesktopWidgetState,
} from '../../../../core/prism/widgetsStore.js';
import { UnsupportedWidgetState } from './native/UnsupportedWidgetState';
import { rendererLogger } from '../../../../core/logging/rendererLogger.js';

export interface DesktopPrismWidgetHostProps {
  widgetId?: string;
  spec?: DesktopWidgetSpec;
  fullView?: boolean;
  className?: string;
  onIntent?: (prompt: string) => void;
}

const SANDBOX_STYLES = `
    :root {
      color-scheme: light;
      --text-heading: #18181b;
      --text-body: #27272a;
      --text-muted: #71717a;
      --text-selected: #09090b;
      --badge-bg: rgba(0, 0, 0, 0.05);
      --border-normal: rgba(0, 0, 0, 0.08);
      --bg-normal: transparent;
      --bg-card-subtle: rgba(0, 0, 0, 0.02);
      --border-selected: rgba(24, 24, 27, 0.24);
      --bg-selected: rgba(24, 24, 27, 0.06);
      --border-divider: rgba(0, 0, 0, 0.08);
      --accent: #18181b;
      --accent-contrast: #ffffff;
    }
    html.dark {
      color-scheme: dark;
      --text-heading: #f4f4f5;
      --text-body: #d4d4d8;
      --text-muted: #a1a1aa;
      --text-selected: #fafafa;
      --badge-bg: rgba(255, 255, 255, 0.07);
      --border-normal: transparent;
      --bg-normal: transparent;
      --bg-card-subtle: rgba(255, 255, 255, 0.03);
      --border-selected: rgba(255, 255, 255, 0.16);
      --bg-selected: rgba(255, 255, 255, 0.06);
      --border-divider: rgba(255, 255, 255, 0.08);
      --accent: #e4e4e7;
      --accent-contrast: #18181b;
    }
    :root {
      --prism-surface: rgba(0, 0, 0, 0.025);
      --prism-surface-raised: rgba(0, 0, 0, 0.045);
      --prism-border: rgba(0, 0, 0, 0.1);
      --prism-success: #10b981;
      --prism-warning: #f59e0b;
      --prism-danger: #ef4444;
      --prism-info: #3b82f6;
    }
    html.dark {
      --prism-surface: rgba(255, 255, 255, 0.03);
      --prism-surface-raised: rgba(255, 255, 255, 0.06);
      --prism-border: rgba(255, 255, 255, 0.1);
    }
    .zv-card {
      background: var(--prism-surface);
      border: 1px solid var(--prism-border);
      border-radius: 14px;
      padding: 16px;
    }
    .zv-stage {
      position: relative;
      width: 100%;
      border-radius: 14px;
      background: var(--prism-surface);
      border: 1px solid var(--prism-border);
      overflow: hidden;
      padding: 14px;
    }
    .zv-callout {
      border-radius: 12px;
      background: var(--prism-surface-raised);
      border: 1px solid var(--prism-border);
      padding: 12px 14px;
      font-size: 12.5px;
      line-height: 1.55;
      color: var(--text-body);
    }
    .zv-pill {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 4px 10px; border-radius: 9999px; font-size: 11.5px; font-weight: 500;
      background: var(--prism-surface); border: 1px solid var(--prism-border);
      color: var(--text-body); cursor: pointer; transition: all 0.15s ease;
    }
    .zv-pill:hover { background: var(--prism-surface-raised); color: var(--text-heading); }
    .zv-pill[data-active="true"], .zv-pill.active {
      background: var(--accent); color: var(--accent-contrast); border-color: transparent;
    }
    .zv-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .zv-between { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .zv-col { display: flex; flex-direction: column; gap: 10px; }
    .zv-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
    .zv-title { font-size: 13.5px; font-weight: 600; color: var(--text-heading); letter-spacing: -0.01em; }
    .zv-muted { font-size: 11.5px; color: var(--text-muted); }
    .zv-kpi { font-size: 22px; font-weight: 700; font-family: ui-monospace, monospace; color: var(--text-heading); }
    .zv-badge {
      display: inline-flex; align-items: center; gap: 4px;
      padding: 2px 8px; border-radius: 9999px; font-size: 10.5px; font-weight: 600;
      background: var(--prism-surface-raised); border: 1px solid var(--prism-border); color: var(--text-body);
    }
    .zv-btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      padding: 6px 12px; border-radius: 10px; font-size: 12px; font-weight: 500;
      background: var(--prism-surface-raised); border: 1px solid var(--prism-border);
      color: var(--text-heading); cursor: pointer; transition: opacity 0.15s ease, background 0.15s ease;
    }
    .zv-btn:hover { opacity: 0.88; }
    .zv-btn-primary {
      background: var(--accent); color: var(--accent-contrast); border-color: transparent; font-weight: 600;
    }
    .zv-input {
      width: 100%; padding: 7px 10px; border-radius: 10px; font-size: 12.5px;
      background: var(--prism-surface); border: 1px solid var(--prism-border);
      color: var(--text-heading); outline: none;
    }
    .zv-input:focus { border-color: var(--border-selected); }
    .zv-split {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
      border-radius: 16px;
      overflow: hidden;
      background: var(--prism-surface);
      border: 1px solid var(--prism-border);
    }
    @media (max-width: 560px) {
      .zv-split { grid-template-columns: 1fr; }
    }
    .zv-split-pane {
      padding: 18px 20px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 12px;
    }
    .zv-split-pane + .zv-split-pane {
      border-left: 1px solid var(--prism-border);
      background: rgba(0, 0, 0, 0.14);
    }
    :root:not(.dark) .zv-split-pane + .zv-split-pane {
      background: rgba(0, 0, 0, 0.025);
    }
    .zv-formula {
      font-family: "Cambria Math", "STIX Two Math", Georgia, "Times New Roman", serif;
      font-style: italic;
      color: var(--text-heading);
      text-align: center;
      letter-spacing: 0.01em;
    }
    .zv-frac {
      display: inline-flex;
      flex-direction: column;
      align-items: center;
      vertical-align: middle;
      margin: 0 3px;
      font-size: 0.88em;
      line-height: 1.15;
    }
    .zv-frac > span:first-child {
      border-bottom: 1px solid currentColor;
      padding: 0 4px 2px;
    }
    .zv-frac > span:last-child {
      padding: 2px 4px 0;
    }
    .zv-slider-row {
      display: grid;
      grid-template-columns: 18px 34px 1fr;
      align-items: center;
      gap: 10px;
      font-size: 12px;
    }
    .zv-slider {
      width: 100%;
      appearance: none;
      -webkit-appearance: none;
      height: 6px;
      border-radius: 999px;
      background: var(--prism-surface-raised);
      outline: none;
      cursor: pointer;
    }
    .zv-slider::-webkit-slider-thumb {
      -webkit-appearance: none;
      width: 15px;
      height: 15px;
      border-radius: 999px;
      background: var(--text-heading);
      border: 2px solid var(--accent-contrast);
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
      cursor: pointer;
    }
    *, *::before, *::after { box-sizing: border-box; }
    select {
      appearance: none;
      -webkit-appearance: none;
      padding-right: 32px !important;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2371717a' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") !important;
      background-repeat: no-repeat !important;
      background-position: right 10px center !important;
      background-size: 12px 12px !important;
    }
    button {
      font-family: inherit;
      cursor: pointer;
    }
    input[type="range"] {
      accent-color: var(--accent, #2563eb);
      cursor: pointer;
    }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: auto;
      min-height: 0;
      background: transparent;
      color: var(--text-body);
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 13px;
      line-height: 1.5;
      overflow: hidden;
      scrollbar-width: none;
      -ms-overflow-style: none;
    }
    html::-webkit-scrollbar, body::-webkit-scrollbar {
      display: none;
    }
    #prism-root {
      width: 100%;
      height: auto;
      box-sizing: border-box;
      display: block;
    }
`;

/**
 * Wraps model-authored widget code in the sandbox runtime.
 *
 * The host does not know template names. It owns the bridge, the design kit
 * and the safety boundary; the document inside is whatever the model wrote.
 */
const HOST_THEME_PRECEDENCE_STYLES = `
    :root:root {
      color-scheme: light;
      --text-heading: #18181b;
      --text-body: #27272a;
      --text-muted: #71717a;
      --text-selected: #09090b;
      --badge-bg: rgba(0, 0, 0, 0.05);
      --border-normal: rgba(0, 0, 0, 0.08);
      --bg-normal: transparent;
      --bg-card-subtle: rgba(0, 0, 0, 0.02);
      --border-selected: rgba(24, 24, 27, 0.24);
      --bg-selected: rgba(24, 24, 27, 0.06);
      --border-divider: rgba(0, 0, 0, 0.08);
      --accent: #18181b;
      --accent-contrast: #ffffff;
      --prism-surface: rgba(0, 0, 0, 0.025);
      --prism-surface-raised: rgba(0, 0, 0, 0.045);
      --prism-border: rgba(0, 0, 0, 0.1);
    }
    html.dark:root {
      color-scheme: dark;
      --text-heading: #f4f4f5;
      --text-body: #d4d4d8;
      --text-muted: #a1a1aa;
      --text-selected: #fafafa;
      --badge-bg: rgba(255, 255, 255, 0.07);
      --border-normal: transparent;
      --bg-normal: transparent;
      --bg-card-subtle: rgba(255, 255, 255, 0.03);
      --border-selected: rgba(255, 255, 255, 0.16);
      --bg-selected: rgba(255, 255, 255, 0.06);
      --border-divider: rgba(255, 255, 255, 0.08);
      --accent: #e4e4e7;
      --accent-contrast: #18181b;
      --prism-surface: rgba(255, 255, 255, 0.03);
      --prism-surface-raised: rgba(255, 255, 255, 0.06);
      --prism-border: rgba(255, 255, 255, 0.1);
    }
    .zv-btn-primary {
      background: var(--accent) !important;
      color: var(--accent-contrast) !important;
      border-color: transparent !important;
    }
`;

const BUTTON_CONTRAST_GUARD_SCRIPT = `
  <script>
    (function() {
      function parseRgb(str) {
        var m = /rgba?\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)/i.exec(str || '');
        if (!m) return null;
        return [Number(m[1]), Number(m[2]), Number(m[3])];
      }
      function lum(rgb) {
        return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
      }
      function fixButtonContrast() {
        var btns = document.querySelectorAll('button');
        for (var i = 0; i < btns.length; i++) {
          var cs = getComputedStyle(btns[i]);
          if (!cs.backgroundColor || cs.backgroundColor === 'rgba(0, 0, 0, 0)' || cs.backgroundColor === 'transparent') continue;
          var bg = parseRgb(cs.backgroundColor);
          var fg = parseRgb(cs.color);
          if (!bg || !fg) continue;
          var bgL = lum(bg);
          var fgL = lum(fg);
          if (Math.abs(bgL - fgL) < 0.35) {
            btns[i].style.color = bgL < 0.5 ? '#ffffff' : '#18181b';
          }
        }
      }
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', fixButtonContrast);
      } else {
        fixButtonContrast();
      }
    })();
  </script>`;

function buildSandboxHtml(
  spec: DesktopWidgetSpec,
  mountToken: string,
  isDark: boolean,
  locale: string,
): string {
  const customContent = spec.widgetCode ?? '';
  const initialStateJson = JSON.stringify(spec.state ?? {});
  const fallbackTitle = JSON.stringify(spec.title);

  return `<!DOCTYPE html>
<html lang="${locale}" class="${isDark ? 'dark' : ''}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; frame-src https: blob: data:; img-src https: data: blob:; connect-src https: wss:; style-src 'self' 'unsafe-inline' https:; font-src 'self' data: https:; script-src 'self' 'unsafe-inline' 'unsafe-eval' https: blob:;" />
  <style>${SANDBOX_STYLES}</style>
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
              type: ${JSON.stringify(PRISM_CHANNELS.STATE_SYNC)},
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
              type: ${JSON.stringify(PRISM_CHANNELS.INTENT)},
              token: MOUNT_TOKEN,
              prompt: prompt.trim().slice(0, 500)
            }, '*');
          }
        }
      };

      function notifyHeight() {
        var root = document.getElementById('prism-root') || document.body;
        var height = Math.ceil(root.offsetHeight || root.scrollHeight || 0);
        if (height > 0) {
          parent.postMessage({
            type: ${JSON.stringify(PRISM_CHANNELS.RESIZE)},
            token: MOUNT_TOKEN,
            height: height
          }, '*');
        }
      }

      window.addEventListener('message', function(event) {
        if (!event.data || typeof event.data !== 'object') return;
        if (event.data.type === ${JSON.stringify(PRISM_CHANNELS.THEME)} && event.data.token === MOUNT_TOKEN) {
          var dark = event.data.mode === 'dark';
          document.documentElement.classList.toggle('dark', dark);
          notifyHeight();
          return;
        }
        if (event.data.type !== ${JSON.stringify(PRISM_CHANNELS.SNAPSHOT_REQUEST)}) return;
        var reqId = event.data.id;

        function sendReply(dataUrl, error) {
          parent.postMessage({
            type: ${JSON.stringify(PRISM_CHANNELS.SNAPSHOT_REPLY)},
            id: reqId,
            dataUrl: dataUrl,
            error: error
          }, '*');
        }

        try {
          var primaryCanvas = document.querySelector('canvas');
          if (primaryCanvas && typeof primaryCanvas.toDataURL === 'function') {
            try {
              var canvasUrl = primaryCanvas.toDataURL('image/png');
              if (canvasUrl && canvasUrl.indexOf('data:image/png') === 0) {
                sendReply(canvasUrl);
                return;
              }
            } catch (canvasErr) { window.__zvLastCaptureError = String(canvasErr); }
          }

          var root = document.getElementById('prism-root') || document.body;
          var rect = root.getBoundingClientRect();
          var w = Math.max(320, Math.ceil(rect.width || root.offsetWidth || 400));
          var h = Math.max(120, Math.ceil(rect.height || root.offsetHeight || 300));

          var offscreen = document.createElement('canvas');
          offscreen.width = w * 2;
          offscreen.height = h * 2;
          var ctx = offscreen.getContext('2d');
          if (!ctx) {
            sendReply(null, 'Canvas 2D context unavailable');
            return;
          }
          ctx.scale(2, 2);
          ctx.fillStyle = ${isDark ? "'#090a0f'" : "'#ffffff'"};
          ctx.fillRect(0, 0, w, h);

          var styles = document.querySelector('style') ? document.querySelector('style').innerHTML : '';
          var clone = root.cloneNode(true);
          var svgData = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '">' +
            '<foreignObject width="100%" height="100%">' +
            '<div xmlns="http://www.w3.org/1999/xhtml" class="' + (document.documentElement.className || '') + '">' +
            '<style>' + styles + '</style>' +
            clone.outerHTML +
            '</div>' +
            '</foreignObject>' +
            '</svg>';

          var img = new Image();
          var svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
          var blobUrl = URL.createObjectURL(svgBlob);

          img.onload = function() {
            try {
              ctx.drawImage(img, 0, 0);
              URL.revokeObjectURL(blobUrl);
              sendReply(offscreen.toDataURL('image/png'));
            } catch (err) {
              URL.revokeObjectURL(blobUrl);
              sendReply(offscreen.toDataURL('image/png'));
            }
          };

          img.onerror = function() {
            URL.revokeObjectURL(blobUrl);
            ctx.fillStyle = '#10b981';
            ctx.fillRect(16, 16, 8, h - 32);
            ctx.fillStyle = ${isDark ? "'#ffffff'" : "'#09090b'"};
            ctx.font = 'bold 16px sans-serif';
            ctx.fillText(${fallbackTitle}, 36, 40);
            sendReply(offscreen.toDataURL('image/png'));
          };

          img.src = blobUrl;
        } catch (ex) {
          sendReply(null, ex && ex.message ? ex.message : String(ex));
        }
      });

      function attachResizeObserver() {
        notifyHeight();
        if (typeof ResizeObserver === 'function' && document.body) {
          new ResizeObserver(notifyHeight).observe(document.body);
        }
      }
      window.addEventListener('load', notifyHeight);
      window.addEventListener('resize', notifyHeight);
      if (document.body) {
        attachResizeObserver();
      } else {
        window.addEventListener('DOMContentLoaded', attachResizeObserver);
      }
    })();
  </script>
</head>
<body>
  <div id="prism-root">
    ${customContent}
  </div>
  <style>${HOST_THEME_PRECEDENCE_STYLES}</style>
  ${BUTTON_CONTRAST_GUARD_SCRIPT}
</body>
</html>`;
}

function readIsDocumentDark(): boolean {
  if (typeof document === 'undefined') return true;
  const mode = document.documentElement.getAttribute('data-zv-mode');
  if (mode === 'light') return false;
  if (mode === 'dark') return true;
  return !document.documentElement.classList.contains('light');
}

export interface DesktopPrismWidgetHostHandle {
  getIframe: () => HTMLIFrameElement | null;
}

export const DesktopPrismWidgetHost = React.forwardRef<
  DesktopPrismWidgetHostHandle,
  DesktopPrismWidgetHostProps
>(function DesktopPrismWidgetHost(
  { widgetId, spec: initialSpec, fullView = false, className = '', onIntent },
  ref,
) {
  const mountToken = useId();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const widgets = useStore($desktopWidgets);
  const translator = useTranslator();

  React.useImperativeHandle(
    ref,
    () => ({
      getIframe: () => iframeRef.current,
    }),
    [],
  );

  const [isDark, setIsDark] = useState<boolean>(() => readIsDocumentDark());

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const rootElement = document.documentElement;

    const syncThemeMode = () => {
      const nextDark = readIsDocumentDark();
      setIsDark(nextDark);
      try {
        iframeRef.current?.contentWindow?.postMessage(
          {
            type: PRISM_CHANNELS.THEME,
            token: mountToken,
            mode: nextDark ? 'dark' : 'light',
          },
          '*',
        );
      } catch (error) { rendererLogger.debug('The iframe may not be mounted yet; the next render carries the mode.', error); }
    };

    const observer = new MutationObserver(syncThemeMode);
    observer.observe(rootElement, {
      attributes: true,
      attributeFilter: ['data-zv-mode', 'class'],
    });

    return () => observer.disconnect();
  }, [mountToken]);

  const resolvedWidget: DesktopWidgetSpec | null = useMemo(() => {
    if (widgetId && widgets[widgetId]) return widgets[widgetId]!;
    return initialSpec ?? null;
  }, [widgetId, widgets, initialSpec]);

  const [frameHeight, setFrameHeight] = useState<number | null>(null);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data !== 'object') return;
      const data = event.data as {
        type?: string;
        token?: string;
        height?: number;
        patch?: Record<string, unknown>;
        prompt?: string;
      };

      if (data.token !== mountToken) return;

      if (data.type === PRISM_CHANNELS.RESIZE && typeof data.height === 'number') {
        if (!fullView) {
          const clamped = Math.max(48, Math.min(860, Math.ceil(data.height + 2)));
          setFrameHeight((previous) =>
            previous !== null && Math.abs(previous - clamped) < 2 ? previous : clamped,
          );
        }
        return;
      }

      if (data.type === PRISM_CHANNELS.STATE_SYNC && data.patch && resolvedWidget?.id) {
        setDesktopWidgetState(resolvedWidget.id, data.patch);
        return;
      }

      if (data.type === PRISM_CHANNELS.INTENT && typeof data.prompt === 'string') {
        if (onIntent) {
          onIntent(data.prompt);
        } else {
          window.dispatchEvent(new CustomEvent('zavorth:composer:prompt', { detail: data.prompt }));
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [mountToken, fullView, resolvedWidget?.id, onIntent]);

  const srcDoc = useMemo(() => {
    if (!resolvedWidget?.widgetCode) return null;
    return buildSandboxHtml(resolvedWidget, mountToken, isDark, translator.locale);
  }, [resolvedWidget, mountToken, isDark, translator.locale]);

  if (!resolvedWidget) return null;
  if (!resolvedWidget.widgetCode || srcDoc === null) {
    return <UnsupportedWidgetState widget={resolvedWidget} />;
  }

  return (
    <div
      className={
        fullView
          ? 'relative h-full w-full overflow-hidden bg-transparent'
          : `relative w-full overflow-hidden bg-transparent transition-[height] duration-150 ease-out ${className}`
      }
      style={{
        height: fullView ? '100%' : frameHeight !== null ? `${frameHeight}px` : '176px',
      }}
      data-testid="prism-widget-host"
      data-theme-mode={isDark ? 'dark' : 'light'}
    >
      <iframe
        ref={iframeRef}
        aria-label={resolvedWidget.title}
        className={`block h-full w-full border-0 bg-transparent overflow-hidden ${
          isDark ? '[color-scheme:dark]' : '[color-scheme:light]'
        }`}
        referrerPolicy="no-referrer"
        sandbox="allow-scripts allow-forms allow-popups"
        scrolling="no"
        srcDoc={srcDoc}
        title={resolvedWidget.title}
      />
    </div>
  );
});
