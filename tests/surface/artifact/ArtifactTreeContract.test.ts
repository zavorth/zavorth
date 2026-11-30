import {
  ArtifactTreeSchema,
  validateArtifactTreeDepthAndCycles,
  type ArtifactTree,
  type ArtifactNode,
} from '../../../src/domain/surface/application/contracts/artifact/ArtifactTreeContract.js';
import { computeCompositeNodeId } from '../../../src/domain/surface/application/contracts/artifact/ArtifactTreeNodeId.js';
import {
  applyArtifactMutation,
  computeNodeContentHash,
  type ArtifactMutationInput,
} from '../../../src/domain/surface/application/contracts/artifact/ArtifactMutationContract.js';
import {
  tiptapToArtifactNode,
  artifactNodeToTiptap,
  reconcileTreeFromTiptap,
  type ProseMirrorJsonNode,
} from '../../../src/domain/surface/application/contracts/artifact/TiptapArtifactTransformer.js';

describe('ArtifactTreeContract, MutationAlgebra & Tiptap Transformer (PLANO-N Phase 2 Step 1)', () => {
  const sampleTree: ArtifactTree = {
    artifactId: 'art_doc_sample',
    kind: 'artifact.doc',
    schemaVersion: 'artifact-tree/v1',
    aesthetic: {
      theme: 'editorial-dense',
      mood: 'technical',
      density: 'compact',
      palette: {
        tokens: {
          id: 'tok_light',
          name: 'Default Light',
          color: { primary: '#111827', background: '#ffffff' },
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
    nodes: [
      {
        nodeId: 'n_sec0_h0_4a1b8c',
        type: 'heading',
        props: { level: 1 },
        content: 'System Architecture Specification',
        evidence: {
          lastEditedBy: 'human:admin',
          rev: 1,
          timestamp: 1700000000000,
        },
      },
      {
        nodeId: 'n_sec0_p1_8f9a2c',
        type: 'paragraph',
        props: {},
        content: 'Zavorth Studio operates as a local-first live artifact workspace.',
        marks: ['bold'],
        dependsOn: ['n_sec0_h0_4a1b8c'],
        evidence: {
          lastEditedBy: 'agent:run_init',
          rev: 1,
          timestamp: 1700000000000,
        },
      },
    ],
    revision: {
      activeAttemptId: 'att_init_001',
    },
  };

  describe('ArtifactTreeContract & Zod Schema Validation', () => {
    it('validates a compliant ArtifactTree with schemaVersion artifact-tree/v1', () => {
      const parsed = ArtifactTreeSchema.safeParse(sampleTree);
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.kind).toBe('artifact.doc');
        expect(parsed.data.nodes.length).toBe(2);
      }
    });

    it('rejects an invalid ArtifactTree missing mandatory aesthetic tokens', () => {
      const invalidTree = {
        ...sampleTree,
        aesthetic: {
          theme: 'incomplete',
        },
      };
      const parsed = ArtifactTreeSchema.safeParse(invalidTree);
      expect(parsed.success).toBe(false);
    });

    it('computes deterministic composite node IDs with path, index and origin seed', () => {
      const id1 = computeCompositeNodeId('section_intro', 0, 'doc_seed');
      const id2 = computeCompositeNodeId('section_intro', 0, 'doc_seed');
      const idDiffIndex = computeCompositeNodeId('section_intro', 1, 'doc_seed');
      const idDiffSeed = computeCompositeNodeId('section_intro', 0, 'another_seed');

      expect(id1).toBe(id2);
      expect(id1).not.toBe(idDiffIndex);
      expect(id1).not.toBe(idDiffSeed);
      expect(id1.startsWith('n_section_intro_0_')).toBe(true);
    });

    it('enforces maximum AST depth constraint (maxDepth = 6)', () => {
      const depthCheck = validateArtifactTreeDepthAndCycles(sampleTree, 6);
      expect(depthCheck.valid).toBe(true);
      expect(depthCheck.maxEncounteredDepth).toBe(1);

      // Construct a tree exceeding depth 6
      let currentChild: ArtifactNode = {
        nodeId: 'n_deep_leaf',
        type: 'paragraph',
        props: {},
        content: 'Deepest leaf',
        evidence: { lastEditedBy: 'test', rev: 1, timestamp: 0 },
      };

      for (let i = 5; i >= 0; i--) {
        currentChild = {
          nodeId: `n_level_${i}`,
          type: 'section',
          props: {},
          children: [currentChild],
          evidence: { lastEditedBy: 'test', rev: 1, timestamp: 0 },
        };
      }

      const deepTree: ArtifactTree = {
        ...sampleTree,
        nodes: [currentChild],
      };

      const deepCheck = validateArtifactTreeDepthAndCycles(deepTree, 6);
      expect(deepCheck.valid).toBe(false);
      expect(deepCheck.error).toContain('Maximum AST depth exceeded');
    });

    it('detects and rejects cyclic references in the AST without call stack overflow', () => {
      const nodeA: ArtifactNode = {
        nodeId: 'n_cyclic_a',
        type: 'section',
        props: {},
        evidence: { lastEditedBy: 'test', rev: 1, timestamp: 0 },
      };

      const nodeB: ArtifactNode = {
        nodeId: 'n_cyclic_b',
        type: 'section',
        props: {},
        children: [nodeA],
        evidence: { lastEditedBy: 'test', rev: 1, timestamp: 0 },
      };

      // Create cycle A -> B -> A
      (nodeA as { children?: ArtifactNode[] }).children = [nodeB];

      const cyclicTree: ArtifactTree = {
        ...sampleTree,
        nodes: [nodeA],
      };

      const cycleCheck = validateArtifactTreeDepthAndCycles(cyclicTree, 6);
      expect(cycleCheck.valid).toBe(false);
      expect(cycleCheck.error).toContain('Cyclic reference detected');
    });
  });

  describe('ArtifactMutationContract & Atomic State Mutations', () => {
    it('applies surgical replace-node mutation and bumps revision and evidence rev', () => {
      const targetNode = sampleTree.nodes[1]!;
      const mutation: ArtifactMutationInput = {
        op: 'replace-node',
        target: { nodeId: targetNode.nodeId },
        payload: {
          content: 'Zavorth Studio operates as a resilient multi-renderer live canvas.',
        },
        correlation: {
          runId: 'run_mutation_42',
          stepId: 'step_1',
          diffHash: 'a1b2c3d',
        },
      };

      const result = applyArtifactMutation(sampleTree, mutation);
      expect(result.success).toBe(true);
      expect(result.diffHash.length).toBe(7);
      expect(result.previousAttemptId).toBe('att_init_001');

      const updatedNode = result.updatedTree.nodes[1]!;
      expect(updatedNode.nodeId).toBe(targetNode.nodeId);
      expect(updatedNode.content).toBe('Zavorth Studio operates as a resilient multi-renderer live canvas.');
      expect(updatedNode.evidence.lastEditedBy).toBe('agent:run_mutation_42');
      expect(updatedNode.evidence.rev).toBe(2);
    });

    it('enforces anti-stale assertion and rejects mutation when node hash does not match', () => {
      const targetNode = sampleTree.nodes[1]!;
      const realHash = computeNodeContentHash(targetNode);

      const staleMutation: ArtifactMutationInput = {
        op: 'replace-node',
        target: { nodeId: targetNode.nodeId },
        payload: { content: 'This should fail.' },
        assertion: {
          nodeId: targetNode.nodeId,
          expectedContentHash: 'stale_hash_mismatch',
        },
        correlation: {
          runId: 'run_stale_check',
          stepId: 'step_2',
        },
      };

      const result = applyArtifactMutation(sampleTree, staleMutation);
      expect(result.success).toBe(false);
      expect(result.error).toContain('Anti-stale failure');

      // Valid assertion succeeds
      const validMutation: ArtifactMutationInput = {
        ...staleMutation,
        assertion: {
          nodeId: targetNode.nodeId,
          expectedContentHash: realHash,
        },
      };
      const validResult = applyArtifactMutation(sampleTree, validMutation);
      expect(validResult.success).toBe(true);
    });

    it('applies insert-after and remove operations accurately', () => {
      const targetId = 'n_sec0_h0_4a1b8c';
      const newNode: ArtifactNode = {
        nodeId: 'n_sec0_p_new',
        type: 'paragraph',
        props: {},
        content: 'Newly inserted summary paragraph.',
        evidence: { lastEditedBy: 'agent:insert', rev: 1, timestamp: Date.now() },
      };

      const insertResult = applyArtifactMutation(sampleTree, {
        op: 'insert-after',
        target: { nodeId: targetId },
        payload: newNode,
        correlation: { runId: 'run_ins', stepId: 'step_ins' },
      });

      expect(insertResult.success).toBe(true);
      expect(insertResult.updatedTree.nodes.length).toBe(3);
      expect(insertResult.updatedTree.nodes[1]?.nodeId).toBe('n_sec0_p_new');

      // Remove the newly inserted node
      const removeResult = applyArtifactMutation(insertResult.updatedTree, {
        op: 'remove',
        target: { nodeId: 'n_sec0_p_new' },
        correlation: { runId: 'run_rem', stepId: 'step_rem' },
      });

      expect(removeResult.success).toBe(true);
      expect(removeResult.updatedTree.nodes.length).toBe(2);
      expect(removeResult.updatedTree.nodes.some((n) => n.nodeId === 'n_sec0_p_new')).toBe(false);
    });
  });

  describe('TiptapArtifactTransformer (Bidirectional ProseMirror Reconciliation)', () => {
    it('converts ProseMirror JSON node into ArtifactNode preserving lineage and props', () => {
      const pmParagraph: ProseMirrorJsonNode = {
        type: 'paragraph',
        attrs: { customAttr: 'value1' },
        content: [
          {
            type: 'text',
            text: 'Updated human paragraph via Tiptap.',
            marks: [{ type: 'bold' }],
          },
        ],
      };

      const targetId = 'n_sec0_p1_8f9a2c';
      const reconciled = tiptapToArtifactNode(pmParagraph, targetId, sampleTree, {
        userId: 'operator_dan',
      });

      expect(reconciled.nodeId).toBe(targetId);
      expect(reconciled.type).toBe('paragraph');
      expect(reconciled.content).toBe('Updated human paragraph via Tiptap.');
      expect(reconciled.marks).toContain('bold');
      expect(reconciled.evidence.lastEditedBy).toBe('human:operator_dan');
      expect(reconciled.evidence.rev).toBe(2); // Bumped from existing rev 1
      expect(reconciled.dependsOn).toEqual(['n_sec0_h0_4a1b8c']); // Preserved from sampleTree
    });

    it('converts ArtifactNode to ProseMirror JSON structure', () => {
      const node = sampleTree.nodes[1]!;
      const pmNode = artifactNodeToTiptap(node);

      expect(pmNode.type).toBe('paragraph');
      expect(pmNode.attrs?.nodeId).toBe(node.nodeId);
      expect(pmNode.content?.[0]?.text).toBe(node.content);
      expect(pmNode.content?.[0]?.marks?.[0]?.type).toBe('bold');
    });

    it('reconciles complete ProseMirror root doc back into ArtifactTree', () => {
      const rootPmDoc: ProseMirrorJsonNode = {
        type: 'doc',
        content: [
          {
            type: 'heading',
            attrs: { level: 1, nodeId: 'n_sec0_h0_4a1b8c' },
            content: [{ type: 'text', text: 'Renamed Title' }],
          },
          {
            type: 'paragraph',
            attrs: { nodeId: 'n_sec0_p1_8f9a2c' },
            content: [{ type: 'text', text: 'Second paragraph edited by operator.' }],
          },
        ],
      };

      const reconciledTree = reconcileTreeFromTiptap(rootPmDoc, sampleTree, {
        userId: 'operator_dan',
      });

      expect(reconciledTree.nodes.length).toBe(2);
      expect(reconciledTree.nodes[0]?.content).toBe('Renamed Title');
      expect(reconciledTree.nodes[1]?.content).toBe('Second paragraph edited by operator.');
      expect(reconciledTree.revision.previousAttemptId).toBe('att_init_001');
      expect(reconciledTree.aesthetic.theme).toBe('editorial-dense'); // Preserved aesthetic
    });
  });
});
