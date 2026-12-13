/**
 * export.ts (Desktop PrismUI)
 *
 * Export engine for sandboxed living surfaces:
 * - Compiles standalone, self-contained offline HTML bundles.
 * - Downloads reactive state and specifications as formatted JSON.
 * - Captures high-fidelity PNG screenshots via postMessage snapshot requests.
 * - Clipboard operations for state and rendered graphics.
 */

import type { DesktopWidgetSpec } from './contracts.js';
import { PRISM_CHANNELS, type PrismSnapshotReplyMessage } from './contracts.js';

const SNAPSHOT_TIMEOUT_MS = 4000;
const MAX_DATA_URL_LENGTH = 32 * 1024 * 1024; // 32MB safety bound

export function sanitizeFileName(name: string): string {
  const sanitized = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return sanitized || 'widget';
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function copyWidgetStateJson(state: unknown): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard) return false;
  try {
    const text = JSON.stringify(state ?? {}, null, 2);
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function downloadWidgetStateJson(title: string, spec: DesktopWidgetSpec): void {
  const safeName = sanitizeFileName(title);
  const data = JSON.stringify(
    {
      id: spec.id,
      title: spec.title,
      template: spec.template,
      state: spec.state ?? {},
      report: spec.report ?? {},
      exportedAt: new Date().toISOString(),
      schemaVersion: '2.0.0',
    },
    null,
    2
  );
  triggerBlobDownload(`${safeName}-snapshot.json`, data, 'application/json;charset=utf-8');
}

export function downloadWidgetHtml(title: string, srcDoc: string): void {
  const safeName = sanitizeFileName(title);
  triggerBlobDownload(`${safeName}-standalone.html`, srcDoc, 'text/html;charset=utf-8');
}

function triggerBlobDownload(filename: string, content: string, mimeType: string): void {
  if (typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/**
 * Builds an offline-capable HTML bundle with embedded CSS theme variables
 * and a standalone PrismState runtime that stores mutations in-memory.
 */
export function generateStandaloneWidgetBundle(
  spec: DesktopWidgetSpec,
  widgetCode: string,
  isDark: boolean,
  locale: string,
): string {
  const title = spec.title;
  const initialStateJson = JSON.stringify(spec.state ?? {});

  return `<!DOCTYPE html>
<html lang="${escapeHtml(locale)}" data-theme="${isDark ? 'dark' : 'light'}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root {
      --zv-canvas: ${isDark ? '#090a0f' : '#f8fafc'};
      --zv-primary: ${isDark ? '#f1f5f9' : '#0f172a'};
      --zv-muted: ${isDark ? '#94a3b8' : '#64748b'};
      --zv-line: ${isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)'};
      --zv-raised: ${isDark ? '#141721' : '#ffffff'};
      --zv-accent: #10b981;
      --export-canvas: ${isDark ? '#090a0f' : '#f8fafc'};
      --text-heading: ${isDark ? '#f4f4f5' : '#09090b'};
      --text-body: ${isDark ? '#d4d4d8' : '#27272a'};
      --text-muted: ${isDark ? '#a1a1aa' : '#71717a'};
      --text-selected: ${isDark ? '#ffffff' : '#09090b'};
      --badge-bg: ${isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)'};
      --border-normal: ${isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.1)'};
      --bg-normal: ${isDark ? 'rgba(255, 255, 255, 0.03)' : 'rgba(0, 0, 0, 0.02)'};
      --bg-card-subtle: ${isDark ? 'rgba(255, 255, 255, 0.02)' : 'rgba(0, 0, 0, 0.015)'};
      --border-selected: rgba(16, 185, 129, 0.4);
      --bg-selected: rgba(16, 185, 129, 0.1);
      --border-divider: ${isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.08)'};
      --accent: #10b981;
    }
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      min-height: 100vh;
      background: var(--export-canvas);
      color: var(--text-body);
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 13px;
      line-height: 1.5;
    }
    #prism-root {
      width: 100%;
      max-width: 960px;
      margin: 0 auto;
      padding: 24px 16px;
    }
  </style>
  <script>
    (function() {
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
            _listeners.forEach(function(fn) {
              try { fn(_state); } catch(e) { window.__zvLastListenerError = String(e); }
            });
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
          if (window.parent && window.parent !== window) {
            window.parent.postMessage({ type: 'zavorth:widget-send', prompt: String(prompt || '') }, '*');
          }
          var notice = document.getElementById('zavorth-export-notice');
          if (!notice) {
            notice = document.createElement('div');
            notice.id = 'zavorth-export-notice';
            notice.style.cssText = 'position:fixed;bottom:12px;right:12px;padding:8px 12px;border-radius:8px;background:rgba(15,23,42,0.92);color:#e2e8f0;font:12px/1.4 system-ui,sans-serif;z-index:9999;max-width:320px;';
            document.body.appendChild(notice);
          }
          notice.textContent = String(prompt || '');
        }
      };
    })();
  </script>
</head>
<body>
  <main id="prism-root">
    ${widgetCode}
  </main>
</body>
</html>`;
}

export function requestWidgetSnapshot(frame: HTMLIFrameElement): Promise<string> {
  const contentWindow = frame.contentWindow;
  if (!contentWindow) {
    return Promise.reject(new Error('Widget iframe content window is unavailable'));
  }

  const requestId = `snap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  return new Promise((resolve, reject) => {
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      window.removeEventListener('message', handleMessage);
      if (timeoutId) clearTimeout(timeoutId);
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.source !== contentWindow) return;
      const data = event.data as PrismSnapshotReplyMessage | null;
      if (!data || data.type !== PRISM_CHANNELS.SNAPSHOT_REPLY || data.id !== requestId) {
        return;
      }

      cleanup();

      if (data.error) {
        reject(new Error(data.error));
        return;
      }

      if (
        typeof data.dataUrl === 'string' &&
        data.dataUrl.startsWith('data:image/png;base64,') &&
        data.dataUrl.length <= MAX_DATA_URL_LENGTH
      ) {
        resolve(data.dataUrl);
      } else {
        reject(new Error('Widget returned an invalid snapshot data URL'));
      }
    };

    window.addEventListener('message', handleMessage);

    timeoutId = setTimeout(() => {
      cleanup();
      reject(new Error('Widget snapshot request timed out'));
    }, SNAPSHOT_TIMEOUT_MS);

    try {
      contentWindow.postMessage(
        {
          type: PRISM_CHANNELS.SNAPSHOT_REQUEST,
          id: requestId,
        },
        '*'
      );
    } catch (err) {
      cleanup();
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

export async function copyWidgetSnapshot(frame: HTMLIFrameElement): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
    return false;
  }
  try {
    const dataUrl = await requestWidgetSnapshot(frame);
    const response = await fetch(dataUrl);
    const blob = await response.blob();
    await navigator.clipboard.write([
      new ClipboardItem({
        'image/png': blob,
      }),
    ]);
    return true;
  } catch {
    return false;
  }
}

export async function downloadWidgetSnapshot(title: string, frame: HTMLIFrameElement): Promise<boolean> {
  try {
    const dataUrl = await requestWidgetSnapshot(frame);
    const safeName = sanitizeFileName(title);
    const anchor = document.createElement('a');
    anchor.href = dataUrl;
    anchor.download = `${safeName}-snapshot.png`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    return true;
  } catch {
    return false;
  }
}
