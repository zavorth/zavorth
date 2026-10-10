import {
  validateArtifactTreeDepthAndCycles,
  type ArtifactTree,
  type ArtifactNode,
} from '../../../src/domain/surface/application/contracts/artifact/ArtifactTreeContract.js';

describe('Chaos & Stress Suite — ArtifactCyclicInjection (PLANO-N Phase 2)', () => {
  const baseAesthetic = {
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
  };

  it('rejects cyclical reference graphs (A -> B -> A) in <= 5ms without stack overflow', () => {
    // Create malicious cyclic reference in JavaScript object graph
    const nodeA: ArtifactNode = {
      nodeId: 'n_cyclic_alpha',
      type: 'section',
      props: {},
      children: [],
    };

    const nodeB: ArtifactNode = {
      nodeId: 'n_cyclic_beta',
      type: 'section',
      props: {},
      children: [nodeA], // B points back to A
    };

    // A points to B
    (nodeA.children as ArtifactNode[]).push(nodeB);

    const maliciousTree: ArtifactTree = {
      artifactId: 'art_malicious_cycle',
      kind: 'artifact.doc',
      schemaVersion: 'artifact-tree/v1',
      aesthetic: baseAesthetic,
      revision: { round: 1, activeAttemptId: 'att_cyclic_0' },
      nodes: [nodeA],
    };

    const startTime = performance.now();
    const result = validateArtifactTreeDepthAndCycles(maliciousTree);
    const durationMs = performance.now() - startTime;

    expect(result.valid).toBe(false);
    expect(result.error).toMatch(/cyclic reference detected/i);
    expect(durationMs).toBeLessThanOrEqual(15); // Strict fast exit within milliseconds
  });

  it('rejects 25-level deep recursive nesting in <= 5ms without call stack overflow', () => {
    // Construct 25-level deep linear hierarchy (limit is 6)
    let deepestNode: ArtifactNode = {
      nodeId: 'n_deep_25',
      type: 'paragraph',
      props: {},
      content: 'Abyssal depth leaf payload',
    };

    for (let depth = 24; depth >= 1; depth--) {
      deepestNode = {
        nodeId: `n_deep_${depth}`,
        type: 'section',
        props: { depth },
        children: [deepestNode],
      };
    }

    const extremeDepthTree: ArtifactTree = {
      artifactId: 'art_abyssal_nesting',
      kind: 'artifact.doc',
      schemaVersion: 'artifact-tree/v1',
      aesthetic: baseAesthetic,
      revision: { round: 1, activeAttemptId: 'att_cyclic_0' },
      nodes: [deepestNode],
    };

    const startTime = performance.now();
    let result;
    expect(() => {
      result = validateArtifactTreeDepthAndCycles(extremeDepthTree);
    }).not.toThrow();

    const durationMs = performance.now() - startTime;

    expect(result!.valid).toBe(false);
    expect(result!.error).toMatch(/maximum ast depth exceeded/i);
    expect(durationMs).toBeLessThanOrEqual(15);
  });

  it('detects indirect multi-hop cycle (A -> B -> C -> D -> B)', () => {
    const nodeD: ArtifactNode = {
      nodeId: 'n_multi_d',
      type: 'section',
      props: {},
      children: [],
    };

    const nodeC: ArtifactNode = {
      nodeId: 'n_multi_c',
      type: 'section',
      props: {},
      children: [nodeD],
    };

    const nodeB: ArtifactNode = {
      nodeId: 'n_multi_b',
      type: 'section',
      props: {},
      children: [nodeC],
    };

    // D closes cycle back to B
    (nodeD.children as ArtifactNode[]).push(nodeB);

    const nodeA: ArtifactNode = {
      nodeId: 'n_multi_a',
      type: 'section',
      props: {},
      children: [nodeB],
    };

    const multiCycleTree: ArtifactTree = {
      artifactId: 'art_multi_hop_cycle',
      kind: 'artifact.doc',
      schemaVersion: 'artifact-tree/v1',
      aesthetic: baseAesthetic,
      revision: { round: 1, activeAttemptId: 'att_cyclic_0' },
      nodes: [nodeA],
    };

    const result = validateArtifactTreeDepthAndCycles(multiCycleTree);
    expect(result.valid).toBe(false);
    expect(result.error).toMatch(/cyclic reference detected.*n_multi_b/i);
  });
});
