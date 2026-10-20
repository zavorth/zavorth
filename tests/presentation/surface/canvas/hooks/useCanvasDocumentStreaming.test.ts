/**
 * CanvasGenerationStreamConsumer tests — D4: pure SSE consumption for the
 * governed 'generate-stream' canvas workspace action.
 *
 * Test strategy: the jest environment is 'node' (no DOM), and React hook
 * renderers cannot execute effects — so the STREAM PARSING LOGIC is tested
 * directly through the exported pure helper `consumeCanvasGenerationStream`
 * with a scripted reader (plus the real web ReadableStream, available in
 * the node runtime). The helper is React-free and fetch-free: no
 * globalThis overrides are needed and nothing touches the network.
 */

import { describe, expect, it } from '@jest/globals';
import { createElement } from 'react';
import { renderStatic } from '../../../../domain/surface/canvas/presentation/renderHelper.js';
import {
  consumeCanvasGenerationStream,
  type CanvasGenerationStreamHandlers,
  type CanvasGenerationStreamResponseLike,
  type CanvasGenerationStreamReaderLike,
} from '../../../../../src/presentation/surface/canvas/hooks/CanvasGenerationStreamConsumer.js';
import {
  useCanvasDocument,
  type UseCanvasDocumentResult,
} from '../../../../../src/presentation/surface/canvas/hooks/useCanvasDocument.js';

const encoder = new TextEncoder();

function bytes(text: string): Uint8Array {
  return encoder.encode(text);
}

/** Scripted reader emitting the given fragments in order (then done). */
function readerFrom(chunks: ReadonlyArray<string | Uint8Array>): CanvasGenerationStreamReaderLike {
  let index = 0;
  return {
    async read() {
      if (index >= chunks.length) return { done: true } as const;
      const value = chunks[index];
      index += 1;
      return { done: false, value };
    },
  };
}

function responseFromChunks(chunks: ReadonlyArray<string | Uint8Array>): CanvasGenerationStreamResponseLike {
  return { body: { getReader: () => readerFrom(chunks) } };
}

/** Real web ReadableStream body (the exact shape a browser fetch returns). */
function responseFromWebStream(lines: ReadonlyArray<string>): CanvasGenerationStreamResponseLike {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const line of lines) controller.enqueue(bytes(line));
      controller.close();
    },
  });
  return { body: stream };
}

const VALID_DOCUMENT = {
  schemaVersion: '1.0.0',
  canvasId: 'canvas-stream',
  title: 'Streamed canvas',
  nodes: [{ id: 'card-1', type: 'card', title: 'Status', body: 'OK.' }],
};

interface RecordedStream {
  chunks: string[];
  /** Progressive accumulated text after each chunk — the partial-document proxy. */
  partials: string[];
  done: unknown[];
  errors: string[];
}

function recordingHandlers(): { handlers: CanvasGenerationStreamHandlers; recorded: RecordedStream } {
  const recorded: RecordedStream = { chunks: [], partials: [], done: [], errors: [] };
  let assembled = '';
  return {
    recorded,
    handlers: {
      onChunk: (text) => {
        recorded.chunks.push(text);
        assembled += text;
        recorded.partials.push(assembled);
      },
      onDone: (document) => {
        recorded.done.push(document);
      },
      onError: (message) => {
        recorded.errors.push(message);
      },
    },
  };
}

describe('consumeCanvasGenerationStream — progressive chunk / done flow', () => {
  it('streams chunks in order and completes with the done document (mid-line byte splits)', async () => {
    const doneLine = `data: ${JSON.stringify({ type: 'done', document: VALID_DOCUMENT })}\n\n`;
    // Fragment boundaries deliberately cut JSON lines mid-token.
    const response = responseFromChunks([
      bytes('data: {"type":"chunk","tex'),
      bytes('t":"Hello "}\n\nda'),
      bytes(`ta: {"type":"chunk","text":"streamed world"}\n\n`),
      bytes(doneLine.slice(0, 17)),
      bytes(doneLine.slice(17)),
    ]);
    const { handlers, recorded } = recordingHandlers();

    await consumeCanvasGenerationStream(response, handlers);

    expect(recorded.chunks).toEqual(['Hello ', 'streamed world']);
    // Partial document callbacks grow progressively.
    expect(recorded.partials).toEqual(['Hello ', 'Hello streamed world']);
    expect(recorded.done).toEqual([VALID_DOCUMENT]);
    expect(recorded.errors).toEqual([]);
  });

  it('dispatches a trailing done line not terminated by a newline', async () => {
    const response = responseFromChunks([
      bytes(`data: ${JSON.stringify({ type: 'done', document: VALID_DOCUMENT })}`),
    ]);
    const { handlers, recorded } = recordingHandlers();

    await consumeCanvasGenerationStream(response, handlers);

    expect(recorded.done).toEqual([VALID_DOCUMENT]);
    expect(recorded.chunks).toEqual([]);
  });

  it('consumes a real web ReadableStream body', async () => {
    const response = responseFromWebStream([
      'data: {"type":"chunk","text":"alpha"}\n\n',
      'data: {"type":"chunk","text":"beta"}\n\n',
      `data: ${JSON.stringify({ type: 'done', document: VALID_DOCUMENT })}\n\n`,
    ]);
    const { handlers, recorded } = recordingHandlers();

    await consumeCanvasGenerationStream(response, handlers);

    expect(recorded.chunks).toEqual(['alpha', 'beta']);
    expect(recorded.done).toEqual([VALID_DOCUMENT]);
  });

  it('keeps multi-byte UTF-8 sequences intact across byte-chunk splits', async () => {
    // 'ç' = 0xC3 0xA7 — split between its two bytes.
    const response = responseFromChunks([
      bytes('data: {"type":"chunk","text":"a'),
      new Uint8Array([0xc3]),
      new Uint8Array([0xa7]),
      bytes('ão"}\n\n'),
    ]);
    const { handlers, recorded } = recordingHandlers();

    await consumeCanvasGenerationStream(response, handlers);

    expect(recorded.chunks).toEqual(['ação']);
  });

  it('forwards done with a null document when the stream produced nothing', async () => {
    const response = responseFromChunks([bytes('data: {"type":"done","document":null}\n\n')]);
    const { handlers, recorded } = recordingHandlers();

    await consumeCanvasGenerationStream(response, handlers);

    expect(recorded.done).toEqual([null]);
    expect(recorded.errors).toEqual([]);
  });
});

describe('consumeCanvasGenerationStream — error mapping', () => {
  it('maps error events onto the error handler with the route message', async () => {
    const response = responseFromChunks([
      bytes('data: {"type":"chunk","text":"partial"}\n\n'),
      bytes('data: {"type":"error","message":"gateway exploded"}\n\n'),
    ]);
    const { handlers, recorded } = recordingHandlers();

    await consumeCanvasGenerationStream(response, handlers);

    expect(recorded.errors).toEqual(['gateway exploded']);
    expect(recorded.done).toEqual([]);
  });

  it('substitutes a fallback message when the error event carries none', async () => {
    const response = responseFromChunks([bytes('data: {"type":"error"}\n\n')]);
    const { handlers, recorded } = recordingHandlers();

    await consumeCanvasGenerationStream(response, handlers);

    expect(recorded.errors).toEqual(['Canvas generation stream failed.']);
  });
});

describe('consumeCanvasGenerationStream — robustness', () => {
  it('skips malformed JSON lines and keeps consuming subsequent events', async () => {
    const response = responseFromChunks([
      bytes('data: {not valid json\n\n'),
      bytes('data: {"type":"chunk","text":"after garbage"}\n\n'),
      bytes(`data: ${JSON.stringify({ type: 'done', document: VALID_DOCUMENT })}\n\n`),
    ]);
    const { handlers, recorded } = recordingHandlers();

    await consumeCanvasGenerationStream(response, handlers);

    expect(recorded.chunks).toEqual(['after garbage']);
    expect(recorded.done).toEqual([VALID_DOCUMENT]);
  });

  it('ignores comments, foreign lines, non-object payloads and unknown event types', async () => {
    const response = responseFromChunks([
      bytes(': heartbeat\n\n'),
      bytes('event: ping\n\n'),
      bytes('data: 42\n\n'),
      bytes('data: {"type":"mystery","payload":"ignored"}\n\n'),
      bytes('data: {"type":"done","document":null}\n\n'),
    ]);
    const { handlers, recorded } = recordingHandlers();

    await consumeCanvasGenerationStream(response, handlers);

    expect(recorded.chunks).toEqual([]);
    expect(recorded.errors).toEqual([]);
    expect(recorded.done).toEqual([null]);
  });

  it('treats a non-document done payload as null (untrusted route bytes)', async () => {
    const response = responseFromChunks([
      bytes(`data: ${JSON.stringify({ type: 'done', document: { canvasId: 7 } })}\n\n`),
    ]);
    const { handlers, recorded } = recordingHandlers();

    await consumeCanvasGenerationStream(response, handlers);

    expect(recorded.done).toEqual([null]);
  });

  it('tolerates CRLF line endings', async () => {
    const response = responseFromChunks([bytes('data: {"type":"chunk","text":"crlf"}\r\n\r\n')]);
    const { handlers, recorded } = recordingHandlers();

    await consumeCanvasGenerationStream(response, handlers);

    expect(recorded.chunks).toEqual(['crlf']);
  });
});

describe('consumeCanvasGenerationStream — missing body fallback', () => {
  it('resolves without events when the body is null (single-shot fallback path)', async () => {
    const { handlers, recorded } = recordingHandlers();

    await expect(consumeCanvasGenerationStream({ body: null }, handlers)).resolves.toBeUndefined();

    expect(recorded.chunks).toEqual([]);
    expect(recorded.done).toEqual([]);
    expect(recorded.errors).toEqual([]);
  });

  it('resolves without events when the response has no body property at all', async () => {
    const { handlers, recorded } = recordingHandlers();

    await expect(consumeCanvasGenerationStream({}, handlers)).resolves.toBeUndefined();

    expect(recorded.chunks).toEqual([]);
    expect(recorded.done).toEqual([]);
    expect(recorded.errors).toEqual([]);
  });

  it('propagates transport failures to the caller (the hook maps them to error state)', async () => {
    const failingReader: CanvasGenerationStreamReaderLike = {
      async read() {
        throw new Error('socket cut mid-stream');
      },
    };
    const { handlers } = recordingHandlers();

    await expect(
      consumeCanvasGenerationStream({ body: { getReader: () => failingReader } }, handlers),
    ).rejects.toThrow('socket cut mid-stream');
  });
});

describe('useCanvasDocument — generateStreaming surface (SSR probe)', () => {
  it('exposes generateStreaming on the canonical hook contract', () => {
    let captured: UseCanvasDocumentResult | null = null;

    function Probe(): null {
      captured = useCanvasDocument({
        provider: {
          async generateCanvasPayload(): Promise<unknown> {
            return null;
          },
        },
      });
      return null;
    }

    renderStatic(createElement(Probe));

    expect(captured).not.toBeNull();
    const result = captured as unknown as UseCanvasDocumentResult;
    expect(typeof result.generate).toBe('function');
    expect(typeof result.generateStreaming).toBe('function');
    expect(typeof result.setDocument).toBe('function');
    expect(typeof result.reset).toBe('function');
  });
});
