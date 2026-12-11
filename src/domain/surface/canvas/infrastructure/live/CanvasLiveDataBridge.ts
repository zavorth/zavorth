/**
 * CanvasLiveDataBridge — host-to-iframe live data channel for the Z-Canvas
 * preview runtime. This is the reverse direction of CanvasRuntimeTelemetryBridge:
 * the host pushes structured data updates into the sandboxed iframe so
 * generated widgets can render live values.
 *
 * The mechanism is widget-agnostic — every DOM element carrying a
 * `data-zv-id` attribute can receive updates. Maps, charts, tickers,
 * tables and custom widgets all use the same channel.
 *
 * Security: the in-frame script validates every message against the
 * declared channel and ignores everything else; it never evaluates
 * payload content as code.
 */

import { z } from 'zod';

/** Canonical live-data channel for host-to-iframe updates. */
export const CANVAS_LIVE_DATA_CHANNEL = 'zavorth.canvas.data';

/**
 * Live data update envelope. `target` matches a `data-zv-id` attribute in
 * the generated HTML; `payload` is arbitrary structured data the widget
 * script can render.
 */
export const CanvasLiveDataUpdateSchema = z.object({
  channel: z.literal(CANVAS_LIVE_DATA_CHANNEL),
  type: z.literal('update'),
  target: z.string().min(1).max(128).describe('The data-zv-id of the element to update.'),
  payload: z.unknown().describe('Structured data for the widget to render.'),
  timestamp: z.number().describe('Epoch milliseconds at emission time.'),
});

export type CanvasLiveDataUpdate = z.infer<typeof CanvasLiveDataUpdateSchema>;

/**
 * Sends a live data update to a sandboxed canvas iframe.
 * Validates the envelope before posting so the iframe only receives
 * well-formed messages on the declared channel.
 */
export function sendCanvasLiveUpdate(
  iframe: HTMLIFrameElement,
  update: Omit<CanvasLiveDataUpdate, 'channel' | 'type' | 'timestamp'>,
): void {
  const envelope: CanvasLiveDataUpdate = {
    channel: CANVAS_LIVE_DATA_CHANNEL,
    type: 'update',
    target: update.target,
    payload: update.payload,
    timestamp: Date.now(),
  };
  const parsed = CanvasLiveDataUpdateSchema.parse(envelope);
  iframe.contentWindow?.postMessage(parsed, '*');
}

/**
 * Returns the in-frame bridge script that generated HTML includes to
 * receive live data updates from the host. The script:
 * - listens for postMessage events on the declared channel only;
 * - ignores messages from any other channel (untrusted input);
 * - finds elements by data-zv-id and applies textContent or innerHTML
 *   based on the payload shape (never evaluates code);
 * - exposes a global `__zavorthLive` handle for widget scripts that
 *   need programmatic access to the latest payload.
 */
export function createCanvasLiveBridgeScript(): string {
  return [
    '<script>',
    '(function() {',
    `  var CHANNEL = '${CANVAS_LIVE_DATA_CHANNEL}';`,
    '  var latest = {};',
    '  var listeners = {};',
    '  window.__zavorthLive = {',
    '    get: function(target) { return latest[target] || null; },',
    '    onUpdate: function(target, callback) {',
    '      if (!listeners[target]) { listeners[target] = []; }',
    '      listeners[target].push(callback);',
    '    },',
    '  };',
    '  window.addEventListener("message", function(event) {',
    '    if (!event.data || event.data.channel !== CHANNEL || event.data.type !== "update") { return; }',
    '    var target = event.data.target;',
    '    if (!target || typeof target !== "string") { return; }',
    '    var payload = event.data.payload;',
    '    latest[target] = payload;',
    '    var element = document.querySelector("[data-zv-id=\\"" + target + "\\"]");',
    '    if (element) {',
    '      if (typeof payload === "string") {',
    '        element.textContent = payload;',
    '      } else if (payload !== null && payload !== undefined) {',
    '        if (payload.html && typeof payload.html === "string") {',
    '          element.innerHTML = payload.html;',
    '        } else if (payload.text !== undefined) {',
    '          element.textContent = String(payload.text);',
    '        } else {',
    '          element.textContent = JSON.stringify(payload, null, 2);',
    '        }',
    '      }',
    '    }',
    '    if (listeners[target]) {',
    '      for (var i = 0; i < listeners[target].length; i++) {',
    '        try { listeners[target][i](payload); } catch (e) { /* widget listener error is widget-owned */ }',
    '      }',
    '    }',
    '  });',
    '})();',
    '</script>',
  ].join('\n');
}
