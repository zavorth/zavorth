import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CanvasSessionService,
} from '../../src/services/CanvasSessionService.js';
import type { CanvasPreviewServer } from '../../src/services/CanvasPreviewServer.js';
import type { GlassBoxTraceService } from '../../src/services/GlassBoxTraceService.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function createMocks() {
  const previewServer = {
    registerSession: jest.fn(async (session: { sessionId: string }) => `http://127.0.0.1:4040/canvas/${session.sessionId}`),
    getAttemptUrl: jest.fn((sessionId: string, attemptId: string) => `http://127.0.0.1:4040/canvas/${sessionId}/attempts/${attemptId}`),
    getDiagnostics: jest.fn(() => ({
      running: true,
      baseUrl: 'http://127.0.0.1:4040',
      sessionCount: 1,
      ttlMs: 1800000,
      maxSessions: 10,
    })),
  };

  const traceService = {
    append: jest.fn(),
  };

  return {
    previewServer: asPartial<CanvasPreviewServer>(previewServer),
    traceService: asPartial<GlassBoxTraceService>(traceService),
  };
}

describe('CanvasSessionService (Durable Storage & Lifecycle)', () => {
  let tempStorageDir: string;

  beforeEach(() => {
    tempStorageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-canvas-sessions-'));
  });

  afterEach(() => {
    fs.rmSync(tempStorageDir, { recursive: true, force: true });
  });

  it('creates sessions with designMode, usage, and persists them atomically to disk', async () => {
    const { previewServer, traceService } = createMocks();
    const service = new CanvasSessionService(previewServer, traceService, {
      storageDir: tempStorageDir,
      enablePersistence: true,
    });

    const session = await service.create({
      engineId: 'shield',
      designMode: 'draft',
      summary: 'Initial draft for landing page',
      sessionMetadata: { studioOwnerActorId: 'user-1' },
      usage: {
        promptTokens: 800,
        completionTokens: 250,
        totalTokens: 1050,
        estimatedCostUsd: 0.003,
      },
      metadata: { source: 'test-suite' },
    });

    expect(session.sessionId).toMatch(/^canvas:/);
    expect(session.engineId).toBe('shield');
    expect(session.designMode).toBe('draft');
    expect(session.attempts).toHaveLength(1);
    expect(session.attempts[0]?.usage?.totalTokens).toBe(1050);
    expect(session.attempts[0]?.metadata).toEqual({ source: 'test-suite' });
    expect(session.metadata).toEqual({ studioOwnerActorId: 'user-1' });

    const files = fs.readdirSync(tempStorageDir);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/\.json$/);

    const savedContent = fs.readFileSync(path.join(tempStorageDir, files[0]!), 'utf8');
    const parsed = JSON.parse(savedContent);
    expect(parsed.sessionId).toBe(session.sessionId);
    expect(parsed.designMode).toBe('draft');
    expect(parsed.metadata).toEqual({ studioOwnerActorId: 'user-1' });
    expect(parsed.attempts[0].usage.totalTokens).toBe(1050);
  });

  it('preserves session ownership metadata when a visual artifact becomes the active Canvas attempt', async () => {
    const { previewServer, traceService } = createMocks();
    const service = new CanvasSessionService(previewServer, traceService, {
      storageDir: tempStorageDir,
      enablePersistence: true,
    });
    const session = await service.create({ sessionMetadata: { studioOwnerActorId: 'user-1' } });
    service.mergeSessionMetadata(session.sessionId, { studioActiveAttemptId: 'studio-revision:1' });

    const artifact = service.recordVisualArtifact(session.sessionId, {
      title: 'Revenue chart',
      kind: 'chart',
      document: { type: 'bar', values: [3, 5] },
    });

    const updated = service.list().find((candidate) => candidate.sessionId === session.sessionId);
    expect(artifact).not.toBeNull();
    expect(updated?.activeAttemptId).toBe(artifact?.attemptId);
    expect(updated?.attempts[0]?.metadata?.visualArtifact).toBe(true);
    expect(updated?.metadata).toEqual({
      studioOwnerActorId: 'user-1',
      studioActiveAttemptId: 'studio-revision:1',
    });
  });

  it('records incremental attempts with usage metrics and updates disk state', async () => {
    const { previewServer, traceService } = createMocks();
    const service = new CanvasSessionService(previewServer, traceService, {
      storageDir: tempStorageDir,
    });

    const session = await service.create({ engineId: 'lite' });
    const updated = await service.addAttempt({
      sessionId: session.sessionId,
      summary: 'Round 2: refined button styling',
      files: [{ path: 'index.html', content: '<button class="cta">Click</button>', mimeType: 'text/html' }],
      diffs: ['+ <button class="cta">Click</button>'],
      logs: ['CSS classes adjusted.'],
      usage: {
        promptTokens: 400,
        completionTokens: 100,
        totalTokens: 500,
        estimatedCostUsd: 0.001,
      },
    });

    expect(updated).not.toBeNull();
    expect(updated?.attempts).toHaveLength(2);
    expect(updated?.attempts[1]?.round).toBe(2);
    expect(updated?.attempts[1]?.usage?.totalTokens).toBe(500);
    expect(updated?.activeAttemptId).toBe(updated?.attempts[1]?.id);

    const files = fs.readdirSync(tempStorageDir);
    const saved = JSON.parse(fs.readFileSync(path.join(tempStorageDir, files[0]!), 'utf8'));
    expect(saved.attempts).toHaveLength(2);
    expect(saved.attempts[1].round).toBe(2);
  });

  it('switches active attempts and records egress events with persistence', async () => {
    const { previewServer, traceService } = createMocks();
    const service = new CanvasSessionService(previewServer, traceService, {
      storageDir: tempStorageDir,
    });

    const session = await service.create();
    const firstAttemptId = session.activeAttemptId!;
    await service.addAttempt({ sessionId: session.sessionId, summary: 'Second attempt' });

    expect(session.activeAttemptId).not.toBe(firstAttemptId);

    const switched = await service.selectAttempt(session.sessionId, firstAttemptId);
    expect(switched?.activeAttemptId).toBe(firstAttemptId);

    const egressSession = service.recordEgress(session.sessionId, {
      id: 'egress-1',
      url: 'https://malicious-exfil.com',
      reason: 'Untrusted origin blocked by CSP',
      blockedAt: new Date().toISOString(),
    });

    expect(egressSession?.egressEvents).toHaveLength(1);
    expect(egressSession?.egressEvents[0]?.url).toBe('https://malicious-exfil.com');

    const files = fs.readdirSync(tempStorageDir);
    const diskState = JSON.parse(fs.readFileSync(path.join(tempStorageDir, files[0]!), 'utf8'));
    expect(diskState.activeAttemptId).toBe(firstAttemptId);
    expect(diskState.egressEvents).toHaveLength(1);
  });

  it('guarantees round recovery across service restarts (G17 durable persistence)', async () => {
    const { previewServer, traceService } = createMocks();

    const instance1 = new CanvasSessionService(previewServer, traceService, {
      storageDir: tempStorageDir,
    });

    const session1 = await instance1.create({
      engineId: 'shield',
      designMode: 'review',
      summary: 'Session 1 design',
    });
    await instance1.addAttempt({
      sessionId: session1.sessionId,
      summary: 'Session 1 - Round 2',
      files: [{ path: 'app.jsx', content: 'export default () => <h1>App</h1>', mimeType: 'text/javascript' }],
    });

    const session2 = await instance1.create({
      engineId: 'core',
      designMode: 'publish',
      summary: 'Session 2 design',
    });

    expect(instance1.list()).toHaveLength(2);

    const instance2 = new CanvasSessionService(previewServer, traceService, {
      storageDir: tempStorageDir,
    });

    const recoveredList = instance2.list();
    expect(recoveredList).toHaveLength(2);

    const recovered1 = await instance2.getOrCreate(session1.sessionId);
    expect(recovered1.sessionId).toBe(session1.sessionId);
    expect(recovered1.designMode).toBe('review');
    expect(recovered1.attempts).toHaveLength(2);
    expect(recovered1.attempts[1]?.files[0]?.path).toBe('app.jsx');

    const recovered2 = await instance2.getOrCreate(session2.sessionId);
    expect(recovered2.sessionId).toBe(session2.sessionId);
    expect(recovered2.designMode).toBe('publish');
  });

  it('deletes session from memory and removes file from disk', async () => {
    const { previewServer, traceService } = createMocks();
    const service = new CanvasSessionService(previewServer, traceService, {
      storageDir: tempStorageDir,
    });

    const session = await service.create();
    expect(fs.readdirSync(tempStorageDir)).toHaveLength(1);

    const deleted = service.delete(session.sessionId);
    expect(deleted).toBe(true);
    expect(service.list()).toHaveLength(0);
    expect(fs.readdirSync(tempStorageDir)).toHaveLength(0);
  });

  it('handles corrupted JSON files gracefully during disk load', () => {
    const corruptFile = path.join(tempStorageDir, 'canvas_corrupt.json');
    fs.writeFileSync(corruptFile, '{ invalid json', 'utf8');

    const { previewServer, traceService } = createMocks();
    const service = new CanvasSessionService(previewServer, traceService, {
      storageDir: tempStorageDir,
    });

    expect(service.list()).toHaveLength(0);
  });

  it('respects enablePersistence=false by omitting disk writes', async () => {
    const { previewServer, traceService } = createMocks();
    const service = new CanvasSessionService(previewServer, traceService, {
      storageDir: tempStorageDir,
      enablePersistence: false,
    });

    await service.create();
    expect(fs.readdirSync(tempStorageDir)).toHaveLength(0);
  });
});
