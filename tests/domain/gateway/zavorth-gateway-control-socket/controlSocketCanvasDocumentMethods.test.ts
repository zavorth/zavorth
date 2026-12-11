/**
 * The Studio canvas-document family of control-socket methods. Reading is
 * side-effect free, writing persists through the canvas session service, and
 * generation asks the strict design service for one attempt; all three fail
 * closed with typed errors instead of inventing a document.
 */

import { handleGatewayControlSocketMessage } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketDispatch.js';
import { GATEWAY_CONTROL_SOCKET_METHODS } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketProtocol.js';

interface SentError {
  code: string;
  message: string;
}

function buildHarness(deps: Record<string, unknown>) {
  const responses: Array<{ requestId: string | null; payload: Record<string, unknown> }> = [];
  const errors: Array<{ requestId: string | null } & SentError> = [];

  return {
    errors,
    responses,
    async handle(method: string, params: Record<string, unknown> = {}): Promise<void> {
      await handleGatewayControlSocketMessage({
        rawMessage: JSON.stringify({ id: 'req-1', method, params }),
        state: { sessionId: 'session-1' } as never,
        deps: deps as never,
        activateSession: async () => {},
        sendResponse: (requestId, payload) => {
          responses.push({ requestId, payload });
        },
        sendError: (requestId, code, message) => {
          errors.push({ requestId, code, message });
        },
      });
    },
  };
}

const DOCUMENT = {
  sessionId: 'session-1',
  attemptId: 'attempt-1',
  fileName: 'index.html',
  mimeType: 'text/html',
  content: '<html lang="en"></html>',
  updatedAt: '2026-11-30T12:00:00.000Z',
};

describe('the Studio canvas document socket methods', () => {
  it('declares every document door beside the design family', () => {
    expect(GATEWAY_CONTROL_SOCKET_METHODS).toContain('canvas.document.read');
    expect(GATEWAY_CONTROL_SOCKET_METHODS).toContain('canvas.document.write');
    expect(GATEWAY_CONTROL_SOCKET_METHODS).toContain('canvas.document.generate');
  });

  it('answers the projected document from the read dep', async () => {
    const harness = buildHarness({ readCanvasDocument: async () => ({ document: DOCUMENT }) });

    await harness.handle('canvas.document.read', { sessionId: 'session-1' });

    expect(harness.errors).toEqual([]);
    expect(harness.responses).toEqual([
      { requestId: 'req-1', payload: { document: DOCUMENT } },
    ]);
  });

  it('answers null when the session has no saved document', async () => {
    const harness = buildHarness({ readCanvasDocument: async () => ({ document: null }) });

    await harness.handle('canvas.document.read', { sessionId: 'session-empty' });

    expect(harness.errors).toEqual([]);
    expect(harness.responses[0]?.payload).toEqual({ document: null });
  });

  it('refuses a read without a valid session id', async () => {
    const harness = buildHarness({});

    await harness.handle('canvas.document.read', {});
    await harness.handle('canvas.document.read', { sessionId: 'x'.repeat(257) });
    await harness.handle('canvas.document.read', { sessionId: 42 });

    expect(harness.responses).toEqual([]);
    expect(harness.errors).toHaveLength(3);
    expect(harness.errors.every((entry) => entry.code === 'invalid_params')).toBe(true);
  });

  it('refuses a missing dependency with a typed error', async () => {
    const harness = buildHarness({});

    await harness.handle('canvas.document.read', { sessionId: 'session-1' });
    await harness.handle('canvas.document.write', {
      sessionId: 'session-1',
      content: '<html></html>',
    });
    await harness.handle('canvas.document.generate', {
      sessionId: 'session-1',
      prompt: 'Build a dashboard',
    });

    expect(harness.responses).toEqual([]);
    expect(harness.errors.map((entry) => entry.code))
      .toEqual([
        'canvas_document_unavailable',
        'canvas_document_unavailable',
        'canvas_generation_unavailable',
      ]);
  });

  it('passes the exact write input and returns the persisted projection', async () => {
    let received: unknown = null;
    const harness = buildHarness({
      writeCanvasDocument: async (input: unknown) => {
        received = input;
        return { document: DOCUMENT };
      },
    });

    await harness.handle('canvas.document.write', {
      sessionId: 'session-1',
      content: '<html lang="en"></html>',
    });

    expect(harness.errors).toEqual([]);
    expect(received).toEqual({
      sessionId: 'session-1',
      content: '<html lang="en"></html>',
      language: 'html',
    });
    expect(harness.responses[0]?.payload).toEqual({ document: DOCUMENT });
  });

  it('refuses empty, oversized, and non-HTML writes before the dep runs', async () => {
    const harness = buildHarness({
      writeCanvasDocument: async () => ({ document: DOCUMENT }),
    });

    await harness.handle('canvas.document.write', { sessionId: 'session-1', content: '   ' });
    await harness.handle('canvas.document.write', {
      sessionId: 'session-1',
      content: 'x'.repeat(2_000_001),
    });
    await harness.handle('canvas.document.write', {
      sessionId: 'session-1',
      content: '<html></html>',
      language: 'javascript',
    });
    await harness.handle('canvas.document.write', {
      sessionId: 'session-1',
      content: '<html></html>',
      language: 42,
    });

    expect(harness.responses).toEqual([]);
    expect(harness.errors).toHaveLength(4);
    expect(harness.errors.every((entry) => entry.code === 'invalid_params')).toBe(true);
  });
});

describe('the Studio canvas generation socket method', () => {
  it('passes the trimmed brief and model to the generation dep', async () => {
    let received: unknown = null;
    const harness = buildHarness({
      generateCanvasDocument: async (input: unknown) => {
        received = input;
        return { document: DOCUMENT };
      },
    });

    await harness.handle('canvas.document.generate', {
      sessionId: 'session-1',
      prompt: '  Build an operations dashboard  ',
      model: '  moonshotai/kimi-k3.1-pro  ',
    });

    expect(harness.errors).toEqual([]);
    expect(received).toEqual({
      sessionId: 'session-1',
      prompt: 'Build an operations dashboard',
      model: 'moonshotai/kimi-k3.1-pro',
      // Streaming deltas are forwarded to the socket as they arrive.
      onStreamDelta: expect.any(Function),
    });
    expect(harness.responses[0]?.payload).toEqual({ document: DOCUMENT });
  });

  it('omits an empty model instead of sending a blank name', async () => {
    let received: unknown = null;
    const harness = buildHarness({
      generateCanvasDocument: async (input: unknown) => {
        received = input;
        return { document: DOCUMENT };
      },
    });

    await harness.handle('canvas.document.generate', {
      sessionId: 'session-1',
      prompt: 'Build an operations dashboard',
      model: '   ',
    });

    expect(received).toEqual({
      sessionId: 'session-1',
      prompt: 'Build an operations dashboard',
      onStreamDelta: expect.any(Function),
    });
  });

  it('refuses blank, oversized, and malformed briefs before the dep runs', async () => {
    const harness = buildHarness({
      generateCanvasDocument: async () => ({ document: DOCUMENT }),
    });

    await harness.handle('canvas.document.generate', { sessionId: 'session-1', prompt: '   ' });
    await harness.handle('canvas.document.generate', {
      sessionId: 'session-1',
      prompt: 'x'.repeat(8_001),
    });
    await harness.handle('canvas.document.generate', {
      sessionId: 'session-1',
      prompt: 'Build a dashboard',
      model: 42,
    });
    await harness.handle('canvas.document.generate', {
      sessionId: 'session-1',
      prompt: 'Build a dashboard',
      model: 'x'.repeat(257),
    });
    await harness.handle('canvas.document.generate', { prompt: 'Build a dashboard' });

    expect(harness.responses).toEqual([]);
    expect(harness.errors).toHaveLength(5);
    expect(harness.errors.every((entry) => entry.code === 'invalid_params')).toBe(true);
  });

  it('reports a generation failure with the provider message', async () => {
    const harness = buildHarness({
      generateCanvasDocument: async () => {
        throw new Error('Design generation failed: upstream 503');
      },
    });

    await harness.handle('canvas.document.generate', {
      sessionId: 'session-1',
      prompt: 'Build a dashboard',
    });

    expect(harness.responses).toEqual([]);
    expect(harness.errors).toEqual([{
      requestId: 'req-1',
      code: 'request_failed',
      message: 'Design generation failed: upstream 503',
    }]);
  });
});
