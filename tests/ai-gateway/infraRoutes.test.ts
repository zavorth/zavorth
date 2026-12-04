import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { POST as handleDrain } from '../../src/ai-gateway/app/api/infra/drain/route.js';
import { GET as handleStatus } from '../../src/ai-gateway/app/api/infra/status/route.js';
import { readRuns } from '../../src/ai-gateway/app/api/web/learning-dreams/route.js';
import { STARTUP_EPOCH } from '../../src/ai-gateway/lib/gracefulShutdown.js';
import { SqliteAgentRunStore } from '../../src/domain/execution/infrastructure/agent/flows/SqliteAgentRunStore.js';
import type { UniversalAgentRun } from '../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

jest.mock('@/lib/api/requireManagementAuth', () => ({
  requireManagementAuth: async () => null,
  requireStrictManagementAuth: async () => null,
}));

function createLearningRun(
  id: string,
  status: UniversalAgentRun['status'],
  updatedAt: string,
): UniversalAgentRun {
  return {
    id,
    traceId: `trace-${id}`,
    requestId: `request-${id}`,
    sessionId: `session-${id}`,
    userId: 'test-user',
    channel: 'web',
    title: id,
    input: `execute ${id}`,
    workspace: 'workspace-a',
    status,
    createdAt: '2026-04-26T14:00:00.000Z',
    updatedAt,
    summary: `${id}-sqlite-state`,
    events: [],
    toolExposure: { mode: 'safe', summary: 'safe', tools: [] },
    replyPorts: [],
    modelProfile: { providerLabel: 'test', modelLabel: 'test', routingPolicy: 'direct' },
    approvals: [],
    artifacts: [],
    memorySignals: [],
    metadata: {},
  };
}

describe('Infra API Routes', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('GET /api/infra/status returns current shutdown state', async () => {
    const response = await handleStatus();
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data).toEqual({
      shuttingDown: false,
      activeRequests: 0,
      epoch: STARTUP_EPOCH,
    });
  });

  it('POST /api/infra/drain returns 400 on invalid payload', async () => {
    const req = new Request('http://localhost/api/infra/drain', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const response = await handleDrain(req);
    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.error).toContain('epoch is required');
  });

  it('POST /api/infra/drain returns 400 on epoch mismatch', async () => {
    const req = new Request('http://localhost/api/infra/drain', {
      method: 'POST',
      body: JSON.stringify({ epoch: STARTUP_EPOCH - 1 }),
    });
    const response = await handleDrain(req);
    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.error).toBe('Epoch mismatch');
  });

  it('POST /api/infra/drain triggers SIGTERM on correct epoch', async () => {
    const killSpy = jest.spyOn(process, 'kill').mockImplementation(((_pid: number, _signal?: string | number) => {}) as unknown as (pid: number, signal?: string | number) => boolean);
    
    const req = new Request('http://localhost/api/infra/drain', {
      method: 'POST',
      body: JSON.stringify({ epoch: STARTUP_EPOCH }),
    });
    const response = await handleDrain(req);
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.success).toBe(true);

    // Advance timer past the 500ms delay in route.ts
    jest.advanceTimersByTime(501);
    expect(killSpy).toHaveBeenCalledWith(process.pid, 'SIGTERM');

    killSpy.mockRestore();
  });
});

describe('Learning dreams run persistence', () => {
  it('reads post-cutover SQLite pages without falling back to legacy run JSON', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-learning-runs-'));
    const runtimeDir = path.join(root, 'data', 'runtime');
    fs.mkdirSync(runtimeDir, { recursive: true });
    const dbPath = path.join(root, 'learning-runs.db');
    let store: SqliteAgentRunStore | null = null;

    try {
      fs.writeFileSync(path.join(runtimeDir, 'universal-agent-runs.json'), JSON.stringify({
        runs: [
          {
            id: 'sqlite-current',
            status: 'completed',
            summary: 'stale-json-state',
            workspace: 'workspace-a',
            updatedAt: '2026-04-26T15:10:00.000Z',
          },
          {
            id: 'legacy-only',
            status: 'completed',
            workspace: 'workspace-a',
            updatedAt: '2026-04-26T15:11:00.000Z',
          },
        ],
      }), 'utf8');

      store = new SqliteAgentRunStore({ dbPath });
      const running = Array.from({ length: 100 }, (_, index) => createLearningRun(
        `sqlite-running-${index}`,
        'running',
        new Date(Date.parse('2026-04-26T15:00:00.000Z') + index * 1000).toISOString(),
      ));
      store.saveRuns([
        createLearningRun('sqlite-current', 'completed', '2026-04-26T14:59:00.000Z'),
        ...running,
      ]);
      const listRuns = jest.spyOn(store, 'listRuns');

      const runs = readRuns(root, 'workspace-a', store);

      expect(runs).toEqual([
        expect.objectContaining({
          id: 'sqlite-current',
          summary: 'sqlite-current-sqlite-state',
        }),
      ]);
      expect(runs.some((run) => run.id === 'legacy-only')).toBe(false);
      expect(listRuns).toHaveBeenCalledTimes(2);
      expect(listRuns.mock.calls[0][0]).toEqual({ limit: 100, cursor: undefined });
      expect(listRuns.mock.calls[1][0]?.cursor).toEqual({
        id: expect.stringContaining('sqlite-running-'),
        updatedAt: expect.any(String),
      });
    } finally {
      store?.close();
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
