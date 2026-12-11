/**
 * Renderer logger — the single console sink for the desktop renderer.
 *
 * Every renderer module logs through here instead of calling console
 * directly, so levels, scopes, and the in-memory ring stay consistent and
 * future telemetry has exactly one integration point. The ring buffer keeps
 * the most recent entries for diagnostics surfaces.
 */

export type RendererLogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface RendererLogEntry {
  readonly level: RendererLogLevel;
  readonly scope: string;
  readonly message: string;
  readonly at: string;
  readonly meta?: unknown;
}

export interface RendererLogger {
  debug(message: string, meta?: unknown): void;
  info(message: string, meta?: unknown): void;
  warn(message: string, meta?: unknown): void;
  error(message: string, meta?: unknown): void;
}

const RING_LIMIT = 200;
const ring: RendererLogEntry[] = [];

function record(level: RendererLogLevel, scope: string, message: string, meta?: unknown): void {
  const entry: RendererLogEntry = {
    level,
    scope,
    message,
    at: new Date().toISOString(),
    ...(meta !== undefined ? { meta } : {}),
  };
  ring.push(entry);
  if (ring.length > RING_LIMIT) {
    ring.splice(0, ring.length - RING_LIMIT);
  }
  const line = `[${scope}] ${message}`;
  if (meta !== undefined) {
    console[level](line, meta);
  } else {
    console[level](line);
  }
}

/** Creates a scoped logger; the scope prefixes every line and ring entry. */
export function createRendererLogger(scope: string): RendererLogger {
  return {
    debug: (message, meta) => record('debug', scope, message, meta),
    info: (message, meta) => record('info', scope, message, meta),
    warn: (message, meta) => record('warn', scope, message, meta),
    error: (message, meta) => record('error', scope, message, meta),
  };
}

/** Default unscoped renderer logger. */
export const rendererLogger: RendererLogger = createRendererLogger('renderer');

/** Most recent log entries, oldest first (diagnostics surfaces). */
export function getRendererLogRing(): readonly RendererLogEntry[] {
  return ring.slice();
}
