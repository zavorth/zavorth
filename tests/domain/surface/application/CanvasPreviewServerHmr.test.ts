import http from 'node:http';
import { CanvasPreviewServer } from '../../../../src/domain/surface/application/CanvasPreviewServer.js';
import { CanvasEgressGuardService } from '../../../../src/domain/surface/application/CanvasEgressGuardService.js';
import type { CanvasSessionSnapshot } from '../../../../src/contracts/runtime/ExecutionEngineContract.js';

describe('CanvasPreviewServer HMR & Variant Routing (Wave 4 - G2)', () => {
  let previewServer: CanvasPreviewServer;

  beforeEach(() => {
    previewServer = new CanvasPreviewServer(new CanvasEgressGuardService());
  });

  afterEach(async () => {
    await previewServer.stop();
  });

  it('serves variant routes and handles asset requests cleanly', async () => {
    const session: CanvasSessionSnapshot = {
      sessionId: 'session-hmr-1',
      engineId: 'lite',
      sandboxRunId: null,
      activeAttemptId: 'att-1',
      attempts: [
        {
          id: 'att-1',
          round: 1,
          status: 'ready',
          summary: 'Round 1 screen',
          sandboxWorkspace: null,
          files: [
            { path: 'index.html', content: '<html><head></head><body><h1>Variant Alpha</h1></body></html>', mimeType: 'text/html' },
            { path: 'styles.css', content: 'body { color: red; }', mimeType: 'text/css' },
          ],
          diffs: [],
          logs: [],
          previewUrl: null,
          createdAt: new Date().toISOString(),
          metadata: {
            variantId: 'var-alpha',
          },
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
    const variantUrl = previewServer.getVariantUrl(session.sessionId, 'var-alpha');
    expect(variantUrl).toBeTruthy();
    expect(variantUrl).toContain('/variant/var-alpha/');

    const eventsUrl = previewServer.getEventsUrl(session.sessionId);
    expect(eventsUrl).toBeTruthy();
    expect(eventsUrl).toContain('/events');

    // Fetch variant HTML
    const htmlResponse = await new Promise<{ statusCode?: number; body: string }>((resolve, reject) => {
      http.get(variantUrl!, (res) => {
        let body = '';
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => resolve({ statusCode: res.statusCode, body }));
      }).on('error', reject);
    });

    expect(htmlResponse.statusCode).toBe(200);
    expect(htmlResponse.body).toContain('Variant Alpha');
    expect(htmlResponse.body).toContain('__zvHmrInitialized');

    // Fetch variant asset (styles.css)
    const cssUrl = `${variantUrl}styles.css`;
    const cssResponse = await new Promise<{ statusCode?: number; body: string }>((resolve, reject) => {
      http.get(cssUrl, (res) => {
        let body = '';
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => resolve({ statusCode: res.statusCode, body }));
      }).on('error', reject);
    });

    expect(cssResponse.statusCode).toBe(200);
    expect(cssResponse.body).toContain('color: red;');
  });

  it('broadcasts patches and tokens to connected SSE clients', async () => {
    const session: CanvasSessionSnapshot = {
      sessionId: 'session-sse-test',
      engineId: 'lite',
      sandboxRunId: null,
      activeAttemptId: 'att-1',
      attempts: [
        {
          id: 'att-1',
          round: 1,
          status: 'ready',
          summary: 'Round 1 screen',
          sandboxWorkspace: null,
          files: [{ path: 'index.html', content: '<html><body>Base</body></html>', mimeType: 'text/html' }],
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

    await previewServer.registerSession(session);
    const eventsUrl = previewServer.getEventsUrl(session.sessionId)!;

    const receivedChunks: string[] = [];
    const clientReq = http.get(eventsUrl, (res) => {
      res.on('data', (chunk) => {
        receivedChunks.push(chunk.toString());
      });
    });

    // Allow connection handshake
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(previewServer.getDiagnostics().running).toBe(true);

    // Broadcast tokens
    const tokensDelivered = previewServer.broadcastTokens(session.sessionId, {
      '--zv-primary': '#00e88f',
      '--zv-bg': '#07140f',
    });
    expect(tokensDelivered).toBe(1);

    // Broadcast patch
    const patchDelivered = previewServer.broadcastPatch(session.sessionId, {
      sessionId: session.sessionId,
      round: 2,
      tokens: { '--zv-primary': '#38bdf8' },
      html: '<html><body>Updated Body</body></html>',
    });
    expect(patchDelivered).toBe(1);

    await new Promise((resolve) => setTimeout(resolve, 100));

    const combinedOutput = receivedChunks.join('');
    expect(combinedOutput).toContain('event: connected');
    expect(combinedOutput).toContain('event: canvas:tokens');
    expect(combinedOutput).toContain('#00e88f');
    expect(combinedOutput).toContain('event: canvas:patch');
    expect(combinedOutput).toContain('Updated Body');

    clientReq.destroy();
  });
});
