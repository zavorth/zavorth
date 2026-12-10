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

  it('serves an air-gapped CSP without external origins or hardcoded domains', async () => {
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

    // The preview is offline-complete: no external origins are trusted.
    expect(csp).toContain("default-src 'none'");
    // Frames stay local (blob/data) so embedded widgets cannot reach the network.
    expect(csp).toContain("frame-src 'self' blob: data:");
    // Connections are limited to the loopback gateway sockets.
    expect(csp).toContain("connect-src 'self' ws://127.0.0.1:* ws://localhost:*");
    // Images stay local; remote https images are not part of the contract.
    expect(csp).toContain("img-src 'self' data: blob:");
    expect(csp).not.toContain('https:');
    // Must NOT contain hardcoded domains
    expect(csp).not.toContain('google.com');
  });
});
