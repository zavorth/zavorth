import { describe, expect, it, vi } from 'vitest';
import {
  StudioGatewayBackendPort,
  decodeStudioDocumentEnvelope,
} from '../src/core/studio/StudioGatewayBackendPort';

const DOCUMENT = {
  sessionId: 'session-1',
  attemptId: 'attempt-1',
  fileName: 'index.html',
  mimeType: 'text/html',
  content: '<html lang="en"><body><h1>Saved</h1></body></html>',
  updatedAt: '2026-11-30T12:00:00.000Z',
};

function createClient() {
  return {
    readCanvasDocument: vi.fn(async () => ({ document: DOCUMENT })),
    writeCanvasDocument: vi.fn(async () => ({ document: DOCUMENT })),
    generateCanvasDocument: vi.fn(async () => ({ document: DOCUMENT })),
  };
}

describe('StudioGatewayBackendPort', () => {
  it('decodes the projected document and keeps the wire fields', () => {
    const decoded = decodeStudioDocumentEnvelope({ document: DOCUMENT });

    expect(decoded).toEqual({
      sessionId: 'session-1',
      attemptId: 'attempt-1',
      fileName: 'index.html',
      contentType: 'text/html',
      html: DOCUMENT.content,
      updatedAt: DOCUMENT.updatedAt,
    });
  });

  it('maps a null document to no saved document', () => {
    expect(decodeStudioDocumentEnvelope({ document: null })).toBeNull();
  });

  it('reads through the control-socket client exactly once', async () => {
    const client = createClient();
    const port = new StudioGatewayBackendPort(client);

    const document = await port.readDocument('session-1');

    expect(document?.html).toBe(DOCUMENT.content);
    expect(client.readCanvasDocument).toHaveBeenCalledWith({ sessionId: 'session-1' });
    expect(client.writeCanvasDocument).not.toHaveBeenCalled();
  });

  it('names a disconnected gateway and a daemon without the methods', async () => {
    await expect(new StudioGatewayBackendPort(null).readDocument('session-1'))
      .rejects.toMatchObject({ code: 'gateway-unavailable' });

    await expect(new StudioGatewayBackendPort({}).readDocument('session-1'))
      .rejects.toMatchObject({ code: 'methods-unavailable' });

    await expect(new StudioGatewayBackendPort({}).writeDocument({
      sessionId: 'session-1',
      html: '<html></html>',
    })).rejects.toMatchObject({ code: 'methods-unavailable' });

    await expect(new StudioGatewayBackendPort({}).generateDocument({
      sessionId: 'session-1',
      prompt: 'Build a dashboard',
    })).rejects.toMatchObject({ code: 'methods-unavailable' });
  });

  it('rejects an answer owned by another session', async () => {
    const client = createClient();
    const port = new StudioGatewayBackendPort(client);

    await expect(port.readDocument('session-other'))
      .rejects.toMatchObject({ code: 'invalid-response' });
  });

  it('rejects malformed, non-HTML, oversized, and undated documents', () => {
    const base = { document: DOCUMENT };

    expect(() => decodeStudioDocumentEnvelope({ ...base, document: { ...DOCUMENT, attemptId: '' } }))
      .toThrow(/attemptId/);
    expect(() => decodeStudioDocumentEnvelope({ ...base, document: { ...DOCUMENT, mimeType: 'text/javascript' } }))
      .toThrow(/HTML/);
    expect(() => decodeStudioDocumentEnvelope({
      ...base,
      document: { ...DOCUMENT, content: 'x'.repeat(2_000_001) },
    })).toThrow(/bound/);
    expect(() => decodeStudioDocumentEnvelope({ ...base, document: { ...DOCUMENT, updatedAt: 'not-a-date' } }))
      .toThrow(/timestamp/);
    expect(() => decodeStudioDocumentEnvelope({}))
      .toThrow(/document field/);
  });

  it('writes HTML through the control socket and returns the persisted document', async () => {
    const client = createClient();
    const port = new StudioGatewayBackendPort(client);

    const document = await port.writeDocument({
      sessionId: 'session-1',
      html: DOCUMENT.content,
    });

    expect(document.attemptId).toBe('attempt-1');
    expect(client.writeCanvasDocument).toHaveBeenCalledWith({
      sessionId: 'session-1',
      content: DOCUMENT.content,
      language: 'html',
    });
  });

  it('names a rejected write instead of reporting a save', async () => {
    const client = {
      ...createClient(),
      writeCanvasDocument: vi.fn(async () => {
        throw new Error('The canvas session has no saved document to update.');
      }),
    };
    const port = new StudioGatewayBackendPort(client);

    await expect(port.writeDocument({ sessionId: 'session-1', html: '<html></html>' }))
      .rejects.toMatchObject({
        code: 'write-rejected',
        message: 'The canvas session has no saved document to update.',
      });
  });

  it('generates through the control socket and returns the persisted document', async () => {
    const client = createClient();
    const port = new StudioGatewayBackendPort(client);

    const document = await port.generateDocument({
      sessionId: 'session-1',
      prompt: 'Build an operations dashboard',
    });

    expect(document.attemptId).toBe('attempt-1');
    expect(client.generateCanvasDocument).toHaveBeenCalledWith({
      sessionId: 'session-1',
      prompt: 'Build an operations dashboard',
    });
    expect(client.writeCanvasDocument).not.toHaveBeenCalled();
  });

  it('names a rejected generation instead of reporting a document', async () => {
    const client = {
      ...createClient(),
      generateCanvasDocument: vi.fn(async () => {
        throw new Error('Design generation failed: upstream 503');
      }),
    };
    const port = new StudioGatewayBackendPort(client);

    await expect(port.generateDocument({
      sessionId: 'session-1',
      prompt: 'Build a dashboard',
    })).rejects.toMatchObject({
      code: 'generation-rejected',
      message: 'Design generation failed: upstream 503',
    });
  });

  it('rejects a generated document owned by another session', async () => {
    const client = {
      ...createClient(),
      generateCanvasDocument: vi.fn(async () => ({
        document: { ...DOCUMENT, sessionId: 'session-other' },
      })),
    };
    const port = new StudioGatewayBackendPort(client);

    await expect(port.generateDocument({
      sessionId: 'session-1',
      prompt: 'Build a dashboard',
    })).rejects.toMatchObject({ code: 'invalid-response' });
  });
});
