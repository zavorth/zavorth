/**
 * VisualArtifactTool tests â€” the agentâ†’drawer contract: governance effect
 * ('presentation', no boundary), payload validation (canvas node schemas),
 * and session persistence through CanvasSessionService.
 */

import { describe, expect, it, afterAll } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { VisualArtifactTool } from '../../../../src/domain/ecosystem/tools/VisualArtifactTool.js';
import { CanvasSessionService } from '../../../../src/domain/sessions/application/CanvasSessionService.js';
import { CanvasPreviewServer } from '../../../../src/domain/surface/application/CanvasPreviewServer.js';
import { GlassBoxTraceService } from '../../../../src/domain/observability/application/GlassBoxTraceService.js';
import { ToolEffectRegistry } from '../../../../src/domain/ecosystem/tools/governance/ToolEffectRegistry.js';

const VALID_NODE = { id: 'intro', type: 'card', title: 'Port audit', body: '3 listeners.' };

/** Isolated service: fresh in-memory state, storage parked in an ephemeral OS temp dir. */
function createIsolatedService(): CanvasSessionService {
  const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vat-tool-'));
  return new CanvasSessionService(
    new CanvasPreviewServer(),
    new GlassBoxTraceService(),
    { storageDir, enablePersistence: false },
  );
}
const VALID_DOCUMENT = {
  schemaVersion: '1.0.0',
  canvasId: 'artifact-x',
  title: 'Network port audit',
  nodes: [VALID_NODE],
};

describe('emit_visual_artifact â€” governance effect', () => {
  it('registers under the presentation level with no governance boundary', () => {
    const registry = new ToolEffectRegistry();
    const descriptor = registry.resolve('emit_visual_artifact');
    expect(descriptor.level).toBe('presentation');
    expect(descriptor.requiresEffectBoundary).toBe(false);
    expect(descriptor.safeObservation).toBe(false);
    expect(descriptor.operation).toBe('emit visual artifact to the studio drawer');
  });
});

describe('VisualArtifactTool â€” input validation', () => {
  it('rejects an empty title', async () => {
    const tool = new VisualArtifactTool({ service: createIsolatedService() });
    await expect(tool.execute({ title: '  ', kind: 'chart', payload: { nodes: [VALID_NODE] } })).rejects.toThrow(
      'non-empty title',
    );
  });

  it('rejects an unknown kind', async () => {
    const tool = new VisualArtifactTool({ service: createIsolatedService() });
    await expect(tool.execute({ title: 'T', kind: 'spreadsheet', payload: { nodes: [VALID_NODE] } })).rejects.toThrow(
      'kind to be one of',
    );
  });

  it('rejects empty or missing payload nodes', async () => {
    const tool = new VisualArtifactTool({ service: createIsolatedService() });
    await expect(tool.execute({ title: 'T', kind: 'chart', payload: { nodes: [] } })).rejects.toThrow(
      'non-empty array of canvas nodes',
    );
    await expect(tool.execute({ title: 'T', kind: 'chart' })).rejects.toThrow('payload.nodes');
  });

  it('rejects nodes that violate the governed canvas schemas', async () => {
    const tool = new VisualArtifactTool({ service: createIsolatedService() });
    await expect(
      tool.execute({ title: 'T', kind: 'chart', payload: { nodes: [{ id: 'x', type: 'quantum' }] } }),
    ).rejects.toThrow('not a valid canvas node');
  });
});

describe('VisualArtifactTool — persistence through the canvas session', () => {
  const servicesToDispose: CanvasSessionService[] = [];

  afterEach(async () => {
    for (const s of servicesToDispose) {
      await s.dispose();
    }
    servicesToDispose.length = 0;
  });

  it('persists the artifact document and exposes it as the latest visual artifact', async () => {
    const service = new CanvasSessionService(undefined, undefined, { enablePersistence: false });
    servicesToDispose.push(service);
    const tool = new VisualArtifactTool({ service });
    const summary = await tool.execute({
      title: 'Network port audit',
      kind: 'chart',
      payload: { nodes: [VALID_NODE] },
    });

    expect(summary).toContain('Visual artifact emitted to the Studio drawer');
    expect(summary).toContain('Network port audit');

    const session = await service.getOrCreate(null);
    const latest = service.getLatestVisualArtifact(session.sessionId);
    expect(latest).not.toBeNull();
    expect(latest?.title).toBe('Network port audit');
    expect(latest?.kind).toBe('chart');
    expect((latest?.document as { nodes?: unknown[] }).nodes).toHaveLength(1);
  });

  it('creates the session on demand when no session_id is provided', async () => {
    const service = new CanvasSessionService(undefined, undefined, { enablePersistence: false });
    servicesToDispose.push(service);
    const tool = new VisualArtifactTool({ service });
    await tool.execute({ title: 'T', kind: 'table', payload: { nodes: [VALID_NODE] } });
    expect(service.list().length).toBe(1);
  });
});

describe('VisualArtifactTool — semantic kind judge (FASE 4)', () => {
  const servicesToDispose: CanvasSessionService[] = [];

  afterEach(async () => {
    for (const s of servicesToDispose) {
      await s.dispose();
    }
    servicesToDispose.length = 0;
  });

  it('classifies the kind from the payload when kind is omitted', async () => {
    const service = new CanvasSessionService(undefined, undefined, { enablePersistence: false });
    servicesToDispose.push(service);
    const tool = new VisualArtifactTool({ service });
    const summary = await tool.execute({
      title: 'Weekly performance',
      payload: {
        nodes: [{ id: 'm1', type: 'metric', label: 'Latency', value: 42, unit: 'ms' }],
      },
    });

    expect(summary).toContain('classified "chart" from the payload evidence');
    const session = await service.getOrCreate(null);
    const latest = service.getLatestVisualArtifact(session.sessionId);
    expect(latest?.kind).toBe('chart');
  });

  it('respects a specific kind requested by the caller', async () => {
    const service = new CanvasSessionService(undefined, undefined, { enablePersistence: false });
    servicesToDispose.push(service);
    const tool = new VisualArtifactTool({ service });
    const summary = await tool.execute({
      title: 'Narrative',
      kind: 'chart',
      payload: { nodes: [VALID_NODE] },
    });

    expect(summary).not.toContain('Kind judge');
    const session = await service.getOrCreate(null);
    const latest = service.getLatestVisualArtifact(session.sessionId);
    expect(latest?.kind).toBe('chart');
  });

  it('overrides a generic document intent when the payload shows structural evidence', async () => {
    const service = new CanvasSessionService(undefined, undefined, { enablePersistence: false });
    servicesToDispose.push(service);
    const tool = new VisualArtifactTool({ service });
    const summary = await tool.execute({
      title: 'Weekly performance',
      kind: 'document',
      payload: {
        nodes: [{ id: 'm1', type: 'metric', label: 'Latency', value: 42, unit: 'ms' }],
      },
    });

    expect(summary).toContain('overridden to "chart"');
    const session = await service.getOrCreate(null);
    const latest = service.getLatestVisualArtifact(session.sessionId);
    expect(latest?.kind).toBe('chart');
  });
});
