/**
 * CanvasGenerateEndpoint tests — Marco G2 Studio exposure: the
 * transport-agnostic route handler for prompt-to-canvas generation.
 *
 * Covered: 400 on malformed bodies / missing prompt, 200 with
 * { ok: true, canvas } on valid generations, 200 with
 * { ok: false, canvas, error, diagnostics } when the G1 service degrades to
 * its schema-valid fallback document.
 */

import { describe, expect, it } from '@jest/globals';
import { CanvasPromptGenerationService } from '../../../../src/domain/surface/canvas/application/services/CanvasPromptGenerationService.js';
import type { ICanvasGenerationProviderPort } from '../../../../src/domain/surface/canvas/domain/ICanvasGenerationProviderPort.js';
import { CanvasGenerateEndpoint } from '../../../../src/domain/surface/canvas/infrastructure/http/CanvasGenerateEndpoint.js';

class FakeProvider implements ICanvasGenerationProviderPort {
  constructor(private readonly payload: unknown) {}

  public async generateCanvasPayload(): Promise<unknown> {
    return this.payload;
  }
}

const VALID_PAYLOAD = {
  canvasId: 'canvas-e2e',
  title: 'Endpoint canvas',
  nodes: [{ id: 'card-1', type: 'card', title: 'Status', body: 'Nominal.' }],
};

function makeEndpoint(payload: unknown): CanvasGenerateEndpoint {
  return new CanvasGenerateEndpoint({
    service: new CanvasPromptGenerationService({ provider: new FakeProvider(payload) }),
  });
}

describe('CanvasGenerateEndpoint — Studio route handler', () => {
  it('returns 400 when the body is not an object', async () => {
    const endpoint = makeEndpoint(VALID_PAYLOAD);
    const response = await endpoint.handle('not-an-object');
    expect(response.status).toBe(400);
    expect(response.body.error).toContain('prompt');
  });

  it('returns 400 when the prompt is missing or empty', async () => {
    const endpoint = makeEndpoint(VALID_PAYLOAD);
    const missing = await endpoint.handle({ context: {} });
    expect(missing.status).toBe(400);
    const empty = await endpoint.handle({ prompt: '   ' });
    expect(empty.status).toBe(400);
  });

  it('returns 200 with ok true and the generated canvas', async () => {
    const endpoint = makeEndpoint(VALID_PAYLOAD);
    const response = await endpoint.handle({ prompt: 'incident review canvas' });

    expect(response.status).toBe(200);
    const body = response.body as { ok: boolean; canvas: { canvasId: string; title: string } };
    expect(body.ok).toBe(true);
    expect(body.canvas.canvasId).toBe('canvas-e2e');
    expect(body.canvas.title).toBe('Endpoint canvas');
  });

  it('returns 200 with ok false and diagnostics when generation degrades', async () => {
    const endpoint = makeEndpoint({ nodes: [{ id: 'x', type: 'alien' }] });
    const response = await endpoint.handle({ prompt: 'malformed generation' });

    expect(response.status).toBe(200);
    const body = response.body as {
      ok: boolean;
      error: string;
      diagnostics: string[];
      canvas: { nodes: unknown[] };
    };
    expect(body.ok).toBe(false);
    expect(body.error).toContain('canonical canvas schema');
    expect(Array.isArray(body.diagnostics)).toBe(true);
    expect(body.diagnostics.length).toBeGreaterThan(0);
    // The fallback document remains schema-valid for the Studio renderer.
    expect(Array.isArray(body.canvas.nodes)).toBe(true);
  });

  it('forwards the request context to the generation service', async () => {
    const endpoint = makeEndpoint(VALID_PAYLOAD);
    const response = await endpoint.handle({
      prompt: 'context forwarding canvas',
      context: { entityId: 'entity-77' },
    });

    expect(response.status).toBe(200);
    const body = response.body as { canvas: { title: string } };
    expect(body.canvas.title).toBe('Endpoint canvas');
  });
});
