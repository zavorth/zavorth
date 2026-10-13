/**
 * CanvasClosedLoopLifecycle tests — full E2E cycle: prompt → generation
 * with salvage → failedNodes detection → retry with enriched context →
 * cured document. Runs offline and deterministic (no API key needed).
 *
 * The mock provider is STATEFUL: it returns different payloads based on
 * whether the enriched context contains failedNodes, simulating a real LLM
 * that "learns" from its previous mistakes via the G9.2 enrichment.
 */

import { describe, expect, it } from '@jest/globals';
import { CanvasPromptGenerationService } from '../../../../../src/domain/surface/canvas/application/services/CanvasPromptGenerationService.js';
import { CanvasWorkspaceContextEnricher } from '../../../../../src/domain/surface/canvas/application/services/CanvasWorkspaceContextEnricher.js';
import { canvasDocumentSchema } from '../../../../../src/domain/surface/canvas/domain/CanvasNodeSchemas.js';
import type {
  CanvasGenerationRequest,
  ICanvasGenerationProviderPort,
} from '../../../../../src/domain/surface/canvas/domain/ICanvasGenerationProviderPort.js';
import type { CanvasDocument } from '../../../../../src/domain/surface/canvas/domain/CanvasNodeSchemas.js';
import { inspectCanvasHealth } from '../../../../../src/domain/surface/canvas/presentation/hooks/useCanvasDocument.js';

/** The broken node that the LLM generates on the first attempt. */
const BROKEN_NODE = { id: 'bad-metric', type: 'alien', chaos: true };

/** The cured node that the LLM generates on the retry attempt. */
const CURED_NODE = {
  id: 'metric-cured',
  type: 'metric',
  label: 'Latency',
  value: 45,
  unit: 'ms',
  trend: 'down' as const,
  delta: '-12%',
};

const VALID_NODES = [
  { id: 'card-status', type: 'card', title: 'Status', body: 'All systems nominal.' },
  {
    id: 'flow-deploy',
    type: 'flow',
    title: 'Deploy pipeline',
    steps: [
      { label: 'build', status: 'done' },
      { label: 'deploy', status: 'active' },
    ],
  },
];

const FIRST_ATTEMPT_PAYLOAD = {
  canvasId: 'canvas-e2e-loop',
  title: 'Incident review',
  nodes: [...VALID_NODES, BROKEN_NODE],
};

const RETRY_ATTEMPT_PAYLOAD = {
  canvasId: 'canvas-e2e-loop',
  title: 'Incident review (cured)',
  nodes: [...VALID_NODES, CURED_NODE],
};

/**
 * Stateful mock provider: returns the BROKEN payload on the first call and
 * the CURED payload on subsequent calls (simulating a LLM that received the
 * failedNodes enrichment and corrected its output).
 */
class StatefulProvider implements ICanvasGenerationProviderPort {
  public requests: CanvasGenerationRequest[] = [];
  private callCount = 0;

  constructor(
    private readonly firstPayload: unknown,
    private readonly retryPayload: unknown,
  ) {}

  public async generateCanvasPayload(request: CanvasGenerationRequest): Promise<unknown> {
    this.requests.push(request);
    this.callCount += 1;
    return this.callCount === 1 ? this.firstPayload : this.retryPayload;
  }
}

/** The enricher instance (shared across the cycle). */
const enricher = new CanvasWorkspaceContextEnricher();

describe('CanvasClosedLoopLifecycle — full E2E cycle', () => {
  it('completes: prompt → generation+salvage → failedNodes detection → retry → cured document', async () => {
    const provider = new StatefulProvider(FIRST_ATTEMPT_PAYLOAD, RETRY_ATTEMPT_PAYLOAD);
    const service = new CanvasPromptGenerationService({ provider });

    // === PHASE 1: User sends a prompt ===
    const prompt = 'Create an incident review canvas with latency metrics';

    // === PHASE 2: First generation (LLM returns payload with 1 broken node) ===
    const outcome1 = await service.generate(prompt);
    expect(outcome1.ok).toBe(true);
    if (!outcome1.ok) throw new Error('expected first generation to succeed');

    // Partial salvage: the broken node was replaced by a diagnostic card
    const health1 = inspectCanvasHealth(outcome1.document.nodes);
    expect(health1.isPartiallySalvaged).toBe(true);
    expect(health1.diagnosticCount).toBe(1);
    expect(health1.totalNodes).toBe(3); // 2 valid + 1 diagnostic card

    // The broken node's content is NOT in the tree (it was a type 'alien')
    const allIds = outcome1.document.nodes.flatMap((n) =>
      n.type === 'container' ? n.children.map((c) => c.id) : [n.id],
    );
    expect(allIds).not.toContain('bad-metric');

    // The returned document is schema-valid
    expect(canvasDocumentSchema.safeParse(outcome1.document).success).toBe(true);

    // === PHASE 3: failedNodes detection via enrichment ===
    const enrichedContext = enricher.enrich({ currentCanvas: outcome1.document });
    expect(enrichedContext.canvasMode).toBe('incremental');
    expect(enrichedContext.failedNodes).toHaveLength(1);
    expect(enrichedContext.failedNodes[0]?.reason).toContain('malformed node type');

    // === PHASE 4: Retry with enriched context (the provider receives failedNodes) ===
    const retryOutcome = await service.generate(prompt, enrichedContext);

    // === PHASE 5: Cured document (no diagnostic cards) ===
    expect(retryOutcome.ok).toBe(true);
    if (!retryOutcome.ok) throw new Error('expected retry to succeed');

    const health2 = inspectCanvasHealth(retryOutcome.document.nodes);
    expect(health2.isPartiallySalvaged).toBe(false);
    expect(health2.diagnosticCount).toBe(0);

    // The cured metric node is present in the tree
    const curedMetric = retryOutcome.document.nodes.find(
      (node) => node.type === 'metric' && node.label === 'Latency',
    );
    expect(curedMetric).toBeDefined();

    // The document is schema-valid
    expect(canvasDocumentSchema.safeParse(retryOutcome.document).success).toBe(true);

    // === PHASE 6: The provider received the failedNodes enrichment ===
    const retryRequest = provider.requests[1];
    expect(retryRequest).toBeDefined();
    const retryContext = retryRequest?.context as {
      canvasMode: string;
      failedNodes: { id: string; reason: string }[];
    };
    expect(retryContext.canvasMode).toBe('incremental');
    expect(retryContext.failedNodes).toHaveLength(1);
    expect(retryContext.failedNodes[0]?.reason).toContain('malformed node type');
  });

  it('produces schema-valid documents at every phase of the cycle', async () => {
    const provider = new StatefulProvider(FIRST_ATTEMPT_PAYLOAD, RETRY_ATTEMPT_PAYLOAD);
    const service = new CanvasPromptGenerationService({ provider });

    const outcome1 = await service.generate('phase one');
    expect(outcome1.ok).toBe(true);
    expect(canvasDocumentSchema.safeParse(outcome1.document).success).toBe(true);

    const outcome2 = await service.generate('phase two');
    expect(outcome2.ok).toBe(true);
    expect(canvasDocumentSchema.safeParse(outcome2.document).success).toBe(true);
  });

  it('provider received the enriched incremental context on retry', async () => {
    const provider = new StatefulProvider(FIRST_ATTEMPT_PAYLOAD, RETRY_ATTEMPT_PAYLOAD);
    const service = new CanvasPromptGenerationService({ provider });

    // First generation → document with salvage
    const outcome1 = await service.generate('first pass');
    expect(outcome1.ok).toBe(true);

    // Enrich the current canvas for the retry
    const enriched = enricher.enrich({ currentCanvas: outcome1.document });
    expect(enriched.failedNodes.length).toBeGreaterThan(0);

    // Retry with the enriched context
    const outcome2 = await service.generate('retry pass', enriched);
    expect(outcome2.ok).toBe(true);

    // The provider saw the enriched context with failedNodes
    const retryRequest = provider.requests[1];
    const ctx = retryRequest?.context as Record<string, unknown>;
    expect(ctx.failedNodes).toBeDefined();
    expect(ctx.canvasMode).toBe('incremental');
  });
});
