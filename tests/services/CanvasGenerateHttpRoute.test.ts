import { NextRequest } from 'next/server';

/** Deterministic canvas LLM: canned valid generation, no live provider. */
const mockRuntime = {
  chat: async () => ({
    content: JSON.stringify({
      schemaVersion: '1.0.0',
      canvasId: 'canvas-test',
      title: 'Studio canvas',
      nodes: [{ id: 'card-1', type: 'card', title: 'Status', body: 'Nominal.' }],
    }),
    toolCalls: [],
    finishReason: 'stop',
  }),
};

jest.mock('../../src/domain/providers/infrastructure/llm/LlmRuntimeService', () => ({
  LlmRuntimeService: jest.fn().mockImplementation(() => mockRuntime),
}));

import { POST } from '../../src/ai-gateway/app/api/web/canvas/generate/route';

describe('Canvas generate HTTP contract', () => {
  it('answers 200 with a document envelope for a valid prompt', async () => {
    const response = await POST(new NextRequest('http://localhost/api/web/canvas/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost' },
      body: JSON.stringify({ prompt: 'A kanban board for the studio backlog' }),
    }));
    const payload = await response.json() as Record<string, unknown>;
    expect(response.status).toBe(200);
    expect(typeof payload).toBe('object');
  });

  it('rejects a missing prompt with 400', async () => {
    const response = await POST(new NextRequest('http://localhost/api/canvas/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost' },
      body: JSON.stringify({}),
    }));
    expect(response.status).toBe(400);
  });

  it('rejects a malformed body with 400', async () => {
    const response = await POST(new NextRequest('http://localhost/api/web/canvas/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost' },
      body: 'not-json',
    }));
    expect(response.status).toBe(400);
  });
});
