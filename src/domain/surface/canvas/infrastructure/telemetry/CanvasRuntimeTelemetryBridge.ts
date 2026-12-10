/**
 * CanvasRuntimeTelemetryBridge — host-side telemetry bridge for the
 * Z-Canvas preview runtime. Previews execute inside sandboxed iframes
 * whose console output and runtime failures are invisible to the host;
 * the in-frame agent script (createCanvasRuntimeBridgeScript) forwards
 * them as structured envelopes over postMessage, and this bridge:
 * - validates every inbound message against canonical Zod schemas
 *   (messages are UNTRUSTED — `handleMessage` accepts `unknown` and
 *   never throws);
 * - accepts the legacy egress-blocked notification emitted by
 *   CanvasEgressGuardService.guardScript and maps it to a kind:'egress'
 *   runtime error;
 * - keeps a bounded drop-oldest history for diagnostics;
 * - tracks the currently active runtime error for auto-heal orchestration.
 */

import { z } from 'zod';
import {
  GenerativeUIReliabilityService,
  type GenerativeUIErrorType,
} from '../../../application/services/GenerativeUIReliabilityService.js';
import { logger } from '../../../../../logger.js';

/** Canonical telemetry channel for all Z-Canvas preview runtime messages. */
export const CANVAS_TELEMETRY_CHANNEL = 'zavorth.canvas.telemetry';

/** Maximum number of buffered telemetry entries (drop-oldest ring). */
export const CANVAS_TELEMETRY_BUFFER_CAP = 500;

export const CanvasConsoleEntrySchema = z.object({
  level: z.enum(['log', 'info', 'warn', 'error']).describe('Console method that produced the entry.'),
  message: z.string().describe('Serialized console text.'),
  stack: z.string().optional().describe('Optional stack snapshot captured alongside the entry.'),
  timestamp: z.number().describe('Epoch milliseconds at emission time.'),
});

export type CanvasConsoleEntry = z.infer<typeof CanvasConsoleEntrySchema>;

export const CanvasRuntimeErrorSchema = z.object({
  kind: z.enum(['runtime', 'unhandledrejection', 'compile', 'egress']).describe('Runtime failure family.'),
  message: z.string().describe('Human-readable failure description.'),
  stack: z.string().optional().describe('Optional sanitized stack trace.'),
  source: z.string().optional().describe('Optional origin script URL of the failure.'),
  line: z.number().optional().describe('Optional origin line number.'),
  column: z.number().optional().describe('Optional origin column number.'),
  targetUrl: z.string().optional().describe('Egress destination for kind:"egress" failures.'),
  timestamp: z.number().describe('Epoch milliseconds at emission time.'),
});

export type CanvasRuntimeError = z.infer<typeof CanvasRuntimeErrorSchema>;

/**
 * Telemetry envelope. Implemented as a discriminated union on `type` so the
 * declared channel/type must agree with the payload family; a mismatched
 * pair is rejected instead of silently reinterpreted.
 */
export const CanvasTelemetryEnvelopeSchema = z.discriminatedUnion('type', [
  z.object({
    channel: z.literal(CANVAS_TELEMETRY_CHANNEL),
    type: z.literal('console'),
    payload: CanvasConsoleEntrySchema,
  }),
  z.object({
    channel: z.literal(CANVAS_TELEMETRY_CHANNEL),
    type: z.literal('error'),
    payload: CanvasRuntimeErrorSchema,
  }),
]);

export type CanvasTelemetryEnvelope = z.infer<typeof CanvasTelemetryEnvelopeSchema>;

/** Any telemetry record the bridge can ingest (console entry or runtime error). */
export type CanvasRuntimeTelemetryEntry = CanvasConsoleEntry | CanvasRuntimeError;

/**
 * Legacy egress-blocked notification EXACTLY as emitted by
 * CanvasEgressGuardService.guardScript:
 * { type, sessionId, url, reason } posted via window.parent.postMessage.
 */
const legacyEgressBlockedSchema = z.object({
  type: z.literal('zavorth.canvas.egress_blocked'),
  sessionId: z.string(),
  url: z.string(),
  reason: z.string(),
});

/** Minimal window-like surface the bridge attaches to (structural, DOM-free). */
export interface CanvasTelemetryEventTargetLike {
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
  removeEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
}

/** Narrows a telemetry record to the runtime error family. */
function isRuntimeErrorEntry(entry: CanvasRuntimeTelemetryEntry): entry is CanvasRuntimeError {
  return 'kind' in entry;
}

export class CanvasRuntimeTelemetryBridge {
  private readonly entries: CanvasRuntimeTelemetryEntry[] = [];
  private readonly listeners = new Set<(entry: CanvasRuntimeTelemetryEntry) => void>();
  private activeError: CanvasRuntimeError | null = null;
  private attachedTarget: CanvasTelemetryEventTargetLike | null = null;
  private readonly boundMessageHandler = (event: { data: unknown }): void => {
    this.handleMessage(event.data);
  };

  /**
   * The reliability service is the canonical sink for preview failures. It is
   * injected so a host can share one instance across every preview, while a
   * standalone bridge still degrades to the process singleton.
   */
  constructor(
    private readonly reliabilityService: GenerativeUIReliabilityService =
      GenerativeUIReliabilityService.getInstance(),
  ) {}

  /** The reliability service every failure of this bridge is recorded into. */
  getReliabilityService(): GenerativeUIReliabilityService {
    return this.reliabilityService;
  }

  /**
   * Validates and ingests a raw postMessage payload. Returns true when the
   * message was recognized (canonical envelope or legacy egress-blocked
   * notification) and dispatched; returns false — never throws — otherwise.
   */
  handleMessage(raw: unknown): boolean {
    try {
      const envelope = CanvasTelemetryEnvelopeSchema.safeParse(raw);
      if (envelope.success) {
        this.dispatch(envelope.data.payload);
        return true;
      }
      const legacy = legacyEgressBlockedSchema.safeParse(raw);
      if (legacy.success) {
        this.dispatch({
          kind: 'egress',
          message: legacy.data.reason,
          targetUrl: legacy.data.url,
          timestamp: Date.now(),
        });
        return true;
      }
      return false;
    } catch {
      // Telemetry ingestion must never throw, whatever the payload looks like.
      return false;
    }
  }

  /** Registers a telemetry listener and returns its unsubscribe function. */
  subscribe(listener: (entry: CanvasRuntimeTelemetryEntry) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Snapshot of the buffered telemetry entries (oldest first). */
  getEntries(): readonly CanvasRuntimeTelemetryEntry[] {
    return [...this.entries];
  }

  /** Clears the telemetry history (the active error is left untouched). */
  clear(): void {
    this.entries.length = 0;
  }

  /** The most recently ingested runtime error, or the explicitly set one. */
  getActiveError(): CanvasRuntimeError | null {
    return this.activeError;
  }

  /** Explicitly overrides the active runtime error (host-driven healing flow). */
  setActiveError(error: CanvasRuntimeError): void {
    this.activeError = error;
  }

  /** Clears the active runtime error marker. */
  clearActiveError(): void {
    this.activeError = null;
  }

  /**
   * Records a Prism/host-side preview failure. The entry reaches telemetry
   * subscribers like any other runtime error and the reliability service
   * classifies it under the caller's error type.
   */
  recordPrismError(widgetId: string, errorType: GenerativeUIErrorType, message: string): void {
    this.dispatch({
      kind: 'runtime',
      message,
      timestamp: Date.now(),
    }, false);
    this.reliabilityService.recordError(errorType, {
      widgetId,
      template: 'custom',
      message,
    });
  }

  /** Starts listening for 'message' events on a window-like target. */
  attach(windowLike: CanvasTelemetryEventTargetLike): void {
    this.detach();
    windowLike.addEventListener('message', this.boundMessageHandler);
    this.attachedTarget = windowLike;
  }

  /** Stops listening on the previously attached target (idempotent). */
  detach(): void {
    if (!this.attachedTarget) {
      return;
    }
    try {
      this.attachedTarget.removeEventListener('message', this.boundMessageHandler);
    } catch (error) { logger.debug('Detaching must never throw even for misbehaving targets.', error); }
    this.attachedTarget = null;
  }

  /** Buffers the entry, tracks runtime errors and notifies subscribers. */
  private dispatch(entry: CanvasRuntimeTelemetryEntry, recordFailure = true): void {
    this.entries.push(entry);
    while (this.entries.length > CANVAS_TELEMETRY_BUFFER_CAP) {
      this.entries.shift();
    }
    if (isRuntimeErrorEntry(entry)) {
      this.activeError = entry;
      if (recordFailure) {
        this.recordReliabilityFailure(entry);
      }
    }
    for (const listener of [...this.listeners]) {
      try {
        listener(entry);
      } catch (error) { logger.debug('A failing subscriber must never break telemetry ingestion.', error); }
    }
  }

  /**
   * Canonical failure classification: compile failures are AST syntax errors,
   * egress blocks are CSP violations and every other runtime failure is a
   * render error. The reliability summary is what doctor and auto-heal read.
   */
  private recordReliabilityFailure(entry: CanvasRuntimeError): void {
    const widgetId = 'canvas-preview';
    if (entry.kind === 'compile') {
      this.reliabilityService.recordAstSyntaxError({ widgetId, message: entry.message });
      return;
    }
    if (entry.kind === 'egress') {
      this.reliabilityService.recordCspViolation({
        widgetId,
        blockedUri: entry.targetUrl,
        message: entry.message,
      });
      return;
    }
    this.reliabilityService.recordError('render_error', { widgetId, message: entry.message });
  }
}

/**
 * Self-contained telemetry agent script injected INSIDE a preview iframe.
 * Patches console.{log,info,warn,error}, installs window.onerror and
 * window.onunhandledrejection and forwards everything to the parent as
 * canonical telemetry envelopes. A forwarding flag guards against
 * infinite loops while serializing (a console call triggered by the
 * serializer itself is never re-forwarded) and every path is wrapped in
 * try/catch — telemetry must never break the preview.
 */
export function createCanvasRuntimeBridgeScript(): string {
  return `
    (() => {
      try {
        var channel = 'zavorth.canvas.telemetry';
        var forwarding = false;
        var describe = function (value) {
          if (typeof value === 'string') {
            return value;
          }
          try {
            if (value instanceof Error) {
              return value.stack || (value.name + ': ' + value.message);
            }
            var serialized = JSON.stringify(value);
            return typeof serialized === 'string' ? serialized : String(value);
          } catch (error) {
            try {
              return String(value);
            } catch (inner) {
              return '<unserializable value>';
            }
          }
        };
        var post = function (type, payload) {
          try {
            if (window.parent && window.parent !== window) {
              window.parent.postMessage({ channel: channel, type: type, payload: payload }, '*');
            }
          } catch (error) {
            /* Swallowed: telemetry must never break the preview. */
          }
        };
        var emitConsole = function (level, args) {
          if (forwarding) {
            return;
          }
          forwarding = true;
          try {
            var parts = [];
            for (var index = 0; index < args.length; index += 1) {
              parts.push(describe(args[index]));
            }
            post('console', { level: level, message: parts.join(' '), timestamp: Date.now() });
          } catch (error) {
            /* Swallowed: telemetry must never break the preview. */
          } finally {
            forwarding = false;
          }
        };
        var levels = ['log', 'info', 'warn', 'error'];
        for (var levelIndex = 0; levelIndex < levels.length; levelIndex += 1) {
          (function (level) {
            var original = console[level];
            if (typeof original !== 'function') {
              return;
            }
            console[level] = function () {
              emitConsole(level, arguments);
              try {
                original.apply(console, arguments);
              } catch (error) {
                /* Swallowed: the original console sink may be unavailable. */
              }
            };
          })(levels[levelIndex]);
        }
        window.onerror = function (message, source, line, column) {
          try {
            post('error', {
              kind: 'runtime',
              message: typeof message === 'string' ? message : describe(message),
              source: typeof source === 'string' ? source : undefined,
              line: typeof line === 'number' ? line : undefined,
              column: typeof column === 'number' ? column : undefined,
              timestamp: Date.now()
            });
          } catch (error) {
            /* Swallowed: telemetry must never break the preview. */
          }
          return false;
        };
        window.onunhandledrejection = function (event) {
          try {
            var reason = event && typeof event === 'object' && 'reason' in event ? event.reason : event;
            var stack = reason instanceof Error && typeof reason.stack === 'string' ? reason.stack : undefined;
            post('error', {
              kind: 'unhandledrejection',
              message: describe(reason),
              stack: stack,
              timestamp: Date.now()
            });
          } catch (error) {
            /* Swallowed: telemetry must never break the preview. */
          }
        };
      } catch (error) {
        /* Swallowed: the telemetry agent must never break the preview. */
      }
    })();
  `;
}
