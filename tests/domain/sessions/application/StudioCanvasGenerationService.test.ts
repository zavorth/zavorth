/**
 * The Studio generation door. It asks the strict design service for one
 * attempt, then answers with the same projection every other canvas reader
 * sees. A failed or empty generation never becomes a document.
 */

import { CanvasSessionService, isSeededCanvasAttempt } from '../../../../src/domain/sessions/application/CanvasSessionService.js';
import { createStudioCanvasGenerationService } from '../../../../src/domain/sessions/application/StudioCanvasGenerationService.js';
import { projectStudioCanvasDocument } from '../../../../src/domain/sessions/application/StudioCanvasDocumentProjection.js';
import { STUDIO_CANVAS_DOCUMENT_MAX_CHARS } from '../../../../src/contracts/design/StudioCanvasContract.js';
import type { CanvasPreviewServer } from '../../../../src/domain/surface/application/CanvasPreviewServer.js';
import type { GlassBoxTraceService } from '../../../../src/domain/observability/application/GlassBoxTraceService.js';
import type { DesignGenerateInput } from '../../../../src/domain/surface/design/DesignGenerationService.js';

function asPartial<T>(input: unknown): T {
  return input as T;
}

function createSessions(): CanvasSessionService {
  const previewServer = asPartial<CanvasPreviewServer>({
    registerSession: async (session: { sessionId: string }) =>
      `http://127.0.0.1:4040/canvas/${session.sessionId}`,
    getAttemptUrl: (sessionId: string, attemptId: string) =>
      `http://127.0.0.1:4040/canvas/${sessionId}/attempts/${attemptId}`,
    getDiagnostics: () => ({
      running: true,
      baseUrl: 'http://127.0.0.1:4040',
      sessionCount: 1,
      ttlMs: 1800000,
      maxSessions: 10,
    }),
  });
  const traceService = asPartial<GlassBoxTraceService>({ append: () => undefined });
  return new CanvasSessionService(previewServer, traceService, {
    enablePersistence: false,
  });
}

type GenerationDependency = Parameters<typeof createStudioCanvasGenerationService>[1];

function createGeneration(
  run: (input: DesignGenerateInput) => Promise<void>,
): GenerationDependency {
  return {
    async generate(input: DesignGenerateInput): Promise<never> {
      await run(input);
      return undefined as never;
    },
  };
}

const HTML_DOCUMENT = '<!doctype html><html lang="en"><body><h1>Generated</h1></body></html>';

describe('Studio canvas generation service', () => {
  it('persists an attempt and answers with the single projection', async () => {
    const sessions = createSessions();
    await sessions.getOrCreate('session:one');
    let received: DesignGenerateInput | null = null;

    const generation = createGeneration(async (input) => {
      received = input;
      await sessions.addAttempt({
        sessionId: input.sessionId ?? 'session:one',
        summary: 'Generated dashboard',
        files: [{ path: 'index.html', content: HTML_DOCUMENT, mimeType: 'text/html' }],
      });
    });
    const service = createStudioCanvasGenerationService(sessions, generation);

    const document = await service.generate({
      sessionId: 'session:one',
      prompt: '  Build an operations dashboard  ',
      model: 'moonshotai/kimi-k3.1-pro',
    });

    expect(received).toEqual({
      prompt: 'Build an operations dashboard',
      sessionId: 'session:one',
      live: false,
      model: 'moonshotai/kimi-k3.1-pro',
    });
    expect(document.content).toBe(HTML_DOCUMENT);

    const session = sessions.find('session:one');
    expect(session).not.toBeNull();
    expect(document.attemptId).toBe(session?.activeAttemptId);
    expect(isSeededCanvasAttempt(session!.attempts[session!.attempts.length - 1]!)).toBe(false);
  });

  it('refuses a blank or oversized brief before the generator runs', async () => {
    const sessions = createSessions();
    const generation = createGeneration(async () => {
      throw new Error('generator must not run');
    });
    const service = createStudioCanvasGenerationService(sessions, generation);

    await expect(service.generate({ sessionId: 'session:one', prompt: '   ' }))
      .rejects.toMatchObject({ code: 'invalid-prompt' });
    await expect(service.generate({ sessionId: 'session:one', prompt: 'x'.repeat(8_001) }))
      .rejects.toMatchObject({ code: 'invalid-prompt' });

    expect(sessions.list()).toHaveLength(0);
  });

  it('leaves the previous document intact when generation fails', async () => {
    const sessions = createSessions();
    await sessions.create({
      sessionId: 'session:one',
      files: [{ path: 'index.html', content: HTML_DOCUMENT, mimeType: 'text/html' }],
    });
    const generation = createGeneration(async () => {
      throw new Error('provider is down');
    });
    const service = createStudioCanvasGenerationService(sessions, generation);

    const before = sessions.find('session:one');

    await expect(service.generate({ sessionId: 'session:one', prompt: 'Build a dashboard' }))
      .rejects.toMatchObject({
        code: 'generation-failed',
        message: 'provider is down',
      });

    const after = sessions.find('session:one');
    expect(after?.activeAttemptId).toBe(before?.activeAttemptId);
    expect(after?.attempts).toHaveLength(1);
    expect(projectStudioCanvasDocument(after!)?.content).toBe(HTML_DOCUMENT);
  });

  it('never reports a seeded session as a generated document', async () => {
    const sessions = createSessions();
    await sessions.getOrCreate('session:one');
    const generation = createGeneration(async () => {
      // A generation that persists nothing is not a document.
    });
    const service = createStudioCanvasGenerationService(sessions, generation);

    await expect(service.generate({ sessionId: 'session:one', prompt: 'Build a landing page' }))
      .rejects.toMatchObject({ code: 'document-unavailable' });
  });

  it('refuses a generated document above the write bound', async () => {
    const sessions = createSessions();
    await sessions.getOrCreate('session:one');
    const generation = createGeneration(async (input) => {
      await sessions.addAttempt({
        sessionId: input.sessionId ?? 'session:one',
        summary: 'Oversized document',
        files: [{
          path: 'index.html',
          content: 'x'.repeat(STUDIO_CANVAS_DOCUMENT_MAX_CHARS + 1),
          mimeType: 'text/html',
        }],
      });
    });
    const service = createStudioCanvasGenerationService(sessions, generation);

    await expect(service.generate({ sessionId: 'session:one', prompt: 'Build a dashboard' }))
      .rejects.toMatchObject({ code: 'document-too-large' });
  });
});
