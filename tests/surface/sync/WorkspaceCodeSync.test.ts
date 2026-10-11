/**
 * WorkspaceCodeSync Tests (PLANO-N Frente 3 - Passo 1).
 * Validates sandboxed workspace integration, ephemeral bypass,
 * node-level compensatory rollback, debounced disk throttling, and syntax verification.
 */

import * as fsp from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import {
  WorkspaceRegistry,
  boundBinding,
  ephemeralBinding,
  SandboxedPathEnforcer,
} from '../../../src/domain/workspace/index.js';
import {
  type ArtifactTree,
  type ArtifactNode,
} from '../../../src/domain/surface/application/contracts/artifact/ArtifactTreeContract.js';
import {
  WorkspaceCodeSyncService,
} from '../../../src/domain/surface/application/sync/WorkspaceCodeSyncService.js';
import {
  type CodeSyncRequest,
  createCompensatorySnapshot,
  safeParseCodeSyncRequest,
  safeParseCompensatorySnapshot,
} from '../../../src/domain/surface/application/contracts/sync/WorkspaceCodeSyncContract.js';

describe('WorkspaceCodeSyncService (PLANO-N Frente 3 - Passo 1)', () => {
  let tmpDir = '';
  let registry: WorkspaceRegistry;
  let enforcer: SandboxedPathEnforcer;
  let service: WorkspaceCodeSyncService;

  const boundSessionId = 'sess-bound-dev';
  const ephemeralSessionId = 'sess-ephemeral-chat';

  beforeAll(async () => {
    tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'zavorth-frente3-sync-'));
    registry = new WorkspaceRegistry();

    await registry.bindSession(boundSessionId, boundBinding(tmpDir, 'ws-bound-dev'));
    await registry.bindSession(ephemeralSessionId, ephemeralBinding());

    enforcer = new SandboxedPathEnforcer({ registry });
    service = new WorkspaceCodeSyncService({ enforcer, debounceMs: 500 });
  });

  afterAll(async () => {
    if (tmpDir) {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });

  function createSampleArtifactTree(): ArtifactTree {
    return {
      artifactId: 'art_tree_test',
      kind: 'artifact.doc',
      schemaVersion: 'artifact-tree/v1',
      aesthetic: {
        theme: 'editorial-dense',
        mood: 'technical',
        density: 'compact',
        palette: {
          tokens: {
            id: 'tok_dark',
            name: 'Default Dark',
            color: { primary: '#f3f4f6', background: '#090a0f' },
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
          nodeId: 'n_hero_heading',
          type: 'heading',
          content: 'Original Title',
          props: { level: 1 },
          evidence: { lastEditedBy: 'operator', rev: 1, timestamp: Date.now() },
        },
        {
          nodeId: 'n_sub_text',
          type: 'paragraph',
          content: 'Original Subtitle',
          props: { muted: true },
          evidence: { lastEditedBy: 'operator', rev: 1, timestamp: Date.now() },
        },
      ],
      revision: {
        activeAttemptId: 'att_init_001',
      },
    };
  }

  it('bypasses disk writes in ephemeral sessions with BYPASSED_EPHEMERAL', async () => {
    const request: CodeSyncRequest = {
      sessionId: ephemeralSessionId,
      targetFile: 'tree.json',
      patch: {
        nodeId: 'n_hero_heading',
        componentPath: 'tree.json',
        content: 'Should not be written to disk',
      },
    };

    const result = await service.syncNodeChange(request, { immediate: true });

    expect(result.success).toBe(true);
    expect(result.status).toBe('BYPASSED_EPHEMERAL');
    if (result.status === 'BYPASSED_EPHEMERAL') {
      expect(result.sessionId).toBe(ephemeralSessionId);
      expect(result.reason).toContain('ephemeral');
    }

    // Verify zero disk files exist in tmpDir
    const files = await fsp.readdir(tmpDir);
    expect(files.filter((f) => f === 'tree.json').length).toBe(0);
  });

  it('blocks directory traversal attempts with BLOCKED_SECURITY via SandboxedPathEnforcer', async () => {
    const request: CodeSyncRequest = {
      sessionId: boundSessionId,
      targetFile: '../../escape_attempt.json',
      patch: {
        nodeId: 'n_hero_heading',
        componentPath: 'escape.json',
        content: 'Malicious escape',
      },
    };

    const result = await service.syncNodeChange(request, { immediate: true });

    expect(result.success).toBe(false);
    expect(result.status).toBe('BLOCKED_SECURITY');
    if (result.status === 'BLOCKED_SECURITY') {
      expect(result.verdict.verdict).not.toBe('ALLOWED');
    }
  });

  it('executes surgical node mutation on disk and captures node-level compensatory snapshot', async () => {
    const targetFilePath = path.join(tmpDir, 'tree.json');
    const initialTree = createSampleArtifactTree();
    await fsp.writeFile(targetFilePath, JSON.stringify(initialTree, null, 2), 'utf8');

    const request: CodeSyncRequest = {
      sessionId: boundSessionId,
      targetFile: 'tree.json',
      patch: {
        nodeId: 'n_hero_heading',
        componentPath: 'tree.json',
        content: 'Refined Title',
        props: { level: 1, highlighted: true },
      },
    };

    const result = await service.syncNodeChange(request, { immediate: true });

    expect(result.success).toBe(true);
    expect(result.status).toBe('SYNCED');
    if (result.status === 'SYNCED') {
      expect(result.diffHash).toBeDefined();
      expect(result.diffHash.length).toBeGreaterThanOrEqual(1);
      expect(result.compensatorySnapshot).toBeDefined();
      expect(result.compensatorySnapshot?.nodeId).toBe('n_hero_heading');
      expect(result.compensatorySnapshot?.previousContent).toBe('Original Title');
      expect(result.compensatorySnapshot?.previousProps).toEqual({ level: 1 });
    }

    // Verify disk content
    const updatedRaw = await fsp.readFile(targetFilePath, 'utf8');
    const updatedTree = JSON.parse(updatedRaw) as ArtifactTree;

    const heroNode = updatedTree.nodes.find((n) => n.nodeId === 'n_hero_heading');
    const subNode = updatedTree.nodes.find((n) => n.nodeId === 'n_sub_text');

    expect(heroNode?.content).toBe('Refined Title');
    expect(heroNode?.props).toEqual({ level: 1, highlighted: true });

    // Sibling node B must remain completely intact
    expect(subNode?.content).toBe('Original Subtitle');
    expect(subNode?.props).toEqual({ muted: true });
  });

  it('executes surgical node rollback without touching concurrent sibling edits', async () => {
    const targetFilePath = path.join(tmpDir, 'tree.json');

    // 1. Operator concurrently edits sibling node 'n_sub_text'
    const requestSibling: CodeSyncRequest = {
      sessionId: boundSessionId,
      targetFile: 'tree.json',
      patch: {
        nodeId: 'n_sub_text',
        componentPath: 'tree.json',
        content: 'Concurrent edit by Human Operator',
        props: { muted: false, verified: true },
      },
    };
    const siblingResult = await service.syncNodeChange(requestSibling, { immediate: true });
    expect(siblingResult.success).toBe(true);

    // 2. Roll back only 'n_hero_heading' to its compensatory snapshot
    const compensatorySnapshot = createCompensatorySnapshot('n_hero_heading', 'Original Title', { level: 1 });

    const rollbackResult = await service.applyCompensatoryRollback(
      boundSessionId,
      'tree.json',
      compensatorySnapshot,
      { immediate: true },
    );

    expect(rollbackResult.success).toBe(true);
    expect(rollbackResult.status).toBe('SYNCED');

    // 3. Inspect tree on disk
    const rawRestored = await fsp.readFile(targetFilePath, 'utf8');
    const restoredTree = JSON.parse(rawRestored) as ArtifactTree;

    const heroNode = restoredTree.nodes.find((n) => n.nodeId === 'n_hero_heading');
    const subNode = restoredTree.nodes.find((n) => n.nodeId === 'n_sub_text');

    // Hero node successfully rolled back to original
    expect(heroNode?.content).toBe('Original Title');
    expect(heroNode?.props).toEqual({ level: 1 });

    // Concurrent sibling node edit is 100% PRESERVED
    expect(subNode?.content).toBe('Concurrent edit by Human Operator');
    expect(subNode?.props).toEqual({ muted: false, verified: true });
  });

  it('throttles disk writes via DebouncedDiskSyncer until flushed', async () => {
    const targetFilePath = path.join(tmpDir, 'debounced_tree.json');
    const tree = createSampleArtifactTree();
    await fsp.writeFile(targetFilePath, JSON.stringify(tree, null, 2), 'utf8');

    const request: CodeSyncRequest = {
      sessionId: boundSessionId,
      targetFile: 'debounced_tree.json',
      patch: {
        nodeId: 'n_hero_heading',
        componentPath: 'debounced_tree.json',
        content: 'Throttled Title Edit',
      },
    };

    // Call without immediate: true
    const result = await service.syncNodeChange(request, { immediate: false });
    expect(result.success).toBe(true);
    expect(result.status).toBe('SYNCED');

    // Read immediately: should still be the original title (unflushed)
    const rawBeforeFlush = await fsp.readFile(targetFilePath, 'utf8');
    const parsedBefore = JSON.parse(rawBeforeFlush) as ArtifactTree;
    expect(parsedBefore.nodes[0]?.content).toBe('Original Title');

    // Flush debounce using session and target file
    await service.flush(boundSessionId, 'debounced_tree.json');

    // Read after flush: must be persisted
    const rawAfterFlush = await fsp.readFile(targetFilePath, 'utf8');
    const parsedAfter = JSON.parse(rawAfterFlush) as ArtifactTree;
    expect(parsedAfter.nodes[0]?.content).toBe('Throttled Title Edit');
  });

  it('validates syntax and rejects corrupted content before disk write', () => {
    // Valid JSON
    expect(service.validateSyntax('{"foo": "bar"}', 'file.json').valid).toBe(true);

    // Corrupted JSON
    const invalidJson = service.validateSyntax('{"foo": ', 'file.json');
    expect(invalidJson.valid).toBe(false);
    expect(invalidJson.error).toBeDefined();

    // Valid TSX
    const validTsx = `
      import React from 'react';
      export function Button({ label }: { label: string }) {
        return <button className="btn">{label}</button>;
      }
    `;
    expect(service.validateSyntax(validTsx, 'Button.tsx').valid).toBe(true);

    // Malformed TSX (mismatched brackets)
    const malformedTsx = `
      export function Broken() {
        return <div>Missing closing brace;
    `;
    const checkMalformed = service.validateSyntax(malformedTsx, 'Broken.tsx');
    expect(checkMalformed.valid).toBe(false);

    // Valid HTML
    expect(service.validateSyntax('<div><p>Hello</p></div>', 'index.html').valid).toBe(true);

    // Invalid HTML
    expect(service.validateSyntax('plain text with no tags', 'index.html').valid).toBe(false);
  });

  it('returns TARGET_NOT_FOUND when target node does not exist in tree', async () => {
    const request: CodeSyncRequest = {
      sessionId: boundSessionId,
      targetFile: 'tree.json',
      patch: {
        nodeId: 'n_non_existent_node_999',
        componentPath: 'tree.json',
        content: 'Ghost node',
      },
    };

    const result = await service.syncNodeChange(request, { immediate: true });
    expect(result.success).toBe(false);
    expect(result.status).toBe('TARGET_NOT_FOUND');
  });

  it('validates safeParse helpers in contract', () => {
    const validSnapshot = createCompensatorySnapshot('n_test', 'content', { a: 1 });
    expect(safeParseCompensatorySnapshot(validSnapshot).success).toBe(true);

    const invalidSnapshot = { nodeId: '', diffHash: '' };
    expect(safeParseCompensatorySnapshot(invalidSnapshot).success).toBe(false);

    const validReq: CodeSyncRequest = {
      sessionId: 'sess',
      targetFile: 'file.json',
      patch: { nodeId: 'n1', componentPath: 'file.json' },
    };
    expect(safeParseCodeSyncRequest(validReq).success).toBe(true);

    const invalidReq = { sessionId: '' };
    expect(safeParseCodeSyncRequest(invalidReq).success).toBe(false);
  });
});
