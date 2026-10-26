import { describe, expect, it } from '@jest/globals';
import { StaticHtmlRuntime } from '../../../../src/domain/surface/design/StaticHtmlRuntime.js';
import { resolvePreviewRuntime } from '../../../../src/domain/ecosystem/application/contracts/PreviewRuntimeContract.js';
import type { CanvasSessionSnapshot } from '../../../../src/contracts/runtime/ExecutionEngineContract.js';
import type { CanvasPreviewServer } from '../../../../src/domain/surface/application/CanvasPreviewServer.js';

function fakeSession(): CanvasSessionSnapshot {
  return {
    sessionId: 'canvas:test-session',
    engineId: 'shield',
    activeAttemptId: 'attempt-1',
    attempts: [],
    files: [],
    diffs: [],
    logs: [],
    previewUrl: null,
  } as unknown as CanvasSessionSnapshot;
}

class FakePreviewServer {
  public readonly registered: CanvasSessionSnapshot[] = [];
  public stopCalls = 0;

  public async registerSession(snapshot: CanvasSessionSnapshot): Promise<string | null> {
    this.registered.push(snapshot);
    return `http://127.0.0.1:9999/session/${snapshot.sessionId}/attempt/${snapshot.activeAttemptId}/`;
  }

  public getEventsUrl(sessionId: string): string | null {
    return `http://127.0.0.1:9999/session/${sessionId}/events`;
  }

  public async stop(): Promise<void> {
    this.stopCalls += 1;
  }
}

describe('resolvePreviewRuntime policy', () => {
  it('selects the static tier for every session today', () => {
    const selection = resolvePreviewRuntime(fakeSession());
    expect(selection.kind).toBe('static-html');
    expect(selection.reason).toContain('static-preview-satisfies-session');
    expect(selection.reason).toContain('shield');
  });
});

describe('StaticHtmlRuntime adapter', () => {
  it('registers the session on the shared server and returns its URL', async () => {
    const server = new FakePreviewServer();
    const runtime = new StaticHtmlRuntime(server as unknown as CanvasPreviewServer);
    const session = fakeSession();

    const handle = await runtime.start({ session });

    expect(runtime.kind).toBe('static-html');
    expect(handle.kind).toBe('static-html');
    expect(server.registered).toHaveLength(1);
    expect(server.registered[0]).toBe(session);
    expect(handle.url).toBe('http://127.0.0.1:9999/session/canvas:test-session/attempt/attempt-1/');
    expect(handle.eventsUrl).toBe('http://127.0.0.1:9999/session/canvas:test-session/events');
  });

  it('detaches without tearing down the shared preview server', async () => {
    const server = new FakePreviewServer();
    const runtime = new StaticHtmlRuntime(server as unknown as CanvasPreviewServer);
    const handle = await runtime.start({ session: fakeSession() });

    await handle.stop();

    expect(server.stopCalls).toBe(0);
  });

  it('propagates a null URL when the server cannot address the session', async () => {
    class NullUrlServer extends FakePreviewServer {
      public override async registerSession(snapshot: CanvasSessionSnapshot): Promise<string | null> {
        this.registered.push(snapshot);
        return null;
      }
    }
    const runtime = new StaticHtmlRuntime(new NullUrlServer() as unknown as CanvasPreviewServer);

    const handle = await runtime.start({ session: fakeSession() });

    expect(handle.url).toBeNull();
  });
});
