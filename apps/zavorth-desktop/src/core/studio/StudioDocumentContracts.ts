/** The maximum HTML length the Studio audit and the Gateway write accept. */
export const STUDIO_DOCUMENT_MAX_CONTENT_LENGTH = 2_000_000;

/** A saved HTML document owned by one canvas session attempt. */
export interface StudioDocument {
  readonly sessionId: string;
  readonly attemptId: string;
  readonly fileName: string;
  readonly contentType: 'text/html';
  readonly html: string;
  readonly updatedAt: string;
}

export type StudioBackendErrorCode =
  | 'gateway-unavailable'
  | 'methods-unavailable'
  | 'invalid-response'
  | 'request-failed'
  | 'write-rejected'
  | 'generation-rejected'
  | 'generation-in-flight';

/** A named failure from the Studio backend port. */
export class StudioBackendError extends Error {
  public constructor(
    public readonly code: StudioBackendErrorCode,
    message: string,
    options?: { readonly cause?: unknown },
  ) {
    super(message, options);
    this.name = 'StudioBackendError';
  }
}

export type StudioDocumentOrigin = 'saved' | 'generated';

export type StudioDocumentState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading'; readonly sessionId: string }
  | { readonly status: 'empty'; readonly sessionId: string }
  | {
      readonly status: 'ready';
      readonly document: StudioDocument;
      readonly origin?: StudioDocumentOrigin;
    }
  | {
      readonly status: 'error';
      readonly sessionId: string;
      readonly error: StudioBackendError;
    };

export function asStudioBackendError(error: unknown): StudioBackendError {
  if (error instanceof StudioBackendError) {
    return error;
  }
  return new StudioBackendError(
    'request-failed',
    error instanceof Error ? error.message : String(error),
    { cause: error },
  );
}
