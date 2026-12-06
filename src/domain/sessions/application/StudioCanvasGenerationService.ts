import type { CanvasSessionService } from './CanvasSessionService.js';
import type {
  DesignGenerationService,
  DesignStreamDeltaEvent,
} from '../../surface/design/DesignGenerationService.js';
import {
  STUDIO_CANVAS_DOCUMENT_MAX_CHARS,
  STUDIO_CANVAS_PROMPT_MAX_CHARS,
} from '../../../contracts/design/StudioCanvasContract.js';
import {
  projectStudioCanvasDocument,
  type StudioCanvasDocument,
} from './StudioCanvasDocumentProjection.js';

export type StudioCanvasGenerationErrorCode =
  | 'invalid-prompt'
  | 'generation-failed'
  | 'document-unavailable'
  | 'document-too-large';

/** A named failure from the Studio generation door. */
export class StudioCanvasGenerationError extends Error {
  public constructor(
    public readonly code: StudioCanvasGenerationErrorCode,
    message: string,
    options?: { readonly cause?: unknown },
  ) {
    super(message, options);
    this.name = 'StudioCanvasGenerationError';
  }
}

export interface StudioCanvasGenerationInput {
  readonly sessionId: string;
  readonly prompt: string;
  readonly model?: string;
  readonly onStreamDelta?: (event: DesignStreamDeltaEvent) => void;
}

/** The backend operation the Studio generation door exposes. */
export interface StudioCanvasGenerationPort {
  generate(input: StudioCanvasGenerationInput): Promise<StudioCanvasDocument>;
}

/**
 * Generates one design attempt and returns the same projection a read would.
 *
 * The design service is required to be strict: this door never accepts a
 * synthesized template as the operator's document. After the attempt is
 * persisted, the answer is read back through the single projection, so the
 * caller receives exactly the bytes every other surface sees.
 */
export function createStudioCanvasGenerationService(
  sessions: Pick<CanvasSessionService, 'find'>,
  generation: Pick<DesignGenerationService, 'generate'>,
): StudioCanvasGenerationPort {
  return {
    async generate(input: StudioCanvasGenerationInput): Promise<StudioCanvasDocument> {
      const prompt = input.prompt.trim();
      if (prompt.length === 0) {
        throw new StudioCanvasGenerationError('invalid-prompt', 'A design brief is required.');
      }
      if (prompt.length > STUDIO_CANVAS_PROMPT_MAX_CHARS) {
        throw new StudioCanvasGenerationError(
          'invalid-prompt',
          `The design brief exceeds ${STUDIO_CANVAS_PROMPT_MAX_CHARS} characters.`,
        );
      }

      try {
        await generation.generate({
          prompt,
          sessionId: input.sessionId,
          live: false,
          ...(input.model ? { model: input.model } : {}),
          ...(input.onStreamDelta ? { onStreamDelta: input.onStreamDelta } : {}),
        });
      } catch (error: unknown) {
        throw new StudioCanvasGenerationError(
          'generation-failed',
          error instanceof Error ? error.message : String(error),
          { cause: error },
        );
      }

      const session = sessions.find(input.sessionId);
      const document = session ? projectStudioCanvasDocument(session) : null;
      if (!document) {
        throw new StudioCanvasGenerationError(
          'document-unavailable',
          'The generated attempt carries no HTML document.',
        );
      }
      if (document.content.length > STUDIO_CANVAS_DOCUMENT_MAX_CHARS) {
        throw new StudioCanvasGenerationError(
          'document-too-large',
          `The generated document exceeds ${STUDIO_CANVAS_DOCUMENT_MAX_CHARS} characters.`,
        );
      }
      return document;
    },
  };
}
