import { NextRequest } from 'next/server';

/** Deterministic canvas LLM: canned valid generation, no live provider. */
const mockRuntime = {
  chat: jest.fn(async () => ({
    content: JSON.stringify({
      schemaVersion: '1.0.0',
      canvasId: 'canvas-test',
      title: 'Studio canvas',
      nodes: [{ id: 'card-1', type: 'card', title: 'Status', body: 'Nominal.' }],
    }),
    toolCalls: [],
    finishReason: 'stop',
  })),
};

jest.mock('../../../src/domain/providers/infrastructure/llm/LlmRuntimeService', () => ({
  LlmRuntimeService: jest.fn().mockImplementation(() => mockRuntime),
}));

import { POST } from '../../../src/ai-gateway/app/api/canvas/generate/route';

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

  it('propagates the session output language (full BCP-47 tag) to the canvas engine', async () => {
    const response = await POST(new NextRequest('http://localhost/api/web/canvas/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'accept-language': 'pt-BR,pt;q=0.9', origin: 'http://localhost' },
      body: JSON.stringify({ prompt: 'Um quadro kanban para o backlog do studio' }),
    }));
    expect(response.status).toBe(200);
    const seenMessages = (mockRuntime.chat as jest.Mock).mock.calls.at(-1)?.[0] as Array<{ role: string; content: string }>;
    const transcript = seenMessages.map((message) => message.content).join('\n');
    expect(transcript).toContain('pt-BR');
    const system = seenMessages.find((message) => message.role === 'system');
    expect(system?.content ?? '').toMatch(/MUST be written in .pt-BR./);
  });

  it('propagates non-Latin locales (ja, de, zh-CN) end to end', async () => {
    for (const locale of ['ja', 'de-DE', 'zh-CN']) {
      const response = await POST(new NextRequest('http://localhost/api/web/canvas/generate', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'accept-language': `${locale},en;q=0.5`, origin: 'http://localhost' },
        body: JSON.stringify({ prompt: 'A kanban board for the studio backlog' }),
      }));
      expect(response.status).toBe(200);
      const seenMessages = (mockRuntime.chat as jest.Mock).mock.calls.at(-1)?.[0] as Array<{ role: string; content: string }>;
      const system = seenMessages.find((message) => message.role === 'system');
      expect(system?.content ?? '').toContain(locale);
    }
  });

  it('keeps the explicit-request override clause so a user asking for arabic wins over the session locale', async () => {
    const response = await POST(new NextRequest('http://localhost/api/web/canvas/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'accept-language': 'en-US,en;q=0.9', origin: 'http://localhost' },
      body: JSON.stringify({ prompt: 'A kanban board for the studio backlog' }),
    }));
    expect(response.status).toBe(200);
    const seenMessages = (mockRuntime.chat as jest.Mock).mock.calls.at(-1)?.[0] as Array<{ role: string; content: string }>;
    const system = seenMessages.find((message) => message.role === 'system');
    expect(system?.content ?? '').toContain('MUST be written in "en-US"');
    expect(system?.content ?? '').toContain('UNLESS the user prompt explicitly requests a different language');
  });
});
