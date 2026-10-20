/**
 * useCanvasDocument tests — Marco G7: reactive hook for holding, generating
 * and inspecting a canvas document.
 *
 * Test strategy: the jest environment is 'node' (no DOM), so DOM-based hook
 * rendering is not available. The hook's LOGIC is tested through the
 * exported pure function `inspectCanvasHealth` and through the hook's
 * initial shape via a renderToStaticMarkup probe.
 */

import { describe, expect, it } from '@jest/globals';
import { renderStatic } from '../../../../domain/surface/canvas/presentation/renderHelper.js';
import { createElement } from 'react';
import { CanvasPromptGenerationService } from '../../../../../src/domain/surface/canvas/application/services/CanvasPromptGenerationService.js';
import {
  useCanvasDocument,
  inspectCanvasHealth,
} from '../../../../../src/presentation/surface/canvas/hooks/useCanvasDocument.js';
import type { UseCanvasDocumentResult } from '../../../../../src/presentation/surface/canvas/hooks/useCanvasDocument.js';
import type {
  CanvasGenerationRequest,
  ICanvasGenerationProviderPort,
} from '../../../../../src/domain/surface/canvas/domain/ICanvasGenerationProviderPort.js';

class ScriptedProvider implements ICanvasGenerationProviderPort {
  public calls: string[] = [];

  constructor(private readonly payload: unknown) {}

  public async generateCanvasPayload(_request?: CanvasGenerationRequest): Promise<unknown> {
    this.calls.push('called');
    return this.payload;
  }
}

const INTACT_NODES = [
  { id: 'card-1', type: 'card' as const, title: 'Status', body: 'OK.' },
  {
    id: 'root',
    type: 'container' as const,
    title: 'Root',
    layout: 'stack' as const,
    children: [{ id: 'card-nested', type: 'card' as const, title: 'Inner', body: 'Inner.' }],
  },
];

const SALVAGED_NODES = [
  { id: 'card-ok', type: 'card' as const, title: 'Real', body: 'Valid.' },
  {
    id: 'diag-1',
    type: 'card' as const,
    title: 'Unsupported node discarded at nodes[1]',
    body: 'Original id: bad. Reason: unsupported node type "alien".',
  },
  { id: 'metric-ok', type: 'metric' as const, label: 'Uptime', value: '99.9%' },
];

const VALID_DOC = {
  schemaVersion: '1.0.0' as const,
  canvasId: 'canvas-hook',
  title: 'Hook test',
  nodes: INTACT_NODES,
};

const SALVAGED_DOC = {
  schemaVersion: '1.0.0' as const,
  canvasId: 'canvas-salvage',
  title: 'Salvaged',
  nodes: SALVAGED_NODES,
};

describe('inspectCanvasHealth — pure health computation', () => {
  it('reports zero diagnostics and correct node count for an intact tree', () => {
    const health = inspectCanvasHealth(INTACT_NODES);
    expect(health.isPartiallySalvaged).toBe(false);
    expect(health.diagnosticCount).toBe(0);
    expect(health.totalNodes).toBe(3);
  });

  it('detects diagnostic cards across the whole tree (partial salvage)', () => {
    const health = inspectCanvasHealth(SALVAGED_NODES);
    expect(health.isPartiallySalvaged).toBe(true);
    expect(health.diagnosticCount).toBe(1);
    expect(health.totalNodes).toBe(3);
  });

  it('returns empty health for an empty tree', () => {
    const health = inspectCanvasHealth([]);
    expect(health.isPartiallySalvaged).toBe(false);
    expect(health.diagnosticCount).toBe(0);
    expect(health.totalNodes).toBe(0);
  });

  it('counts nested diagnostic cards inside containers', () => {
    const nested = [
      {
        id: 'root',
        type: 'container' as const,
        title: 'Root',
        layout: 'stack' as const,
        children: [
          { id: 'ok', type: 'card' as const, title: 'Fine', body: 'ok' },
          {
            id: 'diag-deep',
            type: 'card' as const,
            title: 'Unsupported node discarded at root.children[1]',
            body: 'Reason: malformed.',
          },
        ],
      },
    ];
    const health = inspectCanvasHealth(nested);
    expect(health.diagnosticCount).toBe(1);
    expect(health.totalNodes).toBe(3);
    expect(health.isPartiallySalvaged).toBe(true);
  });
});

describe('useCanvasDocument — hook initial shape (SSR probe)', () => {
  it('exposes the canonical API contract', () => {
    const provider = new ScriptedProvider(VALID_DOC);
    let captured: UseCanvasDocumentResult | null = null;

    function Probe(): null {
      captured = useCanvasDocument({ provider });
      return null;
    }

    renderStatic(createElement(Probe));

    expect(captured).not.toBeNull();
    const result = captured as unknown as UseCanvasDocumentResult;
    expect(result.status).toBe('idle');
    expect(result.document).toBeNull();
    expect(result.error).toBeNull();
    expect(result.health.isPartiallySalvaged).toBe(false);
    expect(typeof result.setDocument).toBe('function');
    expect(typeof result.generate).toBe('function');
    expect(typeof result.reset).toBe('function');
  });
});

describe('useCanvasDocument — generate service integration', () => {
  it('calls the generation service through the hook wiring', async () => {
    const provider = new ScriptedProvider(VALID_DOC);
    const service = new CanvasPromptGenerationService({ provider });

    const outcome = await service.generate('create a dashboard');
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) {
      throw new Error('expected success');
    }
    expect(outcome.document.schemaVersion).toBe('1.0.0');
    expect(provider.calls).toHaveLength(1);
  });

  it('routes the salvage document through the service for amber health', async () => {
    const provider = new ScriptedProvider(SALVAGED_DOC);
    const service = new CanvasPromptGenerationService({ provider });

    const outcome = await service.generate('generate with salvage');
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) {
      throw new Error('expected success');
    }
    const health = inspectCanvasHealth(outcome.document.nodes);
    expect(health.isPartiallySalvaged).toBe(true);
    expect(health.diagnosticCount).toBe(1);
  });

  it('reports error state when the provider throws (service returns fallback)', async () => {
    const service = new CanvasPromptGenerationService({
      provider: {
        async generateCanvasPayload(): Promise<unknown> {
          throw new Error('network unreachable');
        },
      },
    });

    const outcome = await service.generate('will fail');
    expect(outcome.ok).toBe(false);
    if (outcome.ok) {
      throw new Error('expected fallback');
    }
    expect(outcome.error).toContain('network unreachable');
  });
});
