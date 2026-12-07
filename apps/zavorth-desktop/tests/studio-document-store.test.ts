import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudioBackendPort } from '../src/core/studio/StudioBackendPort';
import {
  StudioBackendError,
  type StudioDocument,
} from '../src/core/studio/StudioDocumentContracts';
import {
  $studioDocument,
  $studioGeneration,
  generateStudioDocument,
  loadStudioDocument,
  resetStudioDocument,
  saveStudioDocument,
} from '../src/store/studioDocument';

const DOCUMENT: StudioDocument = {
  sessionId: 'session-1',
  attemptId: 'attempt-1',
  fileName: 'index.html',
  contentType: 'text/html',
  html: '<html lang="en"><body><h1>Saved</h1></body></html>',
  updatedAt: '2026-11-30T12:00:00.000Z',
};

function createPort(overrides: Partial<StudioBackendPort> = {}): StudioBackendPort {
  return {
    readDocument: vi.fn(async () => DOCUMENT),
    writeDocument: vi.fn(async () => DOCUMENT),
    generateDocument: vi.fn(async () => DOCUMENT),
    ...overrides,
  };
}

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe('Studio document store', () => {
  beforeEach(() => {
    resetStudioDocument();
  });

  it('starts idle and never calls the backend without a session', async () => {
    const port = createPort();

    await loadStudioDocument('', port);

    expect($studioDocument.get()).toEqual({ status: 'idle' });
    expect(port.readDocument).not.toHaveBeenCalled();
  });

  it('maps a saved document to ready and no document to empty', async () => {
    await loadStudioDocument('session-1', createPort());
    expect($studioDocument.get()).toEqual({ status: 'ready', document: DOCUMENT, origin: 'saved' });

    await loadStudioDocument('session-2', createPort({
      readDocument: vi.fn(async () => null),
    }));
    expect($studioDocument.get()).toEqual({ status: 'empty', sessionId: 'session-2' });
  });

  it('keeps a named error instead of inventing a document', async () => {
    const port = createPort({
      readDocument: vi.fn(async () => {
        throw new Error('Gateway unavailable');
      }),
    });

    await loadStudioDocument('session-1', port);

    const state = $studioDocument.get();
    expect(state.status).toBe('error');
    if (state.status === 'error') {
      expect(state.sessionId).toBe('session-1');
      expect(state.error.code).toBe('request-failed');
      expect(state.error.message).toBe('Gateway unavailable');
    }
  });

  it('discards a stale answer after the active session changes', async () => {
    const first = deferred<StudioDocument | null>();
    const second = deferred<StudioDocument | null>();
    const port = createPort({
      readDocument: vi.fn((sessionId: string) =>
        sessionId === 'session-1' ? first.promise : second.promise),
    });

    const firstLoad = loadStudioDocument('session-1', port);
    const secondLoad = loadStudioDocument('session-2', port);

    second.resolve({ ...DOCUMENT, sessionId: 'session-2' });
    await secondLoad;
    first.resolve(DOCUMENT);
    await firstLoad;

    expect($studioDocument.get()).toEqual({
      status: 'ready',
      document: { ...DOCUMENT, sessionId: 'session-2' },
      origin: 'saved',
    });
  });

  it('updates the ready document with the bytes the backend persisted', async () => {
    const saved = { ...DOCUMENT, html: '<html lang="en"><body>Saved edit</body></html>' };
    const port = createPort({
      writeDocument: vi.fn(async () => saved),
    });
    await loadStudioDocument('session-1', createPort());

    const result = await saveStudioDocument({
      sessionId: 'session-1',
      html: saved.html,
    }, port);

    expect(result).toEqual(saved);
    expect($studioDocument.get()).toEqual({ status: 'ready', document: saved });
  });

  it('keeps the last known document when a write fails', async () => {
    const port = createPort({
      writeDocument: vi.fn(async () => {
        throw new Error('write refused');
      }),
    });
    await loadStudioDocument('session-1', createPort());

    await expect(saveStudioDocument({
      sessionId: 'session-1',
      html: '<html></html>',
    }, port)).rejects.toThrow('write refused');

    expect($studioDocument.get()).toEqual({ status: 'ready', document: DOCUMENT, origin: 'saved' });
  });

  it('does not let a write for another session replace the current one', async () => {
    await loadStudioDocument('session-1', createPort());
    const otherDocument = { ...DOCUMENT, sessionId: 'session-2' };

    await saveStudioDocument({
      sessionId: 'session-2',
      html: otherDocument.html,
    }, createPort({
      writeDocument: vi.fn(async () => otherDocument),
    }));

    expect($studioDocument.get()).toEqual({ status: 'ready', document: DOCUMENT, origin: 'saved' });
  });

  it('adopts the generated document and clears the running state', async () => {
    const generated: StudioDocument = {
      ...DOCUMENT,
      attemptId: 'attempt-2',
      html: '<html lang="en"><body><h1>Generated</h1></body></html>',
      updatedAt: '2026-12-01T09:00:00.000Z',
    };
    const port = createPort({
      generateDocument: vi.fn(async () => generated),
    });
    await loadStudioDocument('session-1', createPort());

    const result = await generateStudioDocument({
      sessionId: 'session-1',
      prompt: '  Build an operations dashboard  ',
    }, port);

    expect(result).toEqual(generated);
    expect(port.generateDocument).toHaveBeenCalledWith({
      sessionId: 'session-1',
      prompt: 'Build an operations dashboard',
    });
    expect($studioDocument.get()).toEqual({ status: 'ready', document: generated, origin: 'generated' });
    expect($studioGeneration.get()).toEqual({ status: 'idle' });
  });

  it('refuses a second generation while one is running', async () => {
    const pending = deferred<StudioDocument>();
    const port = createPort({
      generateDocument: vi.fn(() => pending.promise),
    });

    const first = generateStudioDocument({ sessionId: 'session-1', prompt: 'one' }, port);

    await expect(generateStudioDocument({ sessionId: 'session-1', prompt: 'two' }, port))
      .rejects.toMatchObject({ code: 'generation-in-flight' });
    expect(port.generateDocument).toHaveBeenCalledTimes(1);

    pending.resolve(DOCUMENT);
    await expect(first).resolves.toEqual(DOCUMENT);
  });

  it('keeps the previous document and names a failed generation', async () => {
    await loadStudioDocument('session-1', createPort());
    const port = createPort({
      generateDocument: vi.fn(async () => {
        throw new StudioBackendError('generation-rejected', 'provider is down');
      }),
    });

    await expect(generateStudioDocument({
      sessionId: 'session-1',
      prompt: 'Build a dashboard',
    }, port)).rejects.toMatchObject({ code: 'generation-rejected' });

    expect($studioDocument.get()).toEqual({ status: 'ready', document: DOCUMENT, origin: 'saved' });
    const generation = $studioGeneration.get();
    expect(generation.status).toBe('error');
    if (generation.status === 'error') {
      expect(generation.sessionId).toBe('session-1');
      expect(generation.error.message).toBe('provider is down');
    }
  });

  it('does not adopt a generation that finished after the session changed', async () => {
    const pending = deferred<StudioDocument>();
    const port = createPort({
      generateDocument: vi.fn(() => pending.promise),
    });
    const secondDocument: StudioDocument = {
      ...DOCUMENT,
      sessionId: 'session-2',
      attemptId: 'attempt-2',
    };

    const run = generateStudioDocument({ sessionId: 'session-1', prompt: 'one' }, port);
    await loadStudioDocument('session-2', createPort({
      readDocument: vi.fn(async () => secondDocument),
    }));

    pending.resolve({ ...DOCUMENT, html: '<html lang="en"><body>Late</body></html>' });

    await expect(run).resolves.toBeNull();
    expect($studioDocument.get()).toEqual({ status: 'ready', document: secondDocument, origin: 'saved' });
    expect($studioGeneration.get()).toEqual({ status: 'idle' });
  });

  it('refuses a generation without a session or a brief before the port runs', async () => {
    const port = createPort();

    await expect(generateStudioDocument({ sessionId: '', prompt: 'Build a dashboard' }, port))
      .rejects.toMatchObject({ code: 'request-failed' });
    await expect(generateStudioDocument({ sessionId: 'session-1', prompt: '   ' }, port))
      .rejects.toMatchObject({ code: 'request-failed' });

    expect(port.generateDocument).not.toHaveBeenCalled();
  });
});
