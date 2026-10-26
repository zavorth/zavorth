import http from 'node:http';
import { CanvasPreviewServer } from '../../../../src/domain/surface/application/CanvasPreviewServer.js';
import { CanvasEgressGuardService } from '../../../../src/domain/surface/application/CanvasEgressGuardService.js';
import type { CanvasSessionSnapshot } from '../../../../src/contracts/runtime/ExecutionEngineContract.js';

describe('CanvasPreviewServer Debounce & Heartbeat (Phase 1)', () => {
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
      activeAttemptId: 'att-1',
      attempts: [
        {
          id: 'att-1',
          round: 1,
          status: 'ready',
          summary: 'Round 1 screen',
          sandboxWorkspace: null,
          files: [{ path: 'index.html', content: '<html><body>Hello</body></html>', mimeType: 'text/html' }],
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

  it('batches multiple rapid patches within 50ms into a single consolidated patch', async () => {
    const session = createTestSession('sess-debounce-test');
    await previewServer.registerSession(session);
    const eventsUrl = previewServer.getEventsUrl(session.sessionId)!;

    const receivedPatches: Array<{ tokens?: Record<string, string>; html?: string }> = [];
    const clientReq = http.get(eventsUrl, (res) => {
      let buffer = '';
      res.on('data', (chunk) => {
        buffer += chunk.toString();
        const lines = buffer.split('\n\n');
        buffer = lines.pop() || '';
        for (const block of lines) {
          if (block.includes('event: canvas:patch')) {
            const dataMatch = /data: (.*)/.exec(block);
            if (dataMatch && dataMatch[1]) {
              try {
                receivedPatches.push(JSON.parse(dataMatch[1]));
              } catch {
                // ignore
              }
            }
          }
        }
      });
    });

    // Wait for connection to establish
    await new Promise((resolve) => setTimeout(resolve, 50));

    // Send 3 rapid patches within 20ms
    previewServer.broadcastPatch(session.sessionId, {
      sessionId: session.sessionId,
      round: 2,
      tokens: { '--zv-color-1': '#111111' },
      html: '<html><body>Draft 1</body></html>',
    });

    previewServer.broadcastPatch(session.sessionId, {
      sessionId: session.sessionId,
      round: 3,
      tokens: { '--zv-color-2': '#222222' },
      html: '<html><body>Draft 2</body></html>',
    });

    previewServer.broadcastPatch(session.sessionId, {
      sessionId: session.sessionId,
      round: 4,
      tokens: { '--zv-color-3': '#333333' },
      html: '<html><body>Final Consolidated Body</body></html>',
    });

    // Wait 120ms to allow 50ms debounce and HTTP transport to deliver
    await new Promise((resolve) => setTimeout(resolve, 120));

    expect(receivedPatches.length).toBe(1);
    const consolidated = receivedPatches[0];
    expect(consolidated?.html).toBe('<html><body>Final Consolidated Body</body></html>');
    expect(consolidated?.tokens?.['--zv-color-1']).toBe('#111111');
    expect(consolidated?.tokens?.['--zv-color-2']).toBe('#222222');
    expect(consolidated?.tokens?.['--zv-color-3']).toBe('#333333');

    clientReq.destroy();
  });

  it('flushes immediately when immediate option is specified', async () => {
    const session = createTestSession('sess-immediate-test');
    await previewServer.registerSession(session);
    const eventsUrl = previewServer.getEventsUrl(session.sessionId)!;

    const receivedChunks: string[] = [];
    const clientReq = http.get(eventsUrl, (res) => {
      res.on('data', (chunk) => {
        receivedChunks.push(chunk.toString());
      });
    });

    await new Promise((resolve) => setTimeout(resolve, 50));

    previewServer.broadcastPatch(
      session.sessionId,
      {
        sessionId: session.sessionId,
        round: 2,
        html: '<html><body>Instant Update</body></html>',
      },
      { immediate: true },
    );

    // Wait just 15ms for local socket write
    await new Promise((resolve) => setTimeout(resolve, 20));

    const output = receivedChunks.join('');
    expect(output).toContain('Instant Update');

    clientReq.destroy();
  });
});
