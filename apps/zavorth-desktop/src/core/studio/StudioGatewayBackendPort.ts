import type { GatewayClient } from '@zavorth/gateway-client-core';
import type {
  StudioBackendPort,
  StudioDocumentGenerateInput,
  StudioDocumentWriteInput,
} from './StudioBackendPort';
import {
  STUDIO_DOCUMENT_MAX_CONTENT_LENGTH,
  StudioBackendError,
  asStudioBackendError,
  type StudioDocument,
} from './StudioDocumentContracts';

export type StudioGatewayClient = Pick<
  GatewayClient,
  'readCanvasDocument' | 'writeCanvasDocument' | 'generateCanvasDocument'
>;

/**
 * The JSON-RPC control-socket adapter for the Studio document.
 *
 * Every answer is validated here, at the boundary. A malformed, mismatched, or
 * oversized answer never reaches the store.
 */
export class StudioGatewayBackendPort implements StudioBackendPort {
  public constructor(private readonly client: StudioGatewayClient | null) {}

  public async readDocument(sessionId: string): Promise<StudioDocument | null> {
    const client = this.requireClient();
    const read = client.readCanvasDocument;
    if (typeof read !== 'function') {
      throw new StudioBackendError(
        'methods-unavailable',
        'The Gateway does not expose canvas.document.read.',
      );
    }

    try {
      const payload = await read.call(client, { sessionId });
      const document = decodeStudioDocumentEnvelope(payload);
      assertDocumentSession(document, sessionId);
      return document;
    } catch (error: unknown) {
      throw asStudioBackendError(error);
    }
  }

  public async writeDocument(input: StudioDocumentWriteInput): Promise<StudioDocument> {
    const client = this.requireClient();
    const write = client.writeCanvasDocument;
    if (typeof write !== 'function') {
      throw new StudioBackendError(
        'methods-unavailable',
        'The Gateway does not expose canvas.document.write.',
      );
    }

    try {
      const payload = await write.call(client, {
        sessionId: input.sessionId,
        content: input.html,
        language: 'html',
      });
      const document = decodeStudioDocumentEnvelope(payload);
      if (!document) {
        throw invalidResponse('The write answer carries no document.');
      }
      assertDocumentSession(document, input.sessionId);
      return document;
    } catch (error: unknown) {
      if (error instanceof StudioBackendError) throw error;
      throw new StudioBackendError(
        'write-rejected',
        error instanceof Error ? error.message : String(error),
        { cause: error },
      );
    }
  }

  public async generateDocument(input: StudioDocumentGenerateInput): Promise<StudioDocument> {
    const client = this.requireClient();
    const generate = client.generateCanvasDocument;
    if (typeof generate !== 'function') {
      throw new StudioBackendError(
        'methods-unavailable',
        'The Gateway does not expose canvas.document.generate.',
      );
    }

    try {
      const payload = await generate.call(client, {
        sessionId: input.sessionId,
        prompt: input.prompt,
      });
      const document = decodeStudioDocumentEnvelope(payload);
      if (!document) {
        throw invalidResponse('The generation answer carries no document.');
      }
      assertDocumentSession(document, input.sessionId);
      return document;
    } catch (error: unknown) {
      if (error instanceof StudioBackendError) throw error;
      throw new StudioBackendError(
        'generation-rejected',
        error instanceof Error ? error.message : String(error),
        { cause: error },
      );
    }
  }

  private requireClient(): StudioGatewayClient {
    if (!this.client) {
      throw new StudioBackendError(
        'gateway-unavailable',
        'The Gateway client is not connected.',
      );
    }
    return this.client;
  }
}

export function decodeStudioDocumentEnvelope(payload: unknown): StudioDocument | null {
  if (!isRecord(payload) || !('document' in payload)) {
    throw invalidResponse('The document answer is not an object carrying a document field.');
  }
  if (payload.document === null) {
    return null;
  }
  return decodeStudioDocument(payload.document);
}

function decodeStudioDocument(value: unknown): StudioDocument {
  if (!isRecord(value)) {
    throw invalidResponse('The document answer is not an object.');
  }

  const sessionId = readRequiredString(value, 'sessionId', 256);
  const attemptId = readRequiredString(value, 'attemptId', 256);
  const fileName = readRequiredString(value, 'fileName', 255);
  if (/[\u0000-\u001f\u007f]/.test(fileName)) {
    throw invalidResponse('The document file name carries a control character.');
  }
  if (value.mimeType !== 'text/html') {
    throw invalidResponse('The document answer is not an HTML document.');
  }
  if (typeof value.content !== 'string') {
    throw invalidResponse('The document answer carries no content string.');
  }
  if (value.content.length > STUDIO_DOCUMENT_MAX_CONTENT_LENGTH) {
    throw invalidResponse('The document answer exceeds the Studio content bound.');
  }
  if (typeof value.updatedAt !== 'string' || !Number.isFinite(Date.parse(value.updatedAt))) {
    throw invalidResponse('The document answer carries an invalid timestamp.');
  }

  return Object.freeze({
    sessionId,
    attemptId,
    fileName,
    contentType: 'text/html',
    html: value.content,
    updatedAt: value.updatedAt,
  });
}

function readRequiredString(
  record: Record<string, unknown>,
  key: string,
  maxLength: number,
): string {
  const value = record[key];
  if (typeof value !== 'string' || value.length === 0 || value.length > maxLength) {
    throw invalidResponse(`The document answer carries an invalid ${key}.`);
  }
  return value;
}

function assertDocumentSession(document: StudioDocument | null, sessionId: string): void {
  if (document && document.sessionId !== sessionId) {
    throw invalidResponse('The document answer belongs to a different session.');
  }
}

function invalidResponse(message: string): StudioBackendError {
  return new StudioBackendError('invalid-response', message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
