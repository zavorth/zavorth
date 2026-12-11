/**
 * Client logger — the single console sink for ai-gateway browser code.
 *
 * Browser-safe by construction: no Node imports, no `process.env`, so it is
 * safe to import from any Client Component or hook in the client module
 * graph. Server code uses `@/shared/utils/logger` instead; this module is
 * the client-side counterpart and the only place allowed to touch the
 * console directly. A bounded ring buffer keeps recent entries for
 * diagnostics surfaces.
 */

export type ClientLogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface ClientLogEntry {
  readonly level: ClientLogLevel;
  readonly scope: string;
  readonly message: string;
  readonly at: string;
  readonly meta?: unknown;
}

export interface ClientLogger {
  debug(message: string, meta?: unknown): void;
  info(message: string, meta?: unknown): void;
  warn(message: string, meta?: unknown): void;
  error(message: string, meta?: unknown): void;
}

const RING_LIMIT = 200;
const ring: ClientLogEntry[] = [];

type ConsoleLike = Partial<Record<ClientLogLevel, (...args: unknown[]) => void>>;

function record(level: ClientLogLevel, scope: string, message: string, meta?: unknown): void {
  const entry: ClientLogEntry = {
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
  const sink = (globalThis as { console?: ConsoleLike }).console;
  const emit = sink?.[level];
  if (typeof emit !== 'function') return;
  const line = scope === 'client' ? message : `[${scope}] ${message}`;
  if (meta !== undefined) {
    emit.call(sink, line, meta);
  } else {
    emit.call(sink, line);
  }
}

/** Creates a scoped client logger; the scope prefixes every line and ring entry. */
export function createClientLogger(scope: string): ClientLogger {
  return {
    debug: (message, meta) => record('debug', scope, message, meta),
    info: (message, meta) => record('info', scope, message, meta),
    warn: (message, meta) => record('warn', scope, message, meta),
    error: (message, meta) => record('error', scope, message, meta),
  };
}

/** Default unscoped client logger. */
export const clientLogger: ClientLogger = createClientLogger('client');

/** Most recent client log entries, oldest first (diagnostics surfaces). */
export function getClientLogRing(): readonly ClientLogEntry[] {
  return ring.slice();
}
