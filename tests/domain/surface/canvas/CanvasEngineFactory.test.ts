/**
 * CanvasEngineFactory tests — Marco G3: clean composition of the
 * prompt-to-canvas engine with the default LLM adapter, provider overrides,
 * and the endpoint + enricher incremental-editing integration.
 */

import { describe, expect, it } from '@jest/globals';
import { CanvasWorkspaceContextEnricher } from '../../../../src/domain/surface/canvas/application/services/CanvasWorkspaceContextEnricher.js';
import { CanvasPromptGenerationService } from '../../../../src/domain/surface/canvas/application/services/CanvasPromptGenerationService.js';
import type {
  CanvasGenerationRequest,
  ICanvasGenerationProviderPort,
} from '../../../../src/domain/surface/canvas/domain/ICanvasGenerationProviderPort.js';
import {
  createCanvasEngine,
} from '../../../../src/domain/surface/canvas/infrastructure/composition/CanvasEngineFactory.js';
import { CanvasGenerateEndpoint } from '../../../../src/domain/surface/canvas/infrastructure/http/CanvasGenerateEndpoint.js';

class StubChatClient {
  public calls: { role: string; content: string | null }[][] = [];

  public async chat(messages: readonly { role: string; content: string | null }[]): Promise<{
    content: string | null;
  }> {
    this.calls.push(messages.map((message) => ({ role: message.role, content: message.content })));
    return {
      content: JSON.stringify({
        canvasId: 'canvas-factory',
        title: 'Factory canvas',
        nodes: [{ id: 'card-1', type: 'card', title: 'Built', body: 'Via the factory adapter.' }],
      }),
    };
  }
}

class CapturingProvider implements ICanvasGenerationProviderPort {
  public requests: CanvasGenerationRequest[] = [];

  constructor(private readonly payload: unknown) {}

  public async generateCanvasPayload(request: CanvasGenerationRequest): Promise<unknown> {
    this.requests.push(request);
    return this.payload;
  }
}

describe('CanvasEngineFactory — default LLM adapter assembly', () => {
  it('builds a working engine around the injected chat client', async () => {
    const client = new StubChatClient();
    const engine = createCanvasEngine({ client });

    const response = await engine.generateEndpoint.handle({ prompt: 'factory smoke canvas' });

    expect(response.status).toBe(200);
    const body = response.body as { ok: boolean; canvas: { canvasId: string; title: string } };
    expect(body.ok).toBe(true);
    expect(body.canvas.canvasId).toBe('canvas-factory');
    expect(body.canvas.title).toBe('Factory canvas');
    expect(client.calls).toHaveLength(1);
    expect(client.calls[0]?.[0]?.role).toBe('system');
  });

  it('surfaces the system instruction from the default adapter', async () => {
    const client = new StubChatClient();
    const engine = createCanvasEngine({ client, modelHint: 'z-canvas-g3' });

    await engine.generateEndpoint.handle({ prompt: 'hinted canvas' });

    expect(client.calls[0]?.[0]?.content).toContain('z-canvas-g3');
  });

  it('respects the provider override over the default LLM adapter', async () => {
    const engine = createCanvasEngine({
      client: new StubChatClient(),
      provider: new CapturingProvider({ nodes: [{ id: 'x', type: 'alien' }] }),
    });

    const response = await engine.generateEndpoint.handle({ prompt: 'override check' });

    expect(response.status).toBe(200);
    const body = response.body as { ok: boolean; error: string };
    expect(body.ok).toBe(false);
    expect(body.error).toContain('canonical canvas schema');
  });

  it('derives deterministic identity through the id factory', async () => {
    const engine = createCanvasEngine({
      client: new StubChatClient(),
      provider: new CapturingProvider([{ id: 'card-x', type: 'card', title: 'X', body: 'x' }]),
      idFactory: (prefix) => `${prefix}-fixed`,
    });

    const response = await engine.generateEndpoint.handle({ prompt: 'identity check' });

    const body = response.body as { canvas: { canvasId: string } };
    expect(body.canvas.canvasId).toBe('canvas-fixed');
  });
});

describe('CanvasEngineFactory — endpoint + enricher incremental editing', () => {
  const currentCanvas = {
    canvasId: 'canvas-live',
    title: 'Ops overview',
    nodes: [
      {
        id: 'root',
        type: 'container',
        title: 'Root container',
        layout: 'grid',
        children: [{ id: 'card-1', type: 'card', title: 'Status', body: 'Nominal.' }],
      },
    ],
  };

  it('feeds the enriched incremental context to the provider when currentCanvas is sent', async () => {
    const provider = new CapturingProvider(VALID_PAYLOAD);
    const service = new CanvasPromptGenerationService({ provider });
    const endpoint = new CanvasGenerateEndpoint({
      service,
      enricher: new CanvasWorkspaceContextEnricher(),
    });

    const response = await endpoint.handle({
      prompt: 'add a metric card beside the root container',
      currentCanvas,
    });

    expect(response.status).toBe(200);
    const body = response.body as { ok: boolean };
    expect(body.ok).toBe(true);

    const request = provider.requests[0];
    expect(request).toBeDefined();
    const context = request?.context as {
      canvasMode: string;
      inventory: { id: string }[];
      incrementalHints: string[];
    };
    expect(context.canvasMode).toBe('incremental');
    expect(context.inventory.map((entry) => entry.id)).toEqual(['root', 'card-1']);
    expect(context.incrementalHints.join('\n')).toContain('"root" (title "Root container")');
  });

  it('degrades to create mode when the currentCanvas payload is malformed', async () => {
    const provider = new CapturingProvider(VALID_PAYLOAD);
    const service = new CanvasPromptGenerationService({ provider });
    const endpoint = new CanvasGenerateEndpoint({
      service,
      enricher: new CanvasWorkspaceContextEnricher(),
    });

    const response = await endpoint.handle({
      prompt: 'add nodes',
      currentCanvas: { nodes: 'not-a-node-array' },
    });

    expect(response.status).toBe(200);
    const body = response.body as { ok: boolean };
    expect(body.ok).toBe(true);

    const request = provider.requests[0];
    const context = request?.context as { canvasMode: string };
    expect(context.canvasMode).toBe('create');
  });

  it('flows the raw context through when no enricher is injected (G2 behavior)', async () => {
    const provider = new CapturingProvider(VALID_PAYLOAD);
    const service = new CanvasPromptGenerationService({ provider });
    const endpoint = new CanvasGenerateEndpoint({ service });

    await endpoint.handle({ prompt: 'legacy path', context: { raw: true } });

    const request = provider.requests[0];
    expect(request?.context).toEqual({ raw: true });
  });
});

const VALID_PAYLOAD = {
  canvasId: 'canvas-e2e',
  title: 'Endpoint canvas',
  nodes: [{ id: 'card-1', type: 'card', title: 'Status', body: 'Nominal.' }],
};
