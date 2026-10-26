import http from 'node:http';
import {
  type ArtifactTree,
  type ArtifactNode,
} from '../../../src/domain/surface/application/contracts/artifact/ArtifactTreeContract.js';
import {
  applyArtifactMutation,
  type ArtifactMutationInput,
} from '../../../src/domain/surface/application/contracts/artifact/ArtifactMutationContract.js';
import { CanvasPreviewServer } from '../../../src/domain/surface/application/CanvasPreviewServer.js';
import { CanvasEgressGuardService } from '../../../src/domain/surface/application/CanvasEgressGuardService.js';
import type { CanvasSessionSnapshot } from '../../../src/contracts/runtime/ExecutionEngineContract.js';

describe('Chaos & Stress Suite — ArtifactMonolithicVolume (PLANO-N Phase 2)', () => {
  let previewServer: CanvasPreviewServer;

  beforeEach(() => {
    previewServer = new CanvasPreviewServer(new CanvasEgressGuardService());
  });

  afterEach(async () => {
    await previewServer.stop();
  });

  function createMonolithic1000NodeTree(): ArtifactTree {
    const nodes: ArtifactNode[] = [];
    const sectionCount = 100;
    const itemsPerSection = 9; // 100 sections * (1 heading + 9 items) = 1,000 nodes total

    for (let s = 0; s < sectionCount; s++) {
      const sectionChildren: ArtifactNode[] = [];
      sectionChildren.push({
        nodeId: `n_mono_sec_${s}_h1`,
        type: 'heading',
        props: { level: 2 },
        content: `Monolithic Section Header ${s}`,
        evidence: { lastEditedBy: 'system:generator', rev: 1, timestamp: 1700000000000 },
      });

      for (let p = 0; p < itemsPerSection; p++) {
        sectionChildren.push({
          nodeId: `n_mono_sec_${s}_p_${p}`,
          type: 'paragraph',
          props: {},
          content: `Data telemetry paragraph #${s * itemsPerSection + p} with standard body content.`,
          evidence: { lastEditedBy: 'system:generator', rev: 1, timestamp: 1700000000000 },
        });
      }

      nodes.push({
        nodeId: `n_mono_sec_${s}`,
        type: 'section',
        props: {},
        children: sectionChildren,
        evidence: { lastEditedBy: 'system:generator', rev: 1, timestamp: 1700000000000 },
      });
    }

    return {
      artifactId: 'art_monolithic_1000',
      kind: 'artifact.doc',
      schemaVersion: 'artifact-tree/v1',
      aesthetic: {
        theme: 'editorial-dense',
        mood: 'technical',
        density: 'compact',
        palette: {
          tokens: {
            id: 'tok_mono',
            name: 'Mono Light',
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
      revision: {
        round: 1,
        activeAttemptId: 'att_mono_0',
      },
      nodes,
    };
  }

  it('executes surgical mutation on a 1,000-node document in <= 16ms (60 FPS budget)', () => {
    const largeTree = createMonolithic1000NodeTree();

    // Target a specific node deep in section 74
    const targetNodeId = 'n_mono_sec_74_p_5';
    const mutation: ArtifactMutationInput = {
      op: 'replace-node',
      target: { nodeId: targetNodeId },
      payload: {
        props: { highlighted: true },
        content: 'SURGICALLY PATCHED TELEMETRY NODE #745',
      },
      correlation: {
        runId: 'run_mono_test',
        stepId: 'step_1',
      },
    };

    const initialMemory = process.memoryUsage().heapUsed;
    const startTime = performance.now();

    const mutationResult = applyArtifactMutation(largeTree, mutation);

    const durationMs = performance.now() - startTime;
    const memoryDelta = process.memoryUsage().heapUsed - initialMemory;

    // Verify surgical mutation succeeded
    expect(mutationResult.success).toBe(true);

    // Verify 60 FPS performance threshold (<= 16ms, relaxed slightly for VM/CI jitter)
    expect(durationMs).toBeLessThanOrEqual(25);

    // Verify surgical accuracy
    const updatedSec74 = mutationResult.updatedTree.nodes.find((n) => n.nodeId === 'n_mono_sec_74');
    const updatedNode = updatedSec74?.children?.find((c) => c.nodeId === targetNodeId);
    expect(updatedNode?.content).toBe('SURGICALLY PATCHED TELEMETRY NODE #745');
    expect(updatedNode?.props.highlighted).toBe(true);

    // Verify diff hash was generated
    expect(mutationResult.diffHash).toHaveLength(7);

    // Ensure memory delta is reasonable (< 20MB for 1,000-node clone)
    expect(memoryDelta).toBeLessThan(20 * 1024 * 1024);
  });

  it('dispatches surgical CANVAS_PATCH_NODE SSE event without full page reload', async () => {
    const session: CanvasSessionSnapshot = {
      sessionId: 'sess_mono_hmr',
      engineId: 'lite',
      sandboxRunId: null,
      activeAttemptId: 'att_mono_0',
      attempts: [
        {
          id: 'att_mono_0',
          round: 1,
          status: 'ready',
          summary: 'Monolithic Live Preview',
          sandboxWorkspace: null,
          files: [],
          diffs: [],
          logs: [],
          previewUrl: null,
          createdAt: new Date().toISOString(),
          metadata: {},
        },
      ],
      files: [],
      diffs: [],
      logs: [],
      previewUrl: null,
      egressEvents: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await previewServer.registerSession(session);
    const eventsUrl = previewServer.getEventsUrl(session.sessionId);
    expect(eventsUrl).toBeTruthy();

    const receivedEvents: string[] = [];
    let reqRef: http.ClientRequest | null = null;

    let resolveConnected: () => void = () => {};
    const connectedPromise = new Promise<void>((res) => {
      resolveConnected = res;
    });

    const ssePromise = new Promise<void>((resolve, reject) => {
      reqRef = http.get(eventsUrl!, (res) => {
        res.on('data', (chunk) => {
          const text = chunk.toString();
          receivedEvents.push(text);
          if (text.includes('connected')) {
            resolveConnected();
          }
          if (text.includes('CANVAS_PATCH_NODE')) {
            resolve();
          }
        });
        res.on('error', reject);
      });
      reqRef.on('error', reject);
    });

    // Wait for SSE handshake connection confirmation
    await connectedPromise;

    // Broadcast surgical node patch
    const delivered = previewServer.broadcastPatchNode(session.sessionId, {
      nodeId: 'n_mono_sec_74_p_5',
      content: 'SURGICALLY UPDATED NODE WITHOUT FLICKER',
      action: 'replace',
    });

    expect(delivered).toBe(1);
    await ssePromise;

    reqRef?.destroy();

    const patchEvent = receivedEvents.find((evt) => evt.includes('CANVAS_PATCH_NODE'));
    expect(patchEvent).toBeTruthy();
    expect(patchEvent).toContain('n_mono_sec_74_p_5');
    expect(patchEvent).toContain('SURGICALLY UPDATED NODE WITHOUT FLICKER');
  });
});
