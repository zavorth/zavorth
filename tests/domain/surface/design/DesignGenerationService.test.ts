import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DesignGenerationService } from '../../../../src/domain/surface/design/DesignGenerationService.js';
import { CanvasSessionService } from '../../../../src/domain/sessions/application/CanvasSessionService.js';
import type { CanvasPreviewServer } from '../../../../src/domain/surface/application/CanvasPreviewServer.js';
import type { GlassBoxTraceService } from '../../../../src/domain/observability/application/GlassBoxTraceService.js';
import type { ILlmProvider, ChatMessage, LlmResponse } from '../../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function createMockServices(tempDir: string) {
  const previewServer = {
    registerSession: jest.fn(async (session: { sessionId: string }) => `http://127.0.0.1:4040/canvas/${session.sessionId}`),
    getAttemptUrl: jest.fn((sessionId: string, attemptId: string) => `http://127.0.0.1:4040/canvas/${sessionId}/attempts/${attemptId}`),
    getDiagnostics: jest.fn(() => ({
      running: true,
      baseUrl: 'http://127.0.0.1:4040',
      sessionCount: 1,
      ttlMs: 1800000,
      maxSessions: 10,
    })),
  };

  const traceService = {
    append: jest.fn(),
  };

  const sessionService = new CanvasSessionService(
    asPartial<CanvasPreviewServer>(previewServer),
    asPartial<GlassBoxTraceService>(traceService),
    { storageDir: tempDir, enablePersistence: true },
  );

  return { previewServer, traceService, sessionService };
}

describe('DesignGenerationService (Wave 2 - G1 Entry Point)', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-design-gen-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('estimates pre-flight token usage and pricing accurately', () => {
    const { sessionService } = createMockServices(tempDir);
    const service = new DesignGenerationService({ sessionService });

    const estimateFrontier = service.estimateCost('Create a dark mode fintech dashboard with portfolio charts', 'claude-3-7-sonnet');
    expect(estimateFrontier.promptTokens).toBeGreaterThan(600);
    expect(estimateFrontier.completionTokens).toBe(1800);
    expect(estimateFrontier.totalTokens).toBe(estimateFrontier.promptTokens! + 1800);
    expect(estimateFrontier.estimatedCostUsd).toBeGreaterThan(0);

    const estimateLocal = service.estimateCost('Simple pricing card', 'ollama/llama3');
    expect(estimateLocal.estimatedCostUsd).toBe(0.0);
  });

  it('generates interactive living prototypes with stable element anchors via LLM provider', async () => {
    const { sessionService } = createMockServices(tempDir);

    const mockLlm: ILlmProvider = {
      name: 'mock-llm',
      chat: jest.fn(async (messages: ChatMessage[]): Promise<LlmResponse> => {
        expect(messages[0]?.role).toBe('system');
        expect(messages[1]?.content).toContain('Fintech Portfolio');
        return {
          content: `\`\`\`html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Fintech Portfolio</title>
  <style>:root { --zv-bg: #07140f; }</style>
</head>
<body>
  <header data-zv-id="main-nav"><h1>Fintech</h1></header>
  <main>
    <button data-zv-id="deposit-btn">Deposit</button>
  </main>
</body>
</html>
\`\`\``,
          toolCalls: [],
          finishReason: 'stop',
          tokens: { input: 680, output: 420 },
        };
      }),
    };

    const service = new DesignGenerationService({
      sessionService,
      llmProvider: mockLlm,
    });

    const result = await service.generate({
      prompt: 'Create a Fintech Portfolio dashboard',
      title: 'Fintech Portfolio',
      designMode: 'review',
    });

    expect(result.sessionId).toMatch(/^canvas:/);
    expect(result.round).toBe(1);
    expect(result.previewUrl).toContain(result.sessionId);
    expect(result.usage.totalTokens).toBe(1100);
    expect(result.files).toHaveLength(1);
    expect(result.files[0]?.path).toBe('index.html');
    expect(result.files[0]?.content).toContain('data-zv-id="main-nav"');
    expect(result.files[0]?.content).toContain('data-zv-id="deposit-btn"');
    expect(result.variant.tokens.color.bg).toBe('#07140f');

    const savedFiles = fs.readdirSync(tempDir);
    expect(savedFiles).toHaveLength(1);
  });

  it('increments rounds into durable persistence across iterations', async () => {
    const { sessionService } = createMockServices(tempDir);
    const service = new DesignGenerationService({ sessionService });

    const round1 = await service.generate({
      prompt: 'Landing page initial concept',
      title: 'Startup Landing',
    });
    expect(round1.round).toBe(1);

    const round2 = await service.generate({
      prompt: 'Add pricing table with monthly/annual toggle',
      sessionId: round1.sessionId,
      title: 'Startup Landing with Pricing',
    });

    expect(round2.sessionId).toBe(round1.sessionId);
    expect(round2.round).toBe(2);

    const session = await sessionService.getOrCreate(round1.sessionId);
    expect(session.attempts).toHaveLength(2);
    expect(session.attempts[0]?.round).toBe(1);
    expect(session.attempts[1]?.round).toBe(2);
  });

  it('synthesizes robust interactive fallback prototype when no LLM provider is present', async () => {
    const { sessionService } = createMockServices(tempDir);
    const service = new DesignGenerationService({ sessionService });

    const result = await service.generate({
      prompt: 'Interactive Loan Calculator with dynamic sliders',
      title: 'Loan Calculator',
    });

    expect(result.round).toBe(1);
    const html = result.files[0]?.content ?? '';
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('data-zv-id=');
    expect(html).toContain('--zv-primary');
    expect(html).toContain('Confirm Configuration');
    expect(html).toContain('<script>');
  });
});
