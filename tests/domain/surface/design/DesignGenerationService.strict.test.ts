/**
 * The synthesis policy. A caller that promises a generated design must never
 * receive the deterministic template instead; a missing, failing, or empty
 * model is a named failure and no attempt is written.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DesignGenerationError,
  DesignGenerationService,
} from '../../../../src/domain/surface/design/DesignGenerationService.js';
import { CanvasSessionService } from '../../../../src/domain/sessions/application/CanvasSessionService.js';
import type { CanvasPreviewServer } from '../../../../src/domain/surface/application/CanvasPreviewServer.js';
import type { GlassBoxTraceService } from '../../../../src/domain/observability/application/GlassBoxTraceService.js';
import type {
  ChatMessage,
  ILlmProvider,
  LlmResponse,
} from '../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

function asPartial<T>(input: unknown): T {
  return input as T;
}

function createSessions(tempDir: string): CanvasSessionService {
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
    storageDir: tempDir,
    enablePersistence: false,
  });
}

function createProvider(
  chat: (messages: ChatMessage[]) => Promise<LlmResponse>,
): ILlmProvider {
  return {
    name: 'strict-policy-mock',
    chat: jest.fn(chat),
  };
}

describe('DesignGenerationService strict synthesis policy', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-design-strict-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('refuses to synthesize when the caller forbids it and no provider exists', async () => {
    const sessionService = createSessions(tempDir);
    const service = new DesignGenerationService({
      sessionService,
      synthesis: 'forbidden',
    });

    await expect(service.generate({ prompt: 'Build a dashboard' }))
      .rejects.toMatchObject({ code: 'provider-required' });

    expect(sessionService.list()).toHaveLength(0);
  });

  it('reports a provider failure and writes no attempt', async () => {
    const sessionService = createSessions(tempDir);
    const service = new DesignGenerationService({
      sessionService,
      llmProvider: createProvider(async () => {
        throw new Error('upstream 503');
      }),
      synthesis: 'forbidden',
    });

    await expect(service.generate({ prompt: 'Build a dashboard' }))
      .rejects.toMatchObject({
        code: 'provider-failed',
        message: 'Design generation failed: upstream 503',
      });

    expect(sessionService.list()).toHaveLength(0);
  });

  it('rejects an empty model answer instead of wrapping it', async () => {
    const sessionService = createSessions(tempDir);
    const service = new DesignGenerationService({
      sessionService,
      llmProvider: createProvider(async () => ({
        content: '   ',
        toolCalls: [],
        finishReason: 'stop',
      })),
      synthesis: 'forbidden',
    });

    await expect(service.generate({ prompt: 'Build a dashboard' }))
      .rejects.toBeInstanceOf(DesignGenerationError);
    await expect(service.generate({ prompt: 'Build a dashboard' }))
      .rejects.toMatchObject({ code: 'empty-answer' });

    expect(sessionService.list()).toHaveLength(0);
  });

  it('persists a strict generation as a normal, non-seeded attempt', async () => {
    const sessionService = createSessions(tempDir);
    const service = new DesignGenerationService({
      sessionService,
      llmProvider: createProvider(async () => ({
        content: '<section data-zv-id="hero"><h1>Real model output</h1></section>',
        toolCalls: [],
        finishReason: 'stop',
        tokens: { input: 120, output: 60 },
      })),
      synthesis: 'forbidden',
    });

    const result = await service.generate({ prompt: 'Build a dashboard' });

    expect(result.files[0]?.content).toContain('Real model output');
    expect(result.files[0]?.content).toContain('<!doctype html>');
    expect(result.usage.totalTokens).toBe(180);

    const session = sessionService.find(result.sessionId);
    expect(session?.attempts).toHaveLength(1);
    expect(session?.activeAttemptId).toBe(result.attemptId);
    expect(session?.attempts[0]?.metadata?.['title']).toBe('Living Prototype');
  });

  it('asks the provider for a bounded reasoning effort when configured', async () => {
    const sessionService = createSessions(tempDir);
    const chat = jest.fn(async () => ({
      content: '<section><h1>Bounded</h1></section>',
      toolCalls: [],
      finishReason: 'stop' as const,
    }));
    const service = new DesignGenerationService({
      sessionService,
      llmProvider: { name: 'bounded-mock', chat },
      synthesis: 'forbidden',
      reasoningEffort: 'low',
    });

    await service.generate({ prompt: 'Build a dashboard' });

    expect(chat).toHaveBeenCalledWith(
      expect.any(Array),
      undefined,
      expect.objectContaining({
        reasoningEffort: 'low',
        maxTokens: 8192,
      }),
    );
  });

  it('keeps synthesizing for callers that allow it', async () => {
    const sessionService = createSessions(tempDir);
    const service = new DesignGenerationService({ sessionService });

    const result = await service.generate({ prompt: 'Build a calculator' });

    expect(result.files[0]?.content).toContain('Confirm Configuration');
  });
});
