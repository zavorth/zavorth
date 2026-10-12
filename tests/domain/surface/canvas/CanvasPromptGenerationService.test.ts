/**
 * CanvasPromptGenerationService tests — Marco G1: prompt-to-canvas
 * generation with strict canonical validation and defensive fallback.
 *
 * Covered: schema-valid generation across ALL supported node families
 * (container, card, metric, flow, ticker, nested containers), bare-array
 * normalization, deterministic fallback on malformed payloads / unknown
 * shapes / provider failures / empty prompts, duplicate-id sanitization,
 * context forwarding and deterministic identity via a custom id factory.
 */

import { describe, expect, it } from '@jest/globals';
import { canvasDocumentSchema } from '../../../../src/domain/surface/canvas/domain/CanvasNodeSchemas.js';
import type {
  CanvasGenerationRequest,
  ICanvasGenerationProviderPort,
} from '../../../../src/domain/surface/canvas/domain/ICanvasGenerationProviderPort.js';
import { CanvasPromptGenerationService } from '../../../../src/domain/surface/canvas/application/services/CanvasPromptGenerationService.js';
import type { CanvasGenerationOutcome } from '../../../../src/domain/surface/canvas/application/services/CanvasPromptGenerationService.js';

class FakeProvider implements ICanvasGenerationProviderPort {
  constructor(
    private readonly responder: (request: CanvasGenerationRequest) => unknown | Promise<unknown>,
  ) {}

  public async generateCanvasPayload(request: CanvasGenerationRequest): Promise<unknown> {
    return this.responder(request);
  }
}

type FallbackOutcome = Extract<CanvasGenerationOutcome, { ok: false }>;

/** Narrows a generation outcome to the fallback branch (type-safe error access). */
function expectFallback(outcome: CanvasGenerationOutcome): FallbackOutcome {
  if (outcome.ok) {
    throw new Error('expected a fallback outcome');
  }
  return outcome;
}

const fullDocumentPayload = {
  canvasId: 'canvas-fixture',
  title: 'Ops overview',
  nodes: [
    {
      id: 'root',
      type: 'container',
      title: 'Root container',
      layout: 'grid',
      children: [
        {
          id: 'metric-1',
          type: 'metric',
          label: 'Latency',
          value: 120,
          unit: 'ms',
          trend: 'down',
          delta: '-8%',
        },
        { id: 'card-1', type: 'card', title: 'Status', body: 'All systems nominal.' },
        {
          id: 'flow-1',
          type: 'flow',
          title: 'Deploy pipeline',
          steps: [
            { label: 'build', status: 'done' },
            { label: 'deploy', status: 'active' },
            { label: 'verify', status: 'pending' },
          ],
        },
        {
          id: 'ticker-1',
          type: 'ticker',
          items: [
            { label: 'CPU', value: '31%' },
            { label: 'MEM', value: '58%' },
          ],
        },
        {
          id: 'nested',
          type: 'container',
          layout: 'columns',
          children: [{ id: 'card-nested', type: 'card', title: 'Nested', body: 'Inner card.' }],
        },
      ],
    },
  ],
};

describe('CanvasPromptGenerationService — valid generation (all node families)', () => {
  it('generates a schema-valid document covering every supported node family', async () => {
    const service = new CanvasPromptGenerationService({
      provider: new FakeProvider(() => fullDocumentPayload),
    });

    const outcome = await service.generate('operations overview for this week');

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) {
      throw new Error('expected a successful generation');
    }
    // The returned document itself must pass the canonical schema.
    expect(canvasDocumentSchema.safeParse(outcome.document).success).toBe(true);

    expect(outcome.document.canvasId).toBe('canvas-fixture');
    expect(outcome.document.title).toBe('Ops overview');

    const root = outcome.document.nodes[0];
    expect(root?.type).toBe('container');
    if (!root || root.type !== 'container') {
      throw new Error('expected a container root node');
    }
    const familyTypes = root.children.map((child) => child.type);
    expect(familyTypes).toEqual(['metric', 'card', 'flow', 'ticker', 'container']);

    const nested = root.children.find((child) => child.id === 'nested');
    if (!nested || nested.type !== 'container') {
      throw new Error('expected the nested container');
    }
    expect(nested.children[0]?.id).toBe('card-nested');
  });

  it('accepts a bare node array payload and synthesizes document identity', async () => {
    const service = new CanvasPromptGenerationService({
      provider: new FakeProvider(() => fullDocumentPayload.nodes),
    });

    const outcome = await service.generate('bare array request');

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) {
      throw new Error('expected a successful generation');
    }
    expect(outcome.document.canvasId).toMatch(/^canvas-/);
    expect(outcome.document.title).toBe('bare array request');
    expect(outcome.document.nodes).toHaveLength(1);
  });

  it('drops duplicate node ids defensively (first occurrence wins)', async () => {
    const service = new CanvasPromptGenerationService({
      provider: new FakeProvider(() => ({
        canvasId: 'canvas-dup',
        title: 'Duplicates',
        nodes: [
          { id: 'dup', type: 'card', title: 'First', body: 'kept' },
          { id: 'dup', type: 'card', title: 'Second', body: 'dropped' },
        ],
      })),
    });

    const outcome = await service.generate('duplicate ids');

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) {
      throw new Error('expected a successful generation');
    }
    expect(outcome.document.nodes).toHaveLength(1);
    const kept = outcome.document.nodes[0];
    if (!kept || kept.type !== 'card') {
      throw new Error('expected the surviving card node');
    }
    expect(kept.title).toBe('First');
  });
});

describe('CanvasPromptGenerationService — defensive fallback', () => {
  it('falls back on malformed node families (unknown type)', async () => {
    const service = new CanvasPromptGenerationService({
      provider: new FakeProvider(() => ({
        canvasId: 'canvas-bad',
        title: 'Malformed',
        nodes: [{ id: 'x', type: 'alien' }],
      })),
    });

    const outcome = await service.generate('malformed request');

    const fallback = expectFallback(outcome);
    expect(fallback.error).toContain('canonical canvas schema');
    expect(fallback.diagnostics.length).toBeGreaterThan(0);
    // The fallback document is itself schema-valid.
    expect(canvasDocumentSchema.safeParse(fallback.document).success).toBe(true);
    const fallbackContainer = fallback.document.nodes[0];
    if (!fallbackContainer || fallbackContainer.type !== 'container') {
      throw new Error('expected a container fallback node');
    }
    const fallbackCard = fallbackContainer.children[0];
    if (!fallbackCard || fallbackCard.type !== 'card') {
      throw new Error('expected a card fallback node');
    }
    expect(fallbackCard.title).toContain('could not be completed');
  });

  it('falls back when the payload shape is unrecognizable', async () => {
    const service = new CanvasPromptGenerationService({
      provider: new FakeProvider(() => ({ foo: 'bar' })),
    });

    const outcome = await service.generate('unrecognizable');

    const fallback = expectFallback(outcome);
    expect(fallback.error).toContain('not a recognizable canvas structure');
  });

  it('falls back when the provider throws', async () => {
    const service = new CanvasPromptGenerationService({
      provider: new FakeProvider(() => {
        throw new Error('sdk exploded');
      }),
    });

    const outcome = await service.generate('provider failure');

    const fallback = expectFallback(outcome);
    expect(fallback.error).toContain('provider failed: sdk exploded');
  });

  it('falls back on null and undefined payloads', async () => {
    const nullService = new CanvasPromptGenerationService({
      provider: new FakeProvider(() => null),
    });
    const nullOutcome = await nullService.generate('null payload');
    expect(nullOutcome.ok).toBe(false);

    const undefinedService = new CanvasPromptGenerationService({
      provider: new FakeProvider(() => undefined),
    });
    const undefinedOutcome = await undefinedService.generate('undefined payload');
    expect(undefinedOutcome.ok).toBe(false);
  });

  it('refuses an empty prompt without calling the provider', async () => {
    let called = false;
    const service = new CanvasPromptGenerationService({
      provider: new FakeProvider(() => {
        called = true;
        return fullDocumentPayload;
      }),
    });

    const outcome = await service.generate('   ');

    const fallback = expectFallback(outcome);
    expect(fallback.error).toContain('prompt is required');
    expect(called).toBe(false);
  });
});

describe('CanvasPromptGenerationService — port contract', () => {
  it('forwards the user prompt, generation contract and context to the port', async () => {
    const capturedRequests: CanvasGenerationRequest[] = [];
    const service = new CanvasPromptGenerationService({
      provider: new FakeProvider((request) => {
        capturedRequests.push(request);
        return fullDocumentPayload;
      }),
    });

    await service.generate('weekly incident review', { entityId: 'entity-42' });

    expect(capturedRequests).toHaveLength(1);
    const captured = capturedRequests[0];
    if (!captured) {
      throw new Error('expected the generation request to reach the port');
    }
    expect(captured.prompt).toContain('weekly incident review');
    expect(captured.prompt).toContain('"container"');
    expect(captured.prompt).toContain('"ticker"');
    expect(captured.context).toEqual({ entityId: 'entity-42' });
  });

  it('derives deterministic identity through a custom id factory', async () => {
    const service = new CanvasPromptGenerationService({
      provider: new FakeProvider(() => fullDocumentPayload.nodes),
      idFactory: (prefix) => `${prefix}-fixed`,
    });

    const outcome = await service.generate('deterministic identity');

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) {
      throw new Error('expected a successful generation');
    }
    expect(outcome.document.canvasId).toBe('canvas-fixed');
  });
});
