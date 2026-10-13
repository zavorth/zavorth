/**
 * PartialSalvageG9 tests — structural coercion, failedNodes enrichment, and
 * chained rollback.
 *
 * Covered:
 * - G9.1: string collections coerced into card nodes; embedded arrays
 *   extracted from nested structures.
 * - G9.2: failedNodes exposed in the enriched context from diagnostic cards.
 * - G9.5: ActionCompensator chained rollback (stack LIFO, rollbackAll).
 */

import { describe, expect, it } from '@jest/globals';
import { CanvasPromptGenerationService } from '../../../../src/domain/surface/canvas/application/services/CanvasPromptGenerationService.js';
import { CanvasWorkspaceContextEnricher } from '../../../../src/domain/surface/canvas/application/services/CanvasWorkspaceContextEnricher.js';
import { ActionCompensator } from '../../../../src/domain/agent-control/ActionCompensator.js';
import type {
  CanvasGenerationRequest,
  ICanvasGenerationProviderPort,
} from '../../../../src/domain/surface/canvas/domain/ICanvasGenerationProviderPort.js';
import type { CanvasDocument } from '../../../../src/domain/surface/canvas/domain/CanvasNodeSchemas.js';

class FakeProvider implements ICanvasGenerationProviderPort {
  constructor(private readonly payload: unknown) {}

  public async generateCanvasPayload(_request: CanvasGenerationRequest): Promise<unknown> {
    return this.payload;
  }
}

describe('G9.1 — structural coercion', () => {
  it('coerces string collections into card nodes', async () => {
    const service = new CanvasPromptGenerationService({
      provider: new FakeProvider(['Build the API', 'Deploy to staging', 'Verify the release']),
    });

    const outcome = await service.generate('coerce strings');

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) throw new Error('expected success');
    expect(outcome.document.nodes).toHaveLength(3);
    expect(outcome.document.nodes.every((node) => node.type === 'card')).toBe(true);
  });

  it('extracts embedded arrays from top-level object values', async () => {
    const service = new CanvasPromptGenerationService({
      provider: new FakeProvider({
        response: [{ id: 'x', type: 'card', title: 'Extracted', body: 'From nested.' }],
      }),
    });

    const outcome = await service.generate('extract embedded');

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) throw new Error('expected success');
    expect(outcome.document.nodes.length).toBeGreaterThanOrEqual(1);
  });
});

describe('G9.2 — failedNodes enrichment', () => {
  it('exposes diagnostic cards as failedNodes in the enriched context', () => {
    const enricher = new CanvasWorkspaceContextEnricher();
    const doc: CanvasDocument = {
      schemaVersion: '1.0.0',
      canvasId: 'canvas-fn',
      title: 'With failures',
      nodes: [
        { id: 'card-ok', type: 'card', title: 'Working', body: 'fine.' },
        {
          id: 'diag-1',
          type: 'card',
          title: 'Unsupported node discarded at nodes[1]',
          body: 'Original id: bad. Reason: unsupported node type "alien".',
        },
      ],
    };

    const enriched = enricher.enrich({ currentCanvas: doc });
    expect(enriched.failedNodes).toHaveLength(1);
    expect(enriched.failedNodes[0]?.id).toBe('diag-1');
    expect(enriched.failedNodes[0]?.reason).toContain('unsupported node type');
  });

  it('returns empty failedNodes for an intact tree', () => {
    const enricher = new CanvasWorkspaceContextEnricher();
    const doc: CanvasDocument = {
      schemaVersion: '1.0.0',
      canvasId: 'canvas-ok',
      title: 'Intact',
      nodes: [{ id: 'card-ok', type: 'card', title: 'Working', body: 'fine.' }],
    };

    const enriched = enricher.enrich({ currentCanvas: doc });
    expect(enriched.failedNodes).toHaveLength(0);
  });
});

describe('G9.5 — ActionCompensator chained rollback', () => {
  it('supports LIFO pop via compensateLast', async () => {
    const compensator = new ActionCompensator();
    await compensator.capturePreMutation('s-1', 'modify', '/tmp/test-a.txt');
    await compensator.capturePreMutation('s-1', 'modify', '/tmp/test-b.txt');

    expect(compensator.pendingCount('s-1')).toBe(2);
    const result = await compensator.compensateLast('s-1');
    expect(result.record?.absolutePath).toContain('test-b');
    expect(compensator.pendingCount('s-1')).toBe(1);
  });

  it('undo ALL pending compensations in reverse order via compensateAll', async () => {
    const compensator = new ActionCompensator();
    for (let i = 1; i <= 5; i++) {
      await compensator.capturePreMutation('s-2', 'create', `/tmp/g9-file-${i}.txt`);
    }
    expect(compensator.pendingCount('s-2')).toBe(5);

    const count = await compensator.compensateAll('s-2');
    expect(count).toBe(5);
    expect(compensator.pendingCount('s-2')).toBe(0);
  });

  it('caps the compensation stack at 50 (oldest discarded)', async () => {
    const compensator = new ActionCompensator();
    for (let i = 1; i <= 60; i++) {
      await compensator.capturePreMutation('s-cap', 'create', `/tmp/g9-cap-${i}.txt`);
    }
    expect(compensator.pendingCount('s-cap')).toBe(50);
    compensator.discardAll('s-cap');
  });
});
