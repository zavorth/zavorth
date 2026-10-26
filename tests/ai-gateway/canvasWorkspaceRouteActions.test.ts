import { GET, POST } from '../../src/ai-gateway/app/api/web/canvas/workspace/route.js';
import { getRuntimeEngineApiState } from '../../src/domain/gateway/application/RuntimeEngineApiStateService.js';
import { CanvasSessionService } from '../../src/domain/sessions/application/CanvasSessionService.js';
import type { CanvasSessionSnapshot } from '../../src/contracts/runtime/ExecutionEngineContract.js';
import { GlassBoxTraceService } from '../../src/domain/observability/application/GlassBoxTraceService.js';

const WORKSPACE_URL = 'http://localhost:3000/api/web/canvas/workspace';

function postAction(body: Record<string, unknown>): Promise<Response> {
  return POST(
    new Request(WORKSPACE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', origin: 'http://localhost:3000' },
      body: JSON.stringify(body),
    }),
  );
}

function uniqueId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

describe('Canvas workspace route actions (update-document, resolve-locale, generate-stream, ingest-telemetry)', () => {
  it('saves an edited document into the canonical canvas session store', async () => {
    const apiState = getRuntimeEngineApiState();
    const sessionId = uniqueId('route-update-doc');
    const editedCode = '<p>edited by route action</p>';

    await apiState.canvasSessions.create({
      sessionId,
      files: [{ path: 'index.html', content: '<p>original</p>', mimeType: 'text/html' }],
    });

    const response = await postAction({
      action: 'update-document',
      sessionId,
      code: editedCode,
      language: 'html',
    });
    expect(response.status).toBe(200);
    const json = (await response.json()) as {
      ok?: boolean;
      result?: { status?: string; sessionId?: string; updatedAt?: string };
    };
    expect(json.ok).toBe(true);
    expect(json.result?.status).toBe('saved');
    expect(json.result?.sessionId).toBe(sessionId);
    expect(typeof json.result?.updatedAt).toBe('string');

    // Re-reading through the live session service shows the persisted content.
    const reRead: CanvasSessionSnapshot = await apiState.canvasSessions.getOrCreate(sessionId);
    const activeAttempt = reRead.attempts.find((attempt) => attempt.id === reRead.activeAttemptId);
    expect(activeAttempt?.files[0]?.content).toBe(editedCode);
    expect(activeAttempt?.files[0]?.mimeType).toBe('text/html');

    // A fresh service instance hydrates the session from the canonical
    // JSON-disk store, proving the content was persisted, not just held
    // in memory.
    const diskService = new CanvasSessionService(
      apiState.canvasPreviewServer,
      new GlassBoxTraceService(),
    );
    const fromDisk: CanvasSessionSnapshot = await diskService.getOrCreate(sessionId);
    const diskAttempt = fromDisk.attempts.find((attempt) => attempt.id === fromDisk.activeAttemptId);
    expect(diskAttempt?.files[0]?.content).toBe(editedCode);
  });

  it('rejects update-document with an empty code string', async () => {
    const response = await postAction({ action: 'update-document', code: '   ' });
    expect(response.status).toBe(400);
    const json = (await response.json()) as { ok?: boolean; error?: string };
    expect(json.ok).toBe(false);
    expect(json.error).toMatch(/non-empty code/i);
  });

  it('ingests telemetry entries and reports the accepted count', async () => {
    const message = uniqueId('telemetry-route-message');
    const response = await postAction({
      action: 'ingest-telemetry',
      entries: [
        { level: 'error', message, timestamp: 1000 },
        { level: 'error', message, timestamp: 1001 },
        { level: 'error', message, timestamp: 1002 },
        { level: 'verbose', message: 'not a valid level', timestamp: 1003 },
      ],
    });
    expect(response.status).toBe(200);
    const json = (await response.json()) as { ok?: boolean; result?: { accepted?: number } };
    expect(json.ok).toBe(true);
    expect(json.result?.accepted).toBe(3);
  });

  it('requires an entries array for ingest-telemetry', async () => {
    const response = await postAction({ action: 'ingest-telemetry', entries: 'nope' });
    expect(response.status).toBe(400);
    const json = (await response.json()) as { ok?: boolean; error?: string };
    expect(json.ok).toBe(false);
  });

  it('reports recurrences above the threshold after duplicate ingestion', async () => {
    const message = uniqueId('telemetry-recurrence-message');
    const ingestResponse = await postAction({
      action: 'ingest-telemetry',
      entries: [
        { level: 'warn', message, timestamp: 2000 },
        { level: 'warn', message, timestamp: 2001 },
      ],
    });
    expect(ingestResponse.status).toBe(200);

    const response = await GET(
      new Request(`${WORKSPACE_URL}?action=telemetry-recurrences&threshold=2`),
    );
    expect(response.status).toBe(200);
    const json = (await response.json()) as {
      ok?: boolean;
      result?: {
        recurrences?: Array<{ signature?: string; count?: number; lastTimestamp?: number }>;
      };
    };
    expect(json.ok).toBe(true);
    expect(Array.isArray(json.result?.recurrences)).toBe(true);

    const match = json.result?.recurrences?.find((group) => group.signature === `warn:${message}`);
    expect(match).toBeDefined();
    expect(match?.count).toBeGreaterThanOrEqual(2);
    expect(match?.lastTimestamp).toBe(2001);
  });

  it('rejects resolve-locale with an empty locale without touching the LLM', async () => {
    const response = await postAction({ action: 'resolve-locale', locale: '   ' });
    expect(response.status).toBe(400);
    const json = (await response.json()) as { ok?: boolean; error?: string };
    expect(json.ok).toBe(false);
    expect(json.error).toMatch(/non-empty BCP-47/i);
  });

  it('rejects generate-stream with an empty prompt', async () => {
    const response = await postAction({ action: 'generate-stream', prompt: '' });
    expect(response.status).toBe(400);
    const json = (await response.json()) as { ok?: boolean; error?: string };
    expect(json.ok).toBe(false);
    expect(json.error).toMatch(/non-empty prompt/i);
  });
});
