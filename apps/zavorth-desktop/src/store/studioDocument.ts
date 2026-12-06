import { atom } from 'nanostores';
import { getRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';
import type {
  StudioBackendPort,
  StudioDocumentGenerateInput,
  StudioDocumentWriteInput,
} from '@/core/studio/StudioBackendPort';
import {
  asStudioBackendError,
  StudioBackendError,
  type StudioDocument,
  type StudioDocumentState,
} from '@/core/studio/StudioDocumentContracts';
import { StudioGatewayBackendPort } from '@/core/studio/StudioGatewayBackendPort';

/** The active session's Studio document, in exactly one truthful state. */
export const $studioDocument = atom<StudioDocumentState>({ status: 'idle' });

export type StudioGenerationState =
  | { readonly status: 'idle' }
  | { readonly status: 'running'; readonly sessionId: string }
  | {
      readonly status: 'error';
      readonly sessionId: string;
      readonly error: StudioBackendError;
    };

/** Live incremental HTML chunk stream state while the Gateway LLM is generating. */
export type StudioStreamState =
  | { readonly status: 'idle' }
  | {
      readonly status: 'streaming';
      readonly sessionId: string;
      readonly accumulatedHtml: string;
      readonly chunkIndex: number;
    };

export const $studioStream = atom<StudioStreamState>({ status: 'idle' });

export function applyStudioStreamChunk(input: {
  readonly sessionId: string;
  readonly accumulated: string;
  readonly chunkIndex: number;
  readonly done: boolean;
}): void {
  if (!input.sessionId) return;
  if (input.done) {
    const current = $studioStream.get();
    if (current.status === 'streaming' && current.sessionId === input.sessionId) {
      $studioStream.set({
        status: 'streaming',
        sessionId: input.sessionId,
        accumulatedHtml: input.accumulated,
        chunkIndex: input.chunkIndex,
      });
    }
    return;
  }
  $studioStream.set({
    status: 'streaming',
    sessionId: input.sessionId,
    accumulatedHtml: input.accumulated,
    chunkIndex: input.chunkIndex,
  });
}

export function resetStudioStream(): void {
  $studioStream.set({ status: 'idle' });
}

/** The one generation request in flight, if any. */
export const $studioGeneration = atom<StudioGenerationState>({ status: 'idle' });

let loadGeneration = 0;
let generationRun = 0;
let activeSessionId: string | null = null;

export function createStudioBackendPort(): StudioBackendPort {
  return new StudioGatewayBackendPort(getRendererGatewayClient());
}

/**
 * Loads one session's saved document. A stale answer from a previous session
 * is discarded, so quickly switching sessions cannot show the wrong document.
 */
export async function loadStudioDocument(
  sessionId: string,
  port: StudioBackendPort = createStudioBackendPort(),
): Promise<void> {
  const generation = ++loadGeneration;
  activeSessionId = sessionId || null;
  if (!sessionId) {
    $studioDocument.set({ status: 'idle' });
    return;
  }

  $studioDocument.set({ status: 'loading', sessionId });
  try {
    const document = await port.readDocument(sessionId);
    if (generation !== loadGeneration) return;
    $studioStream.set({ status: 'idle' });
    $studioDocument.set(
      document ? { status: 'ready', document, origin: 'saved' } : { status: 'empty', sessionId },
    );
  } catch (error: unknown) {
    if (generation !== loadGeneration) return;
    $studioDocument.set({ status: 'error', sessionId, error: asStudioBackendError(error) });
  }
}

/**
 * Persists one edit and updates the ready document with the exact bytes the
 * backend returned. A failed write leaves the last known document untouched.
 */
export async function saveStudioDocument(
  input: StudioDocumentWriteInput,
  port: StudioBackendPort = createStudioBackendPort(),
): Promise<StudioDocument> {
  const document = await port.writeDocument(input);
  const current = $studioDocument.get();
  if (current.status === 'ready' && current.document.sessionId === document.sessionId) {
    $studioDocument.set({ status: 'ready', document });
  }
  return document;
}

/**
 * Generates one attempt and adopts exactly the document the backend projects.
 *
 * The request is single-flight. A superseded run (the operator switched
 * sessions while the model was working) resolves to null and never overwrites
 * the document that belongs to the new session. A failure is kept in the
 * generation atom and rethrown, so the caller can report it without guessing.
 */
export async function generateStudioDocument(
  input: StudioDocumentGenerateInput,
  port: StudioBackendPort = createStudioBackendPort(),
): Promise<StudioDocument | null> {
  const prompt = input.prompt.trim();
  if (!input.sessionId || !prompt) {
    throw new StudioBackendError('request-failed', 'A session and a design brief are required.');
  }
  if ($studioGeneration.get().status === 'running') {
    throw new StudioBackendError('generation-in-flight', 'A generation is already running.');
  }

  const run = ++generationRun;
  $studioGeneration.set({ status: 'running', sessionId: input.sessionId });
  try {
    const document = await port.generateDocument({ sessionId: input.sessionId, prompt });
    if (run !== generationRun) return null;
    $studioGeneration.set({ status: 'idle' });
    if (activeSessionId !== input.sessionId) return null;
    $studioStream.set({ status: 'idle' });
    $studioDocument.set({ status: 'ready', document, origin: 'generated' });
    return document;
  } catch (error: unknown) {
    if (run !== generationRun) return null;
    $studioGeneration.set({
      status: 'error',
      sessionId: input.sessionId,
      error: asStudioBackendError(error),
    });
    throw error;
  }
}

/** Clears the state and invalidates any in-flight load or generation. */
export function resetStudioDocument(): void {
  loadGeneration += 1;
  generationRun += 1;
  $studioGeneration.set({ status: 'idle' });
  $studioDocument.set({ status: 'idle' });
}
