import {
  ArtifactTreeSchema,
  validateArtifactTreeDepthAndCycles,
  type ArtifactTree,
  type ArtifactNode,
} from '../../../src/domain/surface/application/contracts/artifact/ArtifactTreeContract.js';
import {
  applyArtifactMutation,
  computeNodeContentHash,
  type ArtifactMutationInput,
} from '../../../src/domain/surface/application/contracts/artifact/ArtifactMutationContract.js';

describe('Chaos & Stress Suite — ArtifactChaosRace (PLANO-N Phase 2)', () => {
  function createBaseTree(): ArtifactTree {
    return {
      artifactId: 'art_doc_chaos_race',
      kind: 'artifact.doc',
      schemaVersion: 'artifact-tree/v1',
      aesthetic: {
        theme: 'editorial-dense',
        mood: 'technical',
        density: 'compact',
        palette: {
          tokens: {
            id: 'tok_default',
            name: 'Default Palette',
            color: { primary: '#0f172a', background: '#ffffff' },
            spacing: { unit: '4px' },
            typography: { fontSans: 'Inter, sans-serif' },
            radius: { sm: '4px' },
            shadow: { sm: '0 1px 2px rgba(0,0,0,0.05)' },
          },
        },
        typography: {
          scale: 'fluid',
          ratio: 1.25,
          fit: 'auto',
          scaleFloorPx: 11,
        },
        layout: {
          arrangement: 'flow',
          aspectRatios: ['16:9'],
        },
      },
      revision: {
        round: 1,
        activeAttemptId: 'att_race_0',
      },
      nodes: [
        {
          nodeId: 'n_root_sec_0',
          type: 'section',
          props: {},
          evidence: { lastEditedBy: 'system:seed', rev: 1, timestamp: 1700000000000 },
          children: [
            {
              nodeId: 'n_sec_h1_0',
              type: 'heading',
              props: { level: 1 },
              content: 'Concurrent Race Test Baseline',
              evidence: { lastEditedBy: 'system:seed', rev: 1, timestamp: 1700000000000 },
            },
            {
              nodeId: 'n_sec_p_0',
              type: 'paragraph',
              props: {},
              content: 'Initial text block for concurrent typing simulation.',
              evidence: { lastEditedBy: 'system:seed', rev: 1, timestamp: 1700000000000 },
            },
            {
              nodeId: 'n_sec_p_1',
              type: 'paragraph',
              props: {},
              content: 'Second paragraph subjected to concurrent mutations.',
              evidence: { lastEditedBy: 'system:seed', rev: 1, timestamp: 1700000000000 },
            },
          ],
        },
      ],
    };
  }

  function collectAllNodeIds(nodes: readonly ArtifactNode[]): string[] {
    const ids: string[] = [];
    for (const node of nodes) {
      ids.push(node.nodeId);
      if (node.children && node.children.length > 0) {
        ids.push(...collectAllNodeIds(node.children));
      }
    }
    return ids;
  }

  it('handles 50 concurrent async mutations while virtual cursor simulates continuous typing', async () => {
    let currentTree = createBaseTree();

    // Serialized mutex queue simulating agent/editor atomic write queue
    let queue = Promise.resolve();
    const applyQueuedMutation = (mutation: ArtifactMutationInput): Promise<void> => {
      queue = queue.then(async () => {
        // Microtask jitter simulating async I/O
        await new Promise((resolve) => setTimeout(resolve, Math.floor(Math.random() * 5)));
        const result = applyArtifactMutation(currentTree, mutation);
        if (result.success) {
          currentTree = result.updatedTree;
        }
      });
      return queue;
    };

    const typingMutations: Promise<void>[] = [];

    // Dispatch 50 concurrent async operations
    for (let i = 0; i < 50; i++) {
      const operationIndex = i;
      const promise = (async () => {
        // Simulate jitter before dispatching to the store
        await new Promise((resolve) => setTimeout(resolve, Math.floor(Math.random() * 8)));

        if (operationIndex % 3 === 0) {
          // Virtual cursor typing in paragraph 0
          await applyQueuedMutation({
            op: 'replace-node',
            target: { nodeId: 'n_sec_p_0' },
            payload: {
              content: `Typing stream keystroke ${operationIndex} ... active operator input.`,
            },
            correlation: {
              runId: 'run_chaos_race',
              stepId: `step_${operationIndex}`,
            },
          });
        } else if (operationIndex % 3 === 1) {
          // Agent insertion of a new paragraph
          const newNodeId = `n_sec_dynamic_${operationIndex}`;
          await applyQueuedMutation({
            op: 'insert-after',
            target: { nodeId: 'n_sec_p_1' },
            payload: {
              nodeId: newNodeId,
              type: 'paragraph',
              props: { generated: true },
              content: `Dynamically inserted paragraph #${operationIndex}`,
              evidence: {
                lastEditedBy: 'agent:writer',
                rev: 1,
                timestamp: Date.now(),
              },
            },
            correlation: {
              runId: 'run_chaos_race',
              stepId: `step_${operationIndex}`,
            },
          });
        } else {
          // Virtual cursor editing heading
          await applyQueuedMutation({
            op: 'replace-node',
            target: { nodeId: 'n_sec_h1_0' },
            payload: {
              content: `Concurrent Race Test Baseline [Revision ${operationIndex}]`,
            },
            correlation: {
              runId: 'run_chaos_race',
              stepId: `step_${operationIndex}`,
            },
          });
        }
      })();

      typingMutations.push(promise);
    }

    await Promise.all(typingMutations);
    await queue;

    // Validation 1: Zod schema validity
    const schemaValidation = ArtifactTreeSchema.safeParse(currentTree);
    expect(schemaValidation.success).toBe(true);

    // Validation 2: Depth and Cycle rejection
    const depthValidation = validateArtifactTreeDepthAndCycles(currentTree);
    expect(depthValidation.valid).toBe(true);

    // Validation 3: Zero duplicate node IDs
    const allIds = collectAllNodeIds(currentTree.nodes);
    const uniqueIds = new Set(allIds);
    expect(allIds.length).toBe(uniqueIds.size);

    // Validation 4: Zero orphaned nodes and expected node count
    // Base: 4 nodes + around 16 dynamic insertions
    expect(allIds.length).toBeGreaterThan(15);
    expect(currentTree.nodes[0]?.children?.length).toBeGreaterThan(5);
  });
});
