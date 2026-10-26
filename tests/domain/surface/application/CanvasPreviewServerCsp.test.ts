import http from 'node:http';
import { CanvasPreviewServer } from '../../../../src/domain/surface/application/CanvasPreviewServer.js';
import { CanvasEgressGuardService } from '../../../../src/domain/surface/application/CanvasEgressGuardService.js';
import type { CanvasSessionSnapshot } from '../../../../src/contracts/runtime/ExecutionEngineContract.js';

describe('CanvasPreviewServer Universal CSP Policy', () => {
  let previewServer: CanvasPreviewServer;

  beforeEach(() => {
    previewServer = new CanvasPreviewServer(new CanvasEgressGuardService());
  });

  afterEach(async () => {
    await previewServer.stop();
  });

  function createTestSession(sessionId: string): CanvasSessionSnapshot {
    return {
      sessionId,
      engineId: 'lite',
      sandboxRunId: null,
      activeAttemptId: 'att-csp-1',
      attempts: [
        {
          id: 'att-csp-1',
          round: 1,
          status: 'ready',
          summary: 'Universal UI View',
          sandboxWorkspace: null,
          files: [{ path: 'index.html', content: '<html><body>Universal UI</body></html>', mimeType: 'text/html' }],
          diffs: [],
          logs: [],
          previewUrl: null,
          createdAt: new Date().toISOString(),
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
  }

  it('serves open universal HTTPS CSP without hardcoded domains', async () => {
    const session = createTestSession('sess-universal-csp');
    const previewUrl = await previewServer.registerSession(session);

    const res = await new Promise<{ headers: http.IncomingHttpHeaders; statusCode?: number }>((resolve, reject) => {
      http.get(previewUrl, (response) => {
        resolve({ headers: response.headers, statusCode: response.statusCode });
      }).on('error', reject);
    });

    expect(res.statusCode).toBe(200);
    const csp = res.headers['content-security-policy'] as string;
    expect(csp).toBeDefined();

    // Must allow open HTTPS embeds (Waze, OpenStreetMap, Google Maps, etc.)
    expect(csp).toContain("frame-src 'self' https: blob:");
    // Must allow open HTTPS APIs and WebSockets
    expect(csp).toContain("connect-src 'self' https: wss:");
    // Must allow open HTTPS images
    expect(csp).toContain("img-src 'self' data: blob: https:");
    // Must NOT contain hardcoded domains
    expect(csp).not.toContain('google.com');
  });
});
