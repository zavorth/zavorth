import {
  isAgentOrigin,
  isHumanOrigin,
  createHumanUndoScope,
  formatCrdtDocumentName,
  parseCrdtDocumentName,
  CrdtCompactionPolicySchema,
  CrdtRoomEvictionPolicySchema,
  ActorAwarenessStateSchema,
  AGENT_ORIGIN_PREFIX,
} from '../../../src/domain/surface/application/contracts/crdt/CanvasCrdtContract.js';
import {
  artifactTreeToCrdtDoc,
  crdtDocToArtifactTree,
  roundtripArtifactTreeThroughCrdt,
  createMockCrdtDoc,
} from '../../../src/domain/surface/application/contracts/crdt/CanvasCrdtTransformer.js';
import type { ArtifactTree } from '../../../src/domain/surface/application/contracts/artifact/ArtifactTreeContract.js';

describe('CanvasCRDT Contracts & Transformer (PLANO-N Frente 2 / Passo 1)', () => {
  const sampleTree: ArtifactTree = {
    artifactId: 'art_crdt_doc_01',
    kind: 'artifact.doc',
    schemaVersion: 'artifact-tree/v1',
    aesthetic: {
      theme: 'brutalist',
      mood: 'technical',
      density: 'compact',
      palette: {
        tokens: {
          id: 'tok_brutal',
          name: 'Brutalist Monospace',
          color: { primary: '#000000', background: '#f5f5f5' },
          spacing: { unit: '6px' },
          typography: { fontSans: 'JetBrains Mono, monospace' },
          radius: { sm: '0px' },
          shadow: { sm: '4px 4px 0px #000' },
        },
      },
      typography: {
        scale: 'fluid',
        ratio: 1.33,
        fit: 'auto',
        scaleFloorPx: 12,
      },
      layout: {
        arrangement: 'flow',
        aspectRatios: ['16:9'],
      },
    },
    nodes: [
      {
        nodeId: 'n_sec0_h1_11aa22',
        type: 'heading',
        props: { level: 1 },
        content: 'Collaborative CRDT Foundation',
        evidence: {
          lastEditedBy: 'human:operator_1',
          rev: 1,
          timestamp: 1720000000000,
        },
      },
      {
        nodeId: 'n_sec0_p1_33bb44',
        type: 'paragraph',
        props: {},
        marks: ['bold'],
        content: 'Concurrent real-time editing with zero locks.',
        evidence: {
          lastEditedBy: 'agent:run_init',
          rev: 2,
          timestamp: 1720000001000,
        },
      },
      {
        nodeId: 'n_sec0_code1_55cc66',
        type: 'code',
        props: { language: 'typescript' },
        content: 'const ydoc = new Y.Doc();',
        evidence: {
          lastEditedBy: 'human:operator_2',
          rev: 3,
          timestamp: 1720000002000,
        },
      },
    ],
    revision: {
      activeAttemptId: 'att_crdt_01',
      diffHash: 'a1b2c3d',
    },
  };

  describe('Architectural Safeguards (1, 2, 3, 5)', () => {
    it('Safeguard 2: identifies agent transaction origins to prevent infinite loops / echoes', () => {
      expect(isAgentOrigin(`${AGENT_ORIGIN_PREFIX}run_123`)).toBe(true);
      expect(isAgentOrigin('agent:patch_service')).toBe(true);
      expect(isAgentOrigin('human:client_42')).toBe(false);
      expect(isAgentOrigin('user:alice')).toBe(false);
      expect(isAgentOrigin(null)).toBe(false);
      expect(isAgentOrigin(undefined)).toBe(false);

      expect(isHumanOrigin('human:client_42')).toBe(true);
      expect(isHumanOrigin('user:bob')).toBe(true);
      expect(isHumanOrigin('agent:run_123')).toBe(false);
      expect(isHumanOrigin(null)).toBe(false);
    });

    it('Safeguard 1: constructs human undo scopes isolated from agent mutations (Ctrl+Z disaster protection)', () => {
      const scope = createHumanUndoScope('client_session_99');
      expect(scope.trackedOrigins).toEqual(['client_session_99']);
      expect(scope.ignoredOrigins).toContain('agent:*');
    });

    it('Safeguard 3: validates compaction and tombstone GC policy parameters', () => {
      const defaultPolicy = CrdtCompactionPolicySchema.parse({});
      expect(defaultPolicy.compactIntervalMs).toBe(60_000);
      expect(defaultPolicy.maxUpdateCountBeforeCompaction).toBe(500);
      expect(defaultPolicy.enabled).toBe(true);
    });

    it('Safeguard 5: validates room eviction policy for graceful deallocation without memory leaks', () => {
      const defaultEviction = CrdtRoomEvictionPolicySchema.parse({});
      expect(defaultEviction.idleEvictionTimeoutMs).toBe(120_000); // 2 minutes
      expect(defaultEviction.persistBeforeDestroy).toBe(true);
    });

    it('formats and parses document descriptors deterministically', () => {
      const docName = formatCrdtDocumentName('tenant_alpha', 'doc_omega');
      expect(docName).toBe('tenant_alpha/doc_omega');

      const parsed = parseCrdtDocumentName(docName);
      expect(parsed).toEqual({ tenantId: 'tenant_alpha', documentId: 'doc_omega' });

      expect(parseCrdtDocumentName('invalid_format_without_slash')).toBeNull();
    });

    it('validates awareness state schemas for multi-cursor synchronization', () => {
      const awareness = {
        actorId: 'usr_charlie',
        displayName: 'Charlie Reviewer',
        role: 'operator',
        color: '#38bdf8',
        activeView: 'slide_2',
        selection: {
          nodeId: 'n_sec0_p1_33bb44',
          anchorOffset: 10,
          focusOffset: 25,
        },
        isTyping: true,
        clientTimestamp: 1720000010000,
      };

      const parsed = ActorAwarenessStateSchema.safeParse(awareness);
      expect(parsed.success).toBe(true);
    });
  });

  describe('Bidirectional Lossless Transformation (Passo 1)', () => {
    it('performs 100% identical roundtrip conversion: ArtifactTree -> CRDT -> ArtifactTree', () => {
      const { original, restored, isIdentical } = roundtripArtifactTreeThroughCrdt(sampleTree);

      expect(isIdentical).toBe(true);
      expect(restored.artifactId).toBe(original.artifactId);
      expect(restored.kind).toBe(original.kind);
      expect(restored.schemaVersion).toBe(original.schemaVersion);
      expect(restored.aesthetic.theme).toBe('brutalist');
      expect(restored.nodes).toHaveLength(3);
      expect(restored.nodes[0]?.nodeId).toBe(original.nodes[0]?.nodeId);
      expect(restored.nodes[1]?.content).toBe('Concurrent real-time editing with zero locks.');
      expect(restored.nodes[1]?.marks).toContain('bold');
      expect(restored.revision.activeAttemptId).toBe('att_crdt_01');
    });

    it('synchronizes rich-text node content through XML fragments', () => {
      const doc = artifactTreeToCrdtDoc(sampleTree);

      // Simulate concurrent human edit directly on XML fragment
      const targetNodeId = 'n_sec0_p1_33bb44';
      const fragment = doc.getXmlFragment(targetNodeId);
      expect(fragment.toString()).toBe('Concurrent real-time editing with zero locks.');

      fragment.insert(fragment.length, ' Updated by peer.');

      const result = crdtDocToArtifactTree(doc);
      expect(result.success).toBe(true);

      const updatedNode = result.tree.nodes.find((n) => n.nodeId === targetNodeId);
      expect(updatedNode?.content).toBe('Concurrent real-time editing with zero locks. Updated by peer.');
    });
  });

  describe('Safeguard 4: Resilient Degradation on Corrupted CRDT Nodes', () => {
    it('gracefully degrades invalid/corrupted nodes to UnsupportedNodeTypeBlock instead of throwing', () => {
      const doc = artifactTreeToCrdtDoc(sampleTree);
      const nodesArray = doc.getArray<Record<string, unknown>>('nodes');

      // Inject a corrupted node (invalid node type, malformed props, non-integer rev)
      const corruptedNode = {
        nodeId: 'n_corrupted_bad_node',
        type: 'non_existent_type_that_fails_schema',
        props: { invalid: null },
        content: 'Malformed network payload',
        evidence: {
          lastEditedBy: '', // fails min(1)
          rev: -5, // fails nonnegative()
          timestamp: -100, // fails nonnegative()
        },
      };

      nodesArray.push([corruptedNode]);

      // Execution MUST NOT throw an unhandled exception
      const result = crdtDocToArtifactTree(doc);

      expect(result.corruptedNodesCount).toBe(1);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.tree.nodes).toHaveLength(4);

      // Verify the 3 original nodes are still completely intact
      expect(result.tree.nodes[0]?.type).toBe('heading');
      expect(result.tree.nodes[1]?.type).toBe('paragraph');
      expect(result.tree.nodes[2]?.type).toBe('code');

      // Verify the 4th node gracefully degraded to 'unsupported'
      const degradedNode = result.tree.nodes[3];
      expect(degradedNode?.type).toBe('unsupported');
      expect(degradedNode?.nodeId).toBe('n_corrupted_bad_node');
      expect(degradedNode?.props['reason']).toBe('schema_validation_failed');
    });

    it('handles non-object corrupted array elements gracefully', () => {
      const doc = artifactTreeToCrdtDoc(sampleTree);
      const nodesArray = doc.getArray<unknown>('nodes');

      // Inject raw primitive string
      nodesArray.push(['raw_string_corruption']);

      const result = crdtDocToArtifactTree(doc);
      expect(result.corruptedNodesCount).toBe(1);
      expect(result.tree.nodes).toHaveLength(4);

      const degradedNode = result.tree.nodes[3];
      expect(degradedNode?.type).toBe('unsupported');
      expect(degradedNode?.nodeId).toMatch(/^n_unsupported_/);
    });

    it('destroys mock CRDT doc and prevents subsequent access', () => {
      const doc = createMockCrdtDoc();
      expect(doc.getMap('meta')).toBeDefined();
      doc.destroy();
      expect(() => doc.getMap('meta')).toThrow('Cannot access destroyed ICrdtDoc instance');
    });
  });
});
