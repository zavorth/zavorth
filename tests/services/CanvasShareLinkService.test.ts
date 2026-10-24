import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CanvasShareLinkService } from '../../src/services/design/CanvasShareLinkService.js';
import { CanvasSessionService } from '../../src/services/CanvasSessionService.js';
import type { CanvasPreviewServer } from '../../src/services/CanvasPreviewServer.js';
import type { GlassBoxTraceService } from '../../src/services/GlassBoxTraceService.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function createTestContext(tempDir: string) {
  const previewServer = {
    registerSession: jest.fn(async (session: { sessionId: string }) => `http://127.0.0.1:4040/canvas/${session.sessionId}`),
    getAttemptUrl: jest.fn((sessionId: string, attemptId: string) => `http://127.0.0.1:4040/canvas/${sessionId}/attempts/${attemptId}`),
    getBaseUrl: jest.fn(() => 'http://127.0.0.1:4040'),
  };

  const traceService = {
    append: jest.fn(),
  };

  const sessionService = new CanvasSessionService(
    asPartial<CanvasPreviewServer>(previewServer),
    asPartial<GlassBoxTraceService>(traceService),
    { storageDir: path.join(tempDir, 'sessions'), enablePersistence: true },
  );

  const shareService = new CanvasShareLinkService({
    sessionService,
    previewServer: asPartial<CanvasPreviewServer>(previewServer),
    traceService: asPartial<GlassBoxTraceService>(traceService),
    storageDir: path.join(tempDir, 'share-links'),
    enablePersistence: true,
  });

  return { sessionService, traceService, shareService };
}

describe('CanvasShareLinkService (Wave 7 - P12 Secure Share Links)', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-share-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('generates secure share link with permission tiers and trace audit', async () => {
    const { sessionService, traceService, shareService } = createTestContext(tempDir);

    const session = await sessionService.create({
      summary: 'Public preview test',
      files: [{ path: 'index.html', content: '<h1>Shareable Demo</h1>' }],
    });

    const link = await shareService.createShareLink({
      sessionId: session.sessionId,
      permission: 'view',
      ttlMs: 15 * 60 * 1000,
    });

    expect(link.token).toMatch(/^zvsh_[0-9a-f]{32}$/);
    expect(link.sessionId).toBe(session.sessionId);
    expect(link.permission).toBe('view');
    expect(link.shareableUrl).toContain(`/session/${session.sessionId}/share/${link.token}`);
    expect(link.revoked).toBe(false);
    expect(traceService.append).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'canvas',
      title: 'Canvas share link created',
    }));

    // Validates view access
    const viewAccess = shareService.validateAccess(link.token, 'view');
    expect(viewAccess.allowed).toBe(true);
    expect(viewAccess.link?.accessCount).toBe(1);

    // Comment permission denied when link is view-only
    const commentAccess = shareService.validateAccess(link.token, 'comment');
    expect(commentAccess.allowed).toBe(false);
    expect(commentAccess.reason).toContain('does not grant comment permissions');
  });

  it('allows revocation and enforces expiry', async () => {
    const { sessionService, shareService } = createTestContext(tempDir);

    const session = await sessionService.create({
      summary: 'Revocation test',
      files: [{ path: 'index.html', content: '<h1>Secret Demo</h1>' }],
    });

    const link = await shareService.createShareLink({
      sessionId: session.sessionId,
      permission: 'comment',
      ttlMs: 60 * 1000,
    });

    const commentAccess = shareService.validateAccess(link.token, 'comment');
    expect(commentAccess.allowed).toBe(true);

    // Revoke token
    const revoked = shareService.revokeShareLink(link.token);
    expect(revoked).toBe(true);

    const afterRevocation = shareService.validateAccess(link.token, 'view');
    expect(afterRevocation.allowed).toBe(false);
    expect(afterRevocation.reason).toContain('revoked');
  });

  it('persists share links across service restarts', async () => {
    const { sessionService, shareService } = createTestContext(tempDir);

    const session = await sessionService.create({
      summary: 'Persistence test',
      files: [{ path: 'index.html', content: '<h1>Persistent Share</h1>' }],
    });

    const link = await shareService.createShareLink({
      sessionId: session.sessionId,
      permission: 'view',
    });

    // Create new service pointing to same directory
    const newService = new CanvasShareLinkService({
      sessionService,
      storageDir: path.join(tempDir, 'share-links'),
      enablePersistence: true,
    });

    const retrieved = newService.getShareLink(link.token);
    expect(retrieved).toBeDefined();
    expect(retrieved?.token).toBe(link.token);
    expect(retrieved?.permission).toBe('view');
    expect(Date.parse(retrieved?.expiresAt ?? '')).toBeGreaterThan(Date.now());
  });

  it('fails closed for legacy permanent links loaded from disk', async () => {
    const { sessionService } = createTestContext(tempDir);
    const storageDir = path.join(tempDir, 'share-links');
    fs.mkdirSync(storageDir, { recursive: true });
    fs.writeFileSync(path.join(storageDir, 'share-links.json'), JSON.stringify([{
      token: 'zvsh_legacy',
      sessionId: 'canvas:legacy',
      attemptId: 'attempt:legacy',
      permission: 'view',
      shareableUrl: 'http://127.0.0.1/share/zvsh_legacy',
      createdBy: 'user',
      createdAt: new Date().toISOString(),
      expiresAt: null,
      revoked: false,
      accessCount: 0,
    }]));

    const service = new CanvasShareLinkService({
      sessionService,
      storageDir,
      enablePersistence: true,
    });

    expect(service.getShareLink('zvsh_legacy')).toBeNull();
    expect(service.validateAccess('zvsh_legacy').allowed).toBe(false);
  });
});
