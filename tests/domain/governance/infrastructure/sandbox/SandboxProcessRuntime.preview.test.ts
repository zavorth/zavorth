import { afterEach, describe, expect, it, jest } from '@jest/globals';
import net from 'node:net';
import { SandboxProcessRuntime, SandboxProcessRuntimeError, detectSandboxDevCommand } from '../../../../../src/domain/governance/infrastructure/sandbox/SandboxProcessRuntime.js';
import { resolvePreviewRuntime } from '../../../../../src/domain/ecosystem/application/contracts/PreviewRuntimeContract.js';
import type { CanvasFileSnapshot, CanvasSessionSnapshot } from '../../../../../src/contracts/runtime/ExecutionEngineContract.js';

jest.setTimeout(90_000);

const DEV_SERVER_JS =
  'const http=require("http");http.createServer(function(q,s){s.end("ok")}).listen(Number(process.env.PORT),"127.0.0.1");';

function file(path: string, content: string): CanvasFileSnapshot {
  return { path, content, mimeType: 'text/plain' } as unknown as CanvasFileSnapshot;
}

function fakeSession(files: CanvasFileSnapshot[]): CanvasSessionSnapshot {
  return {
    sessionId: `canvas:sandbox-${Math.random().toString(36).slice(2)}`,
    engineId: 'shield',
    activeAttemptId: null,
    attempts: [],
    files,
    diffs: [],
    logs: [],
    previewUrl: null,
  } as unknown as CanvasSessionSnapshot;
}

const runtimes: SandboxProcessRuntime[] = [];

function makeRuntime(): SandboxProcessRuntime {
  const runtime = new SandboxProcessRuntime();
  runtimes.push(runtime);
  return runtime;
}

afterEach(async () => {
  for (const runtime of runtimes.splice(0)) {
    await runtime.stopAll();
  }
});

describe('resolvePreviewRuntime escalation policy', () => {
  it('escalates sessions carrying project markers', () => {
    const selection = resolvePreviewRuntime(fakeSession([file('package.json', '{}')]));
    expect(selection.kind).toBe('sandbox-process');
    expect(selection.reason).toBe('project-marker-detected(package.json)');
  });

  it('escalates nested vite configs by their base name', () => {
    const selection = resolvePreviewRuntime(fakeSession([file('apps/vite.config.ts', '')]));
    expect(selection.kind).toBe('sandbox-process');
    expect(selection.reason).toBe('project-marker-detected(vite.config.ts)');
  });

  it('keeps html-only sessions on the static tier', () => {
    const selection = resolvePreviewRuntime(fakeSession([file('index.html', '<p>hi</p>')]));
    expect(selection.kind).toBe('static-html');
    expect(selection.reason).toContain('static-preview-satisfies-session');
  });
});

describe('detectSandboxDevCommand', () => {
  it('plans the node dev server for package manifests', () => {
    expect(detectSandboxDevCommand([file('package.json', '{}')])).toEqual({
      command: 'npm run dev',
      reason: 'node-dev-server(package.json)',
    });
  });

  it('plans the django dev server for manage.py', () => {
    expect(detectSandboxDevCommand([file('manage.py', '')])).toEqual({
      command: 'python manage.py runserver 127.0.0.1:${PORT}',
      reason: 'django-dev-server(manage.py)',
    });
  });

  it('plans go run for go.mod', () => {
    expect(detectSandboxDevCommand([file('go.mod', '')])).toEqual({
      command: 'go run .',
      reason: 'go-dev-server(go.mod)',
    });
  });

  it('returns null for plain design sessions', () => {
    expect(detectSandboxDevCommand([file('index.html', '')])).toBeNull();
  });
});

describe('SandboxProcessRuntime', () => {
  it('serves a live dev-server process and tears it down cleanly', async () => {
    const runtime = makeRuntime();
    const session = fakeSession([
      file('package.json', '{"scripts":{"dev":"node server.js"}}'),
      file('server.js', DEV_SERVER_JS),
    ]);

    const handle = await runtime.start({ session });

    expect(handle.kind).toBe('sandbox-process');
    expect(handle.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
    expect(handle.eventsUrl).toBeNull();
    const response = await fetch(handle.url as string);
    expect(await response.text()).toBe('ok');

    const port = Number(new URL(handle.url as string).port);
    await handle.stop();

    await expect(fetch(handle.url as string)).rejects.toThrow();
    await expect(rebindPort(port)).resolves.toBe(true);
  });

  it('fails typed when no dev command is detected', async () => {
    const runtime = makeRuntime();
    const session = fakeSession([file('index.html', '<p>design only</p>')]);

    const error = await runtime.start({ session }).catch((err: unknown) => err);

    expect(error).toBeInstanceOf(SandboxProcessRuntimeError);
    expect((error as SandboxProcessRuntimeError).code).toBe('no-dev-command');
  });

  it('fails typed when the dev command dies before readiness', async () => {
    const runtime = makeRuntime();
    const session = fakeSession([file('package.json', '{}')]);

    const error = await runtime.start({ session }).catch((err: unknown) => err);

    expect(error).toBeInstanceOf(SandboxProcessRuntimeError);
    expect((error as SandboxProcessRuntimeError).code).toBe('spawn-failed');
  });

  it('treats repeated stop as a no-op', async () => {
    const runtime = makeRuntime();
    const session = fakeSession([
      file('package.json', '{"scripts":{"dev":"node server.js"}}'),
      file('server.js', DEV_SERVER_JS),
    ]);
    const handle = await runtime.start({ session });

    await handle.stop();
    await expect(handle.stop()).resolves.toBeUndefined();
    await expect(runtime.stop(session.sessionId)).resolves.toBeUndefined();
  });
});

function rebindPort(port: number): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.close(() => resolve(true));
    });
  });
}
