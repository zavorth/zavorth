/**
 * canvasTelemetryAgent — headless telemetry agent splicing for preview
 * srcDoc documents. Extracted verbatim from ZavorthControlCanvasPanel
 * (FASE 3); the panel re-exports injectCanvasTelemetryAgent so the lane-C
 * test surface (panel import) stays stable. Pure string operations.
 */
import { createCanvasRuntimeBridgeScript } from '../../../../../../../domain/surface/canvas/infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';

/** Marker comment identifying an already-injected telemetry agent script. */
const CANVAS_TELEMETRY_AGENT_MARKER = '/* zavorth:telemetry-agent */';

/**
 * Self-contained telemetry agent script tag injected into preview srcDoc
 * documents. Built once at module load: `createCanvasRuntimeBridgeScript`
 * patches console, installs window.onerror / onunhandledrejection and
 * forwards envelopes over the canonical 'zavorth.canvas.telemetry' channel.
 */
const CANVAS_TELEMETRY_AGENT_SCRIPT = `<script>${CANVAS_TELEMETRY_AGENT_MARKER}\n${createCanvasRuntimeBridgeScript()}\n</script>`;

/**
 * Pure string helper (no DOM APIs) that injects the canvas runtime telemetry
 * agent as the FIRST element of <head>. Headless fragments fall back to a
 * position right after the <body> open tag, or a plain prepend when the
 * string has neither. Idempotent: html already carrying the agent marker is
 * returned untouched, so repeated injections never duplicate the script.
 */
export function injectCanvasTelemetryAgent(html: string): string {
  if (html.includes(CANVAS_TELEMETRY_AGENT_MARKER)) {
    return html;
  }
  const headOpen = /<head(\s[^>]*)?>/i.exec(html);
  if (headOpen) {
    const insertAt = headOpen.index + headOpen[0].length;
    return html.slice(0, insertAt) + CANVAS_TELEMETRY_AGENT_SCRIPT + html.slice(insertAt);
  }
  const bodyOpen = /<body(\s[^>]*)?>/i.exec(html);
  if (bodyOpen) {
    const insertAt = bodyOpen.index + bodyOpen[0].length;
    return html.slice(0, insertAt) + CANVAS_TELEMETRY_AGENT_SCRIPT + html.slice(insertAt);
  }
  return CANVAS_TELEMETRY_AGENT_SCRIPT + html;
}
