import {
  CanvasSessionService,
  isSeededCanvasAttempt,
} from '../../../../src/domain/sessions/application/CanvasSessionService.js';
import {
  projectStudioCanvasDocument,
  selectStudioCanvasHtmlFile,
} from '../../../../src/domain/sessions/application/StudioCanvasDocumentProjection.js';
import { createStudioCanvasDocumentService } from '../../../../src/domain/sessions/application/StudioCanvasDocumentService.js';
import type { CanvasPreviewServer } from '../../../../src/domain/surface/application/CanvasPreviewServer.js';
import type { GlassBoxTraceService } from '../../../../src/domain/observability/application/GlassBoxTraceService.js';

function asPartial<T>(input: unknown): T {
  return input as T;
}

function createService(): CanvasSessionService {
  const previewServer = asPartial<CanvasPreviewServer>({
    registerSession: async (session: { sessionId: string }) =>
      `http://127.0.0.1:4040/canvas/${session.sessionId}`,
    getAttemptUrl: (sessionId: string, attemptId: string) =>
      `http://127.0.0.1:4040/canvas/${sessionId}/attempts/${attemptId}`,
    getDiagnostics: () => ({
      running: true,
      baseUrl: 'http://127.0.0.1:4040',
      sessionCount: 1,
      ttlMs: 1800000,
      maxSessions: 10,
    }),
  });
  const traceService = asPartial<GlassBoxTraceService>({ append: () => undefined });
  return new CanvasSessionService(previewServer, traceService, {
    enablePersistence: false,
  });
}

const HTML_DOCUMENT = '<!doctype html><html lang="en"><body><h1>Real design</h1></body></html>';

describe('Studio canvas document projection', () => {
  it('does not create a session when the requested session does not exist', async () => {
    const service = createService();

    expect(service.find('missing-session')).toBeNull();
    expect(service.list()).toHaveLength(0);
  });

  it('marks a starter session as seeded and never projects it as a document', async () => {
    const service = createService();

    const session = await service.getOrCreate('session:seed');
    const attempt = session.attempts[0];

    expect(attempt).toBeDefined();
    expect(isSeededCanvasAttempt(attempt!)).toBe(true);
    expect(projectStudioCanvasDocument(session)).toBeNull();
  });

  it('projects the active attempt primary HTML file', async () => {
    const service = createService();

    const session = await service.create({
      sessionId: 'session:real',
      files: [
        { path: 'assets/theme.css', content: 'body{}', mimeType: 'text/css' },
        { path: 'pages/index.html', content: HTML_DOCUMENT, mimeType: 'text/html' },
      ],
    });

    const document = projectStudioCanvasDocument(session);

    expect(document).not.toBeNull();
    expect(document?.sessionId).toBe('session:real');
    expect(document?.attemptId).toBe(session.activeAttemptId);
    expect(document?.fileName).toBe('pages/index.html');
    expect(document?.mimeType).toBe('text/html');
    expect(document?.content).toBe(HTML_DOCUMENT);
    expect(Number.isFinite(Date.parse(document!.updatedAt))).toBe(true);
  });

  it('prefers index.html over another HTML file', async () => {
    const files = [
      { path: 'about.html', content: '<html></html>', mimeType: 'text/html' },
      { path: 'index.html', content: HTML_DOCUMENT, mimeType: 'text/html' },
    ];

    expect(selectStudioCanvasHtmlFile(files)?.path).toBe('index.html');
  });

  it('does not guess an active attempt when the pointer is stale', async () => {
    const service = createService();
    const session = await service.create({
      sessionId: 'session:stale',
      files: [{ path: 'index.html', content: HTML_DOCUMENT, mimeType: 'text/html' }],
    });
    session.activeAttemptId = 'attempt:missing';

    expect(projectStudioCanvasDocument(session)).toBeNull();
    const documents = createStudioCanvasDocumentService(service);
    await expect(documents.write({
      sessionId: 'session:stale',
      content: HTML_DOCUMENT,
    })).rejects.toThrow('no saved document');
  });

  it('projects no document when the active attempt carries no HTML file', async () => {
    const service = createService();

    const session = await service.create({
      files: [{ path: 'app.jsx', content: 'export default null;', mimeType: 'text/javascript' }],
    });

    expect(projectStudioCanvasDocument(session)).toBeNull();
  });

  it('reads without creating and refuses to persist into a seeded attempt', async () => {
    const service = createService();
    const documents = createStudioCanvasDocumentService(service);

    await expect(documents.read('missing-session')).resolves.toBeNull();
    expect(service.list()).toHaveLength(0);

    await service.getOrCreate('session:seed-write');
    await expect(documents.write({
      sessionId: 'session:seed-write',
      content: HTML_DOCUMENT,
    })).rejects.toThrow('no saved document');
  });

  it('persists a real document and returns the projected bytes', async () => {
    const service = createService();
    const documents = createStudioCanvasDocumentService(service);
    const nextDocument = '<!doctype html><html lang="en"><body><h1>Updated</h1></body></html>';

    await service.create({
      sessionId: 'session:write',
      files: [{ path: 'index.html', content: HTML_DOCUMENT, mimeType: 'text/html' }],
    });

    const written = await documents.write({
      sessionId: 'session:write',
      content: nextDocument,
    });

    expect(written.content).toBe(nextDocument);
    expect(written.sessionId).toBe('session:write');
    await expect(documents.read('session:write')).resolves.toMatchObject({
      content: nextDocument,
    });
  });

  it('writes the projected HTML file even when another file comes first', async () => {
    const service = createService();
    const documents = createStudioCanvasDocumentService(service);
    const stylesheet = 'body { color: red; }';
    const htmlDocument = '<!doctype html><html lang="en"><body><h1>About</h1></body></html>';
    const nextDocument = '<!doctype html><html lang="en"><body><h1>About edited</h1></body></html>';

    await service.create({
      sessionId: 'session:mixed',
      files: [
        { path: 'styles.css', content: stylesheet, mimeType: 'text/css' },
        { path: 'about.html', content: htmlDocument, mimeType: 'text/html' },
      ],
    });

    const written = await documents.write({
      sessionId: 'session:mixed',
      content: nextDocument,
    });

    expect(written.fileName).toBe('about.html');
    expect(written.content).toBe(nextDocument);
    const session = service.find('session:mixed');
    expect(session).not.toBeNull();
    const active = session!.attempts.find((attempt) => attempt.id === session!.activeAttemptId);
    expect(active?.files.find((file) => file.path === 'about.html')?.content).toBe(nextDocument);
    expect(active?.files.find((file) => file.path === 'styles.css')?.content).toBe(stylesheet);
  });

  it('refuses to write into a session without an HTML document', async () => {
    const service = createService();
    const documents = createStudioCanvasDocumentService(service);

    await service.create({
      sessionId: 'session:jsx',
      files: [{ path: 'app.jsx', content: 'export default null;', mimeType: 'text/javascript' }],
    });

    await expect(documents.write({
      sessionId: 'session:jsx',
      content: HTML_DOCUMENT,
    })).rejects.toThrow('no HTML document');
  });

  it('clears the seed marker after a real edit and projects the saved bytes', async () => {
    const service = createService();

    const seeded = await service.getOrCreate('session:edited');
    expect(projectStudioCanvasDocument(seeded)).toBeNull();

    const updated = await service.updateActiveAttemptContent('session:edited', {
      code: HTML_DOCUMENT,
      language: 'html',
    });

    expect(updated).not.toBeNull();
    const active = updated!.attempts.find((attempt) => attempt.id === updated!.activeAttemptId);
    expect(isSeededCanvasAttempt(active!)).toBe(false);
    expect(projectStudioCanvasDocument(updated!)).toMatchObject({
      sessionId: 'session:edited',
      content: HTML_DOCUMENT,
      mimeType: 'text/html',
    });
  });
});
