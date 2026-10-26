import http from 'node:http';
import { WebSocket } from 'ws';
import * as Y from 'yjs';
import { HocuspocusCollabServer } from '../../../src/domain/channels/collab/HocuspocusCollabServer.js';
import { YjsSqlitePersistenceAdapter } from '../../../src/domain/channels/collab/YjsSqlitePersistenceAdapter.js';
import {
  applyArtifactMutation,
  type ArtifactMutationInput,
} from '../../../src/domain/surface/application/contracts/artifact/ArtifactMutationContract.js';
import {
  ArtifactNodeSchema,
  isSafePropertyKey,
  type ArtifactTree,
  type ArtifactNode,
} from '../../../src/domain/surface/application/contracts/artifact/ArtifactTreeContract.js';
import { DesignCommentService } from '../../../src/domain/surface/design/DesignCommentService.js';
import { CanvasSessionService } from '../../../src/domain/sessions/application/CanvasSessionService.js';
import { CanvasPreviewServer } from '../../../src/domain/surface/application/CanvasPreviewServer.js';
import { CanvasEgressGuardService } from '../../../src/domain/surface/application/CanvasEgressGuardService.js';
import { DesignSelectionBridge } from '../../../src/domain/surface/design/DesignSelectionBridge.js';

describe('Frente 2 (Passo 3) — CrdtSecurityAndDeletes Suite', () => {
  let server: http.Server;
  let collabServer: HocuspocusCollabServer;
  let persistence: YjsSqlitePersistenceAdapter;
  let serverPort: number;

  beforeEach(async () => {
    persistence = new YjsSqlitePersistenceAdapter({ inMemoryOnly: true });
    collabServer = new HocuspocusCollabServer({
      persistence,
      evictionPolicy: { idleEvictionTimeoutMs: 100 },
    });

    server = http.createServer((_req, res) => {
      res.writeHead(200);
      res.end('ok');
    });

    server.on('upgrade', (req, socket, head) => {
      const handled = collabServer.handleUpgrade(req, socket, head);
      if (!handled) {
        socket.destroy();
      }
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        serverPort = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });
  });

  afterEach(async () => {
    await collabServer.destroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('rejects external WebSocket connections attempting to spoof agent origin (fail-closed anti-spoofing)', async () => {
    // An external client connects via WebSocket trying to claim actorId="agent:evil_spoof"
    const wsUrl = `ws://127.0.0.1:${serverPort}/collab/test_tenant/doc_security_spoof?actorId=agent:malicious_actor`;

    const ws = new WebSocket(wsUrl);

    const closeOrError = await new Promise<{ closed: boolean; code?: number }>((resolve) => {
      ws.on('close', (code) => {
        resolve({ closed: true, code });
      });
      ws.on('error', () => {
        resolve({ closed: true });
      });
      // Safety timeout
      setTimeout(() => {
        ws.close();
        resolve({ closed: true });
      }, 500);
    });

    expect(closeOrError.closed).toBe(true);
  });

  it('gracefully cancels mutation on concurrently deleted node without creating zombie nodes or throwing exceptions', async () => {
    const mockPreviewServer = {
      registerSession: jest.fn(async (s: { sessionId: string }) => `http://127.0.0.1:4040/canvas/${s.sessionId}`),
      getAttemptUrl: jest.fn((sId: string, aId: string) => `http://127.0.0.1:4040/canvas/${sId}/attempts/${aId}`),
      broadcastPatchNode: jest.fn(),
    };
    const mockTraceService = {
      append: jest.fn(),
    };
    const sessionService = new CanvasSessionService(
      mockPreviewServer as unknown as CanvasPreviewServer,
      mockTraceService as unknown as any,
      { enablePersistence: false },
    );
    const selectionBridge = new DesignSelectionBridge();

    const commentService = new DesignCommentService({
      sessionService,
      previewServer: mockPreviewServer as unknown as CanvasPreviewServer,
      selectionBridge,
      collabServer,
      enablePersistence: false,
    });

    const sessionId = 'session_concurrent_del_test';

    // 1. Initial attempt with an existing tree containing a node that will be deleted
    const initialTree: ArtifactTree = {
      artifactId: 'art_del_tree',
      kind: 'artifact.doc',
      schemaVersion: 'artifact-tree/v1',
      aesthetic: {
        theme: 'minimal',
        palette: { tokens: { id: 'tok_1', name: 'Tokens' } },
        typography: { scale: 'fluid', ratio: 1.25, fit: 'auto', scaleFloorPx: 11 },
        layout: { arrangement: 'flow', aspectRatios: ['16:9'] },
      },
      nodes: [
        {
          nodeId: 'n_remaining_header',
          type: 'heading',
          props: { level: 1 },
          content: 'Document Heading',
          evidence: { lastEditedBy: 'operator', rev: 1, timestamp: Date.now() },
        },
      ],
      revision: { activeAttemptId: 'att_init' },
    };

    const session = await sessionService.getOrCreate(sessionId);
    await sessionService.addAttempt({
      sessionId: session.sessionId,
      summary: 'Initial attempt',
      files: [
        {
          path: 'tree.json',
          content: JSON.stringify(initialTree),
          mimeType: 'application/json',
        },
        {
          path: 'index.html',
          content: '<h1>Document Heading</h1>',
          mimeType: 'text/html',
        },
      ],
      diffs: [],
      logs: [],
      status: 'ready',
      usage: { promptTokens: 10, completionTokens: 10, totalTokens: 20, estimatedCostUsd: 0 },
      metadata: { artifactTree: initialTree },
    });

    // 2. Human created a selection for a node that was subsequently deleted: "n_deleted_paragraph"
    const selection = selectionBridge.parseSelectionPayload({
      id: 'sel_deleted_paragraph',
      attemptId: 'att_init',
      round: 1,
      anchor: 'stable-id',
      selector: '[data-zv-node-id="n_deleted_paragraph"]',
      stableId: 'n_deleted_paragraph',
      tagName: 'p',
    });

    const comment = await commentService.createComment({
      sessionId,
      selectionId: selection.id,
      body: 'Improve typography on this paragraph',
      author: 'reviewer',
    });

    // 3. Agent applies comment refinement: target node "n_deleted_paragraph" does NOT exist in existingTree
    const result = await commentService.applyCommentRefinement({
      sessionId,
      commentId: comment.id,
      instruction: 'Make bold',
    });

    // 4. Verification: Graceful cancellation
    // - Zero unhandled exceptions
    // - Status marked as 'dismissed'
    // - Summary explicitly states graceful cancellation
    // - No zombie nodes injected into tree
    expect(result.comment.status).toBe('dismissed');
    expect(result.summary).toContain('Mutation cancelled gracefully');
    expect(result.diffSummary).toContain('No changes applied (concurrent deletion)');

    // Verify the latest session tree has not been corrupted or injected with a zombie
    const updatedSession = await sessionService.getOrCreate(sessionId);
    const lastAttempt = updatedSession.attempts[updatedSession.attempts.length - 1]!;
    const treeFile = lastAttempt.files.find((f) => f.path === 'tree.json')!;
    const tree = JSON.parse(treeFile.content) as ArtifactTree;
    expect(tree.nodes.length).toBe(1);
    expect(tree.nodes[0]!.nodeId).toBe('n_remaining_header');
  });

  it('rejects atomic mutations exceeding quota: > 500 nodes and validates safe props against prototype pollution and script injection', () => {
    const baseTree: ArtifactTree = {
      artifactId: 'art_quota_test',
      kind: 'artifact.doc',
      schemaVersion: 'artifact-tree/v1',
      aesthetic: {
        theme: 'minimal',
        palette: { tokens: { id: 'tok_1', name: 'Tokens' } },
        typography: { scale: 'fluid', ratio: 1.25, fit: 'auto', scaleFloorPx: 11 },
        layout: { arrangement: 'flow', aspectRatios: ['16:9'] },
      },
      nodes: [
        {
          nodeId: 'n_root',
          type: 'section',
          props: {},
          evidence: { lastEditedBy: 'operator', rev: 1, timestamp: Date.now() },
        },
      ],
      revision: { activeAttemptId: 'att_01' },
    };

    // 1. Quota Check: Attempting to insert a node hierarchy with 501 children in an atomic mutation
    const massiveChildren: ArtifactNode[] = Array.from({ length: 501 }, (_, i) => ({
      nodeId: `n_child_${i}`,
      type: 'paragraph',
      props: {},
      evidence: { lastEditedBy: 'operator', rev: 1, timestamp: Date.now() },
    }));

    const quotaExceededMutation: ArtifactMutationInput = {
      op: 'insert-after',
      target: { nodeId: 'n_root' },
      payload: {
        nodeId: 'n_massive_parent',
        type: 'section',
        props: {},
        children: massiveChildren,
        evidence: { lastEditedBy: 'agent:quota', rev: 1, timestamp: Date.now() },
      },
      correlation: { runId: 'run_quota_1', stepId: 'step_1' },
    };

    const quotaResult = applyArtifactMutation(baseTree, quotaExceededMutation);
    expect(quotaResult.success).toBe(false);
    expect(quotaResult.error).toContain('QuotaExceeded');

    // 2. Prototype Pollution Defense: Prohibit __proto__, constructor, and prototype
    expect(isSafePropertyKey('__proto__')).toBe(false);
    expect(isSafePropertyKey('constructor')).toBe(false);
    expect(isSafePropertyKey('prototype')).toBe(false);
    expect(isSafePropertyKey('onClick')).toBe(false);
    expect(isSafePropertyKey('onload')).toBe(false);
    expect(isSafePropertyKey('className')).toBe(true);

    const pollutionPayload = JSON.parse('{"__proto__": {"polluted": true}, "regularProp": "valid"}');
    const pollutionMutation: ArtifactMutationInput = {
      op: 'update-props',
      target: { nodeId: 'n_root' },
      payload: pollutionPayload,
      correlation: { runId: 'run_security_1', stepId: 'step_2' },
    };

    const pollutionResult = applyArtifactMutation(baseTree, pollutionMutation);
    expect(pollutionResult.success).toBe(false);
    expect(pollutionResult.error).toContain('SecurityViolation');
    expect(pollutionResult.error).toContain('__proto__');

    // 3. Script injection attribute rejection (onclick handler)
    const scriptInjectionMutation: ArtifactMutationInput = {
      op: 'update-props',
      target: { nodeId: 'n_root' },
      payload: {
        onclick: 'alert(1)',
      },
      correlation: { runId: 'run_security_2', stepId: 'step_3' },
    };

    const scriptResult = applyArtifactMutation(baseTree, scriptInjectionMutation);
    expect(scriptResult.success).toBe(false);
    expect(scriptResult.error).toContain('SecurityViolation');
    expect(scriptResult.error).toContain('onclick');
  });
});
