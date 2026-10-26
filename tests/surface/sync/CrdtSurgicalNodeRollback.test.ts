/**
 * CrdtSurgicalNodeRollback & E2E Pin Sync Tests (PLANO-N Frente 3 - Passo 3).
 *
 * Verifies:
 * 1. DDD Decoupling: WorkspaceCodeSyncService accepts IDiskSyncerPort via dependency injection.
 * 2. Surgical CRDT Node Rollback: DesignCommentService executes atomic ydoc.transact with
 *    origin 'agent:revert', restoring exclusively the targetNodeId from CompensatoryNodeSnapshot.
 * 3. Zero Whole-Room Restores: No SQLite full-room restoration or full HTML reloads triggered.
 * 4. Real-time Preview Patch Node: Emits CANVAS_PATCH_NODE (broadcastPatchNode) without reload.
 * 5. End-to-End Micro-Input Pipeline: UI commit triggers sandboxed code sync and captures snapshot.
 */

import * as fsp from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import * as Y from 'yjs';
import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import {
  WorkspaceRegistry,
  boundBinding,
  ephemeralBinding,
  SandboxedPathEnforcer,
} from '../../../src/domain/workspace/index.js';
import {
  WorkspaceCodeSyncService,
  type IDiskSyncerPort,
  DefaultDebouncedDiskSyncer,
} from '../../../src/domain/surface/application/sync/WorkspaceCodeSyncService.js';
import {
  createCompensatorySnapshot,
  type CompensatoryNodeSnapshot,
  type CodeSyncRequest,
} from '../../../src/domain/surface/application/contracts/sync/WorkspaceCodeSyncContract.js';
import {
  artifactTreeToCrdtDoc,
  crdtDocToArtifactTree,
} from '../../../src/domain/surface/application/contracts/crdt/CanvasCrdtTransformer.js';
import type { ArtifactTree } from '../../../src/domain/surface/application/contracts/artifact/ArtifactTreeContract.js';
import { DesignCommentService } from '../../../src/domain/surface/design/DesignCommentService.js';
import { DesignSelectionBridge } from '../../../src/domain/surface/design/DesignSelectionBridge.js';
import { CanvasSessionService } from '../../../src/domain/sessions/application/CanvasSessionService.js';
import type { CanvasPreviewServer } from '../../../src/domain/surface/application/CanvasPreviewServer.js';
import type { GlassBoxTraceService } from '../../../src/domain/observability/application/GlassBoxTraceService.js';
import type { HocuspocusCollabServer } from '../../../src/domain/channels/collab/HocuspocusCollabServer.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('CrdtSurgicalNodeRollback & E2E Pin Sync Suite (PLANO-N Frente 3 - Passo 3)', () => {
  let tmpDir = '';
  let registry: WorkspaceRegistry;
  let enforcer: SandboxedPathEnforcer;
  let tempStorageDir = '';

  const boundSessionId = 'sess-frente3-p3-bound';
  const ephemeralSessionId = 'sess-frente3-p3-ephemeral';

  beforeAll(async () => {
    tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'zavorth-frente3-p3-'));
    tempStorageDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'zavorth-p3-storage-'));

    registry = new WorkspaceRegistry();
    await registry.bindSession(boundSessionId, boundBinding(tmpDir, 'ws-frente3-p3'));
    await registry.bindSession(ephemeralSessionId, ephemeralBinding());

    enforcer = new SandboxedPathEnforcer({ registry });
  });

  afterAll(async () => {
    if (tmpDir) {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
    if (tempStorageDir) {
      await fsp.rm(tempStorageDir, { recursive: true, force: true });
    }
  });

  describe('1. DDD Architecture Port Decoupling (IDiskSyncerPort)', () => {
    it('accepts custom IDiskSyncerPort implementation via constructor dependency injection', () => {
      const scheduledKeys: string[] = [];
      const cancelledKeys: string[] = [];

      const mockDiskSyncer: IDiskSyncerPort = {
        schedule: jest.fn((key: string, syncFn: () => Promise<void> | void) => {
          scheduledKeys.push(key);
          void syncFn();
        }),
        flush: jest.fn(async () => {}),
        cancel: jest.fn((key: string) => {
          cancelledKeys.push(key);
        }),
        destroy: jest.fn(() => {}),
      };

      const syncService = new WorkspaceCodeSyncService({
        enforcer,
        diskSyncer: mockDiskSyncer,
      });

      expect(syncService.getDiskSyncer()).toBe(mockDiskSyncer);
    });

    it('uses DefaultDebouncedDiskSyncer when no custom syncer is provided', () => {
      const syncService = new WorkspaceCodeSyncService({ enforcer, debounceMs: 600 });
      const diskSyncer = syncService.getDiskSyncer();
      expect(diskSyncer).toBeInstanceOf(DefaultDebouncedDiskSyncer);
    });
  });

  describe('2. Surgical CRDT Node Rollback (Zero Whole-Room Restores)', () => {
    it('executes atomic CRDT transaction with origin "agent:revert", restoring solely targetNodeId', async () => {
      // 1. Setup mock Y.Doc with initial nodes
      const ydoc = new Y.Doc();
      const nodesArray = ydoc.getArray<Record<string, unknown>>('nodes');
      const metaMap = ydoc.getMap<string>('meta');

      const initialHeading = {
        nodeId: 'n_heading_1',
        type: 'heading' as const,
        props: { level: 1 },
        content: 'Original Title',
        evidence: {
          lastEditedBy: 'human:operator_1',
          rev: 1,
          timestamp: 1720000000000,
        },
      };
      const siblingNode = {
        nodeId: 'n_sibling_para',
        type: 'paragraph' as const,
        props: {},
        content: 'Untouched Sibling Content',
        evidence: {
          lastEditedBy: 'human:operator_1',
          rev: 1,
          timestamp: 1720000000000,
        },
      };

      const sampleAesthetic = {
        theme: 'brutalist',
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
          scale: 'fluid' as const,
          ratio: 1.33,
          fit: 'auto' as const,
          scaleFloorPx: 12,
        },
        layout: {
          arrangement: 'flow',
          aspectRatios: ['16:9' as const],
        },
      };

      nodesArray.push([initialHeading, siblingNode]);
      metaMap.set('artifactId', 'art_doc_1');

      // Populate XML fragment for initial heading
      const xmlFragment = ydoc.getXmlFragment('n_heading_1');
      const xmlText = new Y.XmlText();
      xmlFragment.insert(0, [xmlText]);
      xmlText.insert(0, 'Original Title');

      // Track transaction origins
      const recordedOrigins: unknown[] = [];
      ydoc.on('afterTransaction', (tr) => {
        recordedOrigins.push(tr.origin);
      });

      // 2. Mock collabServer returning a direct connection wrapper
      const mockDirect = {
        transact: jest.fn(async (fn: (doc: Y.Doc) => void) => {
          fn(ydoc);
        }),
        disconnect: jest.fn(async () => {}),
      };

      const mockCollabServer = {
        openAgentPeerConnection: jest.fn(async () => mockDirect),
        getDiskSyncer: () => new DefaultDebouncedDiskSyncer(500),
      };

      const mockPreviewServer = {
        registerSession: jest.fn(async () => 'http://127.0.0.1:4040'),
        getAttemptUrl: jest.fn(() => 'http://127.0.0.1:4040/attempt'),
        broadcastPatchNode: jest.fn(() => 1),
        broadcastPatch: jest.fn(() => 1),
      };

      const sessionService = new CanvasSessionService(
        asPartial<CanvasPreviewServer>(mockPreviewServer),
        asPartial<GlassBoxTraceService>({ append: jest.fn() }),
        { storageDir: tempStorageDir, enablePersistence: false },
      );

      const selectionBridge = new DesignSelectionBridge();

      const initialSession = await sessionService.create({
        sessionId: 'sess-crdt-rollback-test',
        summary: 'Initial attempt',
        files: [
          {
            path: 'tree.json',
            content: JSON.stringify({
              artifactId: 'art_doc_1',
              schemaVersion: 'artifact-tree/v1',
              kind: 'artifact.doc',
              aesthetic: sampleAesthetic,
              nodes: [initialHeading, siblingNode],
              revision: { activeAttemptId: 'att_1' },
            }),
            mimeType: 'application/json',
          },
          {
            path: 'index.html',
            content: '<h1 data-zv-id="n_heading_1">Original Title</h1><p data-zv-id="n_sibling_para">Untouched Sibling Content</p>',
            mimeType: 'text/html',
          },
        ],
      });

      const selection = selectionBridge.parseSelectionPayload({
        id: 'sel_target_node',
        attemptId: initialSession.activeAttemptId!,
        round: 1,
        anchor: 'stable-id',
        selector: '[data-zv-id="n_heading_1"]',
        stableId: 'n_heading_1',
        tagName: 'h1',
        rect: { x: 0, y: 0, width: 200, height: 40 },
      });

      const commentService = new DesignCommentService({
        sessionService,
        previewServer: asPartial<CanvasPreviewServer>(mockPreviewServer),
        collabServer: asPartial<HocuspocusCollabServer>(mockCollabServer),
        selectionBridge,
        enablePersistence: false,
      });

      // 3. Create and apply comment refinement (mutates heading to "Mutated Title")
      const comment = await commentService.createComment({
        sessionId: initialSession.sessionId,
        selectionId: selection.id,
        body: 'Change title to "Mutated Title"',
      });

      // Simulate concurrent edit on Y.Doc XML Fragment and node
      nodesArray.delete(0, 1);
      nodesArray.insert(0, [{ ...initialHeading, content: 'Mutated Title' }]);
      const headingFrag = ydoc.getXmlFragment('n_heading_1');
      headingFrag.delete(0, headingFrag.length);
      const mutatedText = new Y.XmlText();
      headingFrag.insert(0, [mutatedText]);
      mutatedText.insert(0, 'Mutated Title');

      await commentService.applyCommentRefinement({
        sessionId: initialSession.sessionId,
        commentId: comment.id,
        instruction: 'Mutated Title',
      });

      // 4. Execute Surgical Reversion
      const revertResult = await commentService.revertCommentRefinement(
        comment.id,
        initialSession.sessionId,
      );

      expect(revertResult.ok).toBe(true);
      expect(revertResult.comment.status).toBe('open');

      // 5. Verify atomic CRDT transaction origin 'agent:revert'
      expect(recordedOrigins).toContain('agent:revert');

      // 6. Verify solely targetNodeId was restored, and sibling node was preserved!
      const currentNodes = nodesArray.toArray();
      const restoredNode = currentNodes.find((n) => n['nodeId'] === 'n_heading_1');
      const preservedSibling = currentNodes.find((n) => n['nodeId'] === 'n_sibling_para');

      expect(restoredNode).toBeDefined();
      expect(restoredNode!['content']).toBe('Original Title');
      expect(preservedSibling).toBeDefined();
      expect(preservedSibling!['content']).toBe('Untouched Sibling Content');

      // 7. Verify XML fragment was restored
      expect(ydoc.getXmlFragment('n_heading_1').toString()).toBe('Original Title');

      // 8. Verify broadcastPatchNode was called with action 'replace' and NO whole-page reload
      expect(mockPreviewServer.broadcastPatchNode).toHaveBeenCalledWith(
        initialSession.sessionId,
        expect.objectContaining({
          nodeId: 'n_heading_1',
          action: 'replace',
          content: 'Original Title',
        }),
      );

      // CRITICAL: broadcastPatch (full HTML page refresh) MUST NOT be called!
      expect(mockPreviewServer.broadcastPatch).not.toHaveBeenCalled();
    });

    it('exposes revertComment alias identical to revertCommentRefinement', async () => {
      const mockPreview = {
        registerSession: jest.fn(async () => 'http://127.0.0.1:4040'),
        getAttemptUrl: jest.fn(() => 'http://127.0.0.1:4040/attempt'),
        broadcastPatchNode: jest.fn(() => 1),
        broadcastPatch: jest.fn(() => 1),
      };
      const { sessionService } = {
        sessionService: new CanvasSessionService(
          asPartial<CanvasPreviewServer>(mockPreview),
          asPartial<GlassBoxTraceService>({ append: jest.fn() }),
          { storageDir: tempStorageDir, enablePersistence: false },
        ),
      };
      const selectionBridge = new DesignSelectionBridge();
      const commentService = new DesignCommentService({
        sessionService,
        selectionBridge,
        enablePersistence: false,
      });

      const initialSession = await sessionService.create({
        sessionId: 'sess-alias-test',
        summary: 'Alias test',
        files: [{ path: 'index.html', content: '<div><span data-zv-id="n1">Hello</span></div>' }],
      });

      const sel = selectionBridge.parseSelectionPayload({
        id: 'sel_alias',
        tagName: 'span',
        stableId: 'n1',
      });

      const c = await commentService.createComment({
        sessionId: initialSession.sessionId,
        selectionId: sel.id,
        body: 'Update text',
      });

      await commentService.applyCommentRefinement({
        sessionId: initialSession.sessionId,
        commentId: c.id,
        instruction: 'World',
      });

      const res = await commentService.revertComment(c.id, initialSession.sessionId);
      expect(res.ok).toBe(true);
      expect(res.comment.status).toBe('open');
    });
  });

  describe('3. End-to-End Micro-Input Commit to WorkspaceCodeSyncService', () => {
    it('synchronizes committed micro-input patch to bound workspace file and rolls back surgically', async () => {
      const targetFilePath = path.join(tmpDir, 'HeroBanner.tsx');
      const initialCode = `import React from 'react';

export interface HeroProps {
  title: string;
}

export function HeroBanner({ title }: HeroProps) {
  return (
    <section className="hero-container">
      <h1 data-zv-node-id="hero-title" data-zv-id="hero-title" className="text-2xl font-bold">Welcome</h1>
      <p data-zv-id="hero-desc" className="text-base text-gray-400">Discover our platform</p>
    </section>
  );
}
`;
      await fsp.writeFile(targetFilePath, initialCode, 'utf8');

      const syncService = new WorkspaceCodeSyncService({
        enforcer,
        debounceMs: 500,
      });

      // 1. Commit micro-input text: "Build Faster with Zavorth"
      const syncReq: CodeSyncRequest = {
        sessionId: boundSessionId,
        targetFile: targetFilePath,
        patch: {
          nodeId: 'hero-title',
          componentPath: targetFilePath,
          content: 'Build Faster with Zavorth',
          action: 'replace',
        },
      };

      const syncResult = await syncService.syncNodeChange(syncReq, { immediate: true });
      expect(syncResult.success).toBe(true);
      expect(syncResult.status).toBe('SYNCED');
      expect(syncResult.compensatorySnapshot).toBeDefined();

      const snapshot = syncResult.compensatorySnapshot!;
      expect(snapshot.nodeId).toBe('hero-title');
      expect(snapshot.previousContent).toBe('Welcome');

      // Verify physical disk file updated with preserved imports and sibling nodes
      const updatedOnDisk = await fsp.readFile(targetFilePath, 'utf8');
      expect(updatedOnDisk).toContain('Build Faster with Zavorth');
      expect(updatedOnDisk).toContain('Discover our platform');
      expect(updatedOnDisk).toContain('export interface HeroProps');

      // 2. Apply surgical compensatory rollback
      const rollbackResult = await syncService.applyCompensatoryRollback(
        boundSessionId,
        targetFilePath,
        snapshot,
        { immediate: true },
      );

      expect(rollbackResult.success).toBe(true);
      expect(rollbackResult.status).toBe('SYNCED');

      // Verify file on disk restored cleanly byte-for-byte
      const restoredOnDisk = await fsp.readFile(targetFilePath, 'utf8');
      expect(restoredOnDisk).toBe(initialCode);
    });

    it('bypasses disk writes safely on ephemeral chat sessions (BLOCKED_EPHEMERAL -> BYPASSED_EPHEMERAL)', async () => {
      const syncService = new WorkspaceCodeSyncService({ enforcer });

      const ephemeralReq: CodeSyncRequest = {
        sessionId: ephemeralSessionId,
        targetFile: 'src/EphemeralComponent.tsx',
        patch: {
          nodeId: 'n_ephemeral',
          componentPath: 'src/EphemeralComponent.tsx',
          content: 'Pure chat mode text',
        },
      };

      const result = await syncService.syncNodeChange(ephemeralReq);
      expect(result.success).toBe(true);
      expect(result.status).toBe('BYPASSED_EPHEMERAL');
    });
  });
});
