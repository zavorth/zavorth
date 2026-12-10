/**
 * CanvasGenerationStreamConsumer — pure SSE consumption helper for the
 * governed 'generate-stream' canvas workspace action (D4).
 *
 * The route answers with an event-stream body: each event is a single
 * `data: <CanvasGenerationStreamEvent JSON>` line followed by a blank
 * line. This module walks ANY Response-like body exposing a web-standard
 * `getReader()` (browser fetch, undici, or a hand-rolled test double),
 * decodes UTF-8 chunk boundaries incrementally and dispatches parsed
 * events to plain handlers — zero React, zero DOM, fully unit-testable
 * in the node jest environment.
 *
 * Robustness contract: malformed JSON lines are skipped, unknown event
 * types are ignored, a missing/null body resolves WITHOUT emitting any
 * event, and transport errors propagate to the caller (the streaming
 * hook catches them and maps them onto the error state).
 */

import type { CanvasDocument } from '../../../../domain/surface/canvas/domain/CanvasNodeSchemas.js';
import { logger } from '../../../../logger.js';

/** Events emitted by the /api/web/canvas/workspace 'generate-stream' action. */
export type CanvasGenerationStreamEvent =
  | { type: 'chunk'; text: string }
  | { type: 'done'; document: CanvasDocument | null }
  | { type: 'error'; message: string };

/** Handler set invoked as parsed events arrive. All handlers are optional. */
export interface CanvasGenerationStreamHandlers {
  /** Progressive text fragment — feed it to the incremental document assembler. */
  onChunk?: (text: string) => void;
  /** Terminal success; `document` may be null when the stream produced nothing. */
  onDone?: (document: CanvasDocument | null) => void;
  /** Terminal failure with the route-reported human-readable message. */
  onError?: (message: string) => void;
}

/** Minimal reader shape consumed by the loop (web ReadableStream reader compatible). */
export interface CanvasGenerationStreamReaderLike {
  read(): Promise<{ done: boolean; value?: Uint8Array | string }>;
  releaseLock?(): void;
}

/** Minimal Response-like consumed by `consumeCanvasGenerationStream`. */
export interface CanvasGenerationStreamResponseLike {
  readonly body?: {
    getReader(): CanvasGenerationStreamReaderLike;
  } | null;
}

const SSE_DATA_PREFIX = 'data:';

const utf8Decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;

/** Decodes a stream fragment, preserving multi-byte sequences across chunk borders. */
function decodeChunkValue(value: Uint8Array | string): string {
  if (typeof value === 'string') return value;
  if (utf8Decoder) return utf8Decoder.decode(value, { stream: true });
  // Byte-preserving fallback for environments without TextDecoder.
  let decoded = '';
  for (const byte of value) decoded += String.fromCharCode(byte);
  return decoded;
}

/** Structural guard for the done-event payload (route bytes are untrusted). */
function isCanvasDocumentLike(value: unknown): value is CanvasDocument {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return typeof record.canvasId === 'string' && Array.isArray(record.nodes);
}

/**
 * Parses one SSE line and dispatches it. Never throws: malformed JSON,
 * blank terminators, comments and foreign lines are silently skipped.
 */
function dispatchSseLine(line: string, handlers: CanvasGenerationStreamHandlers): void {
  if (line.length === 0) return; // event terminator
  if (line.startsWith(':')) return; // SSE comment / heartbeat
  if (!line.startsWith(SSE_DATA_PREFIX)) return; // foreign line — ignore
  let payload = line.slice(SSE_DATA_PREFIX.length);
  if (payload.startsWith(' ')) payload = payload.slice(1);
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    return; // malformed line — skip
  }
  if (!parsed || typeof parsed !== 'object') return;
  const event = parsed as Record<string, unknown>;
  if (event.type === 'chunk' && typeof event.text === 'string') {
    handlers.onChunk?.(event.text);
    return;
  }
  if (event.type === 'done') {
    handlers.onDone?.(isCanvasDocumentLike(event.document) ? event.document : null);
    return;
  }
  if (event.type === 'error') {
    const message =
      typeof event.message === 'string' && event.message.length > 0
        ? event.message
        : 'Canvas generation stream failed.';
    handlers.onError?.(message);
    return;
  }
  // Unknown event types are ignored (forward compatibility).
}

/**
 * Consumes a generate-stream Response-like to completion, dispatching each
 * parsed event to the matching handler in arrival order. Resolves when
 * the body ends; a missing/null/unusable body resolves without events.
 */
export async function consumeCanvasGenerationStream(
  response: CanvasGenerationStreamResponseLike,
  handlers: CanvasGenerationStreamHandlers = {},
): Promise<void> {
  const body = response && typeof response === 'object' ? response.body : null;
  if (!body || typeof body.getReader !== 'function') {
    // Missing or unusable body: nothing to consume — resolve with no events.
    return;
  }
  const reader = body.getReader();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value === undefined) continue;
      buffer += decodeChunkValue(value);
      let newlineAt = buffer.indexOf('\n');
      while (newlineAt !== -1) {
        const line = buffer.slice(0, newlineAt).replace(/\r$/, '');
        buffer = buffer.slice(newlineAt + 1);
        dispatchSseLine(line, handlers);
        newlineAt = buffer.indexOf('\n');
      }
    }
    // Natural end: consume any trailing line not terminated by '\n'.
    if (buffer.length > 0) dispatchSseLine(buffer.replace(/\r$/, ''), handlers);
  } finally {
    try {
      reader.releaseLock?.();
    } catch (error) { logger.debug('A pending read can make releaseLock throw; the stream is gone anyway.', error); }
  }
}
