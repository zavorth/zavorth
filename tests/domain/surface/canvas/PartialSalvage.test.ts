/**
 * PartialSalvage tests — Marco G4: schema resilience for canvas generation.
 *
 * Covered:
 * - One invalid node among valid ones: valid nodes SURVIVE and the invalid
 *   one is replaced by an informative diagnostic card.
 * - Nested-tree failure: a deep invalid node does not kill its parent
 *   container.
 * - Total garbage at the root: the EMERGENCY full fallback engages (ok false).
 * - Invalid container shell: children-lost accounting in the diagnostic.
 * - outputLanguage: enricher default ('pt-BR'), custom propagation, and the
 *   strict language instruction in the adapter's system message.
 * - schemaVersion: '1.0.0' stamped on generated and fallback documents.
 */

import { describe, expect, it } from '@jest/globals';
import { CanvasWorkspaceContextEnricher } from '../../../../src/domain/surface/canvas/application/services/CanvasWorkspaceContextEnricher.js';
import { CanvasPromptGenerationService } from '../../../../src/domain/surface/canvas/application/services/CanvasPromptGenerationService.js';
import { canvasDocumentSchema } from '../../../../src/domain/surface/canvas/domain/CanvasNodeSchemas.js';
import type {
  CanvasGenerationRequest,
  ICanvasGenerationProviderPort,
} from '../../../../src/domain/surface/canvas/domain/ICanvasGenerationProviderPort.js';
import { LlmCanvasGenerationAdapter } from '../../../../src/domain/surface/canvas/infrastructure/adapters/LlmCanvasGenerationAdapter.js';
import type { LlmChatMessage } from '../../../../src/domain/surface/canvas/infrastructure/adapters/LlmCanvasGenerationAdapter.js';

class FakeProvider implements ICanvasGenerationProviderPort {
  public lastRequest: CanvasGenerationRequest | null = null;

  constructor(private readonly payload: unknown) {}

  public async generateCanvasPayload(request: CanvasGenerationRequest): Promise<unknown> {
    this.lastRequest = request;
    return this.payload;
  }
}

type DiagnosticCard = { id: string; type: 'card'; title: string; body: string };

function isDiagnosticCard(node: unknown): node is DiagnosticCard {
  return (
    typeof node === 'object' &&
    node !== null &&
    (node as { type?: unknown }).type === 'card' &&
    typeof (node as { title?: unknown }).title === 'string' &&
    String((node as { title?: unknown }).title).startsWith('Unsupported node discarded')
  );
}

describe('G4 — partial salvage (node-by-node)', () => {
  it('preserves valid nodes and replaces the invalid one with a diagnostic card', async () => {
    const service = new CanvasPromptGenerationService({
      provider: new FakeProvider({
        canvasId: 'canvas-g4',
        title: 'Mixed payload',
        nodes: [
          { id: 'm-1', type: 'metric', label: 'Latency', value: 120, unit: 'ms', trend: 'down' },
          { id: 'c-1', type: 'card', title: 'Status', body: 'Nominal.' },
          { id: 'bad-1', type: 'alien', nonsense: true },
          {
            id: 'f-1',
            type: 'flow',
            title: 'Deploy',
            steps: [
              { label: 'build', status: 'done' },
              { label: 'verify', status: 'pending' },
            ],
          },
          { id: 't-1', type: 'ticker', items: [{ label: 'CPU', value: '31%' }] },
        ],
      }),
    });

    const outcome = await service.generate('mixed payload canvas');

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) {
      throw new Error('expected partial salvage');
    }
    expect(canvasDocumentSchema.safeParse(outcome.document).success).toBe(true);

    // Five nodes survive: the four valid ones + one diagnostic card.
    expect(outcome.document.nodes).toHaveLength(5);
    const ids = outcome.document.nodes.map((node) => node.id);
    expect(ids).toContain('m-1');
    expect(ids).toContain('c-1');
    expect(ids).toContain('f-1');
    expect(ids).toContain('t-1');

    const diagnostic = outcome.document.nodes.find((node) => isDiagnosticCard(node));
    expect(diagnostic).toBeDefined();
    expect((diagnostic as DiagnosticCard).body).toContain('bad-1');
    expect((diagnostic as DiagnosticCard).body).toContain('alien');
  });

  it('does not kill the parent container when a deep node fails', async () => {
    const service = new CanvasPromptGenerationService({
      provider: new FakeProvider({
        canvasId: 'canvas-deep',
        title: 'Deep failure',
        nodes: [
          {
            id: 'root',
            type: 'container',
            title: 'Root',
            layout: 'stack',
            children: [
              {
                id: 'inner',
                type: 'container',
                title: 'Inner',
                layout: 'stack',
                children: [
                  { id: 'ok-card', type: 'card', title: 'Survivor', body: 'Still here.' },
                  { id: 'broken', type: 'widget', chaos: true },
                ],
              },
              { id: 'tail-metric', type: 'metric', label: 'Uptime', value: '99.9%' },
            ],
          },
        ],
      }),
    });

    const outcome = await service.generate('deep failure canvas');

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) {
      throw new Error('expected partial salvage');
    }
    const root = outcome.document.nodes[0];
    if (!root || root.type !== 'container') {
      throw new Error('expected the root container to survive');
    }
    expect(root.id).toBe('root');
    expect(root.children).toHaveLength(2);

    const inner = root.children.find((node) => node.id === 'inner');
    if (!inner || inner.type !== 'container') {
      throw new Error('expected the inner container to survive');
    }
    // The deep invalid node became a diagnostic card; the sibling survived.
    expect(inner.children).toHaveLength(2);
    expect(inner.children.some((node) => node.id === 'ok-card')).toBe(true);
    expect(inner.children.some((node) => isDiagnosticCard(node))).toBe(true);
    expect(root.children.some((node) => node.id === 'tail-metric')).toBe(true);
  });

  it('engages the EMERGENCY full fallback when the root is total garbage', async () => {
    const service = new CanvasPromptGenerationService({
      provider: new FakeProvider({
        canvasId: 'canvas-garbage',
        title: 'Garbage',
        nodes: [
          { id: 'g-1', type: 'alien' },
          { id: 'g-2', type: 'widget' },
          { id: 'g-3', chaos: true },
        ],
      }),
    });

    const outcome = await service.generate('total garbage');

    expect(outcome.ok).toBe(false);
    if (outcome.ok) {
      throw new Error('expected the emergency fallback');
    }
    expect(outcome.error).toContain('canonical canvas schema');
    // The emergency fallback document is still schema-valid.
    expect(canvasDocumentSchema.safeParse(outcome.document).success).toBe(true);
  });

  it('accounts for lost children when a container shell is invalid', async () => {
    const service = new CanvasPromptGenerationService({
      provider: new FakeProvider({
        canvasId: 'canvas-shell',
        title: 'Broken shell',
        nodes: [
          {
            type: 'container',
            layout: 'stack',
            children: [
              { id: 'keep-1', type: 'card', title: 'A', body: 'a' },
              { id: 'keep-2', type: 'card', title: 'B', body: 'b' },
            ],
          },
          { id: 'survivor', type: 'card', title: 'Sibling', body: 'intact.' },
        ],
      }),
    });

    const outcome = await service.generate('broken shell canvas');

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) {
      throw new Error('expected partial salvage');
    }
    // The invalid container became a diagnostic card carrying the loss.
    const diagnostic = outcome.document.nodes.find((node) => isDiagnosticCard(node));
    expect(diagnostic).toBeDefined();
    expect((diagnostic as DiagnosticCard).body).toContain('2 children lost');
    expect(outcome.document.nodes.some((node) => node.id === 'survivor')).toBe(true);
  });
});

describe('G4 — output language contract', () => {
  it('defaults the enriched context output language to pt-BR', () => {
    const enriched = new CanvasWorkspaceContextEnricher().enrich({});
    expect(enriched.outputLanguage).toBe('pt-BR');
  });

  it('propagates a custom output language through the enricher', () => {
    const enriched = new CanvasWorkspaceContextEnricher().enrich({
      outputLanguage: 'en-US',
      projectContext: { team: 'sre' },
    });
    expect(enriched.outputLanguage).toBe('en-US');
  });

  it('enforces the language strictly in the system message (custom language)', async () => {
    let capturedMessages: LlmChatMessage[] = [];
    const adapter = new LlmCanvasGenerationAdapter({
      client: {
        async chat(messages) {
          capturedMessages = [...messages];
          return { content: JSON.stringify({ canvasId: 'c', title: 'T', nodes: [] }) };
        },
      },
    });

    await adapter.generateCanvasPayload({
      prompt: 'canvas in english',
      context: { outputLanguage: 'en-US' },
    });

    const system = capturedMessages[0]?.content ?? '';
    expect(system).toContain('LANGUAGE REQUIREMENT (STRICT)');
    expect(system).toContain('MUST be written in "en-US"');
  });

  it('defaults the language instruction to pt-BR when the context is silent', async () => {
    let capturedMessages: LlmChatMessage[] = [];
    const adapter = new LlmCanvasGenerationAdapter({
      client: {
        async chat(messages) {
          capturedMessages = [...messages];
          return { content: JSON.stringify({ canvasId: 'c', title: 'T', nodes: [] }) };
        },
      },
    });

    await adapter.generateCanvasPayload({ prompt: 'canvas without language' });

    expect(capturedMessages[0]?.content).toContain('MUST be written in "pt-BR"');
  });
});

describe('G4 — schemaVersion contract', () => {
  it('stamps schemaVersion 1.0.0 on generated documents (provider omitted it)', async () => {
    const service = new CanvasPromptGenerationService({
      provider: new FakeProvider({
        canvasId: 'canvas-v',
        title: 'Versioned',
        nodes: [{ id: 'card-1', type: 'card', title: 'S', body: 'b' }],
      }),
    });

    const outcome = await service.generate('versioned canvas');

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) {
      throw new Error('expected success');
    }
    expect(outcome.document.schemaVersion).toBe('1.0.0');
  });

  it('stamps schemaVersion 1.0.0 on the emergency fallback document', async () => {
    const service = new CanvasPromptGenerationService({
      provider: new FakeProvider(null),
    });

    const outcome = await service.generate('fallback version');

    expect(outcome.ok).toBe(false);
    expect(outcome.document.schemaVersion).toBe('1.0.0');
  });
});
