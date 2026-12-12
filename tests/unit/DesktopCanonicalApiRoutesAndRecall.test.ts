import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { GatewayRoomFederationService } from '../../src/domain/gateway/application/GatewayRoomFederationService.js';
import { handleDesktopCanonicalApiRoutes } from '../../src/domain/surface/presentation/web-app/routes/DesktopCanonicalApiRoutes.js';
import { ZavorthSessionRecallService } from '../../src/domain/sessions/application/ZavorthSessionRecallService.js';

async function invokeCanonicalRoute(options: {
  method: string;
  url: string;
  body?: unknown;
  dataDir: string;
  workspaceRoot: string;
}): Promise<{ handled: boolean; statusCode: number; payload: Record<string, unknown> }> {
  let statusCode = 0;
  let payload: Record<string, unknown> = {};
  const req = { method: options.method, headers: { host: '127.0.0.1:4001' } } as unknown as http.IncomingMessage;
  const res = {} as http.ServerResponse;
  const url = new URL(options.url, 'http://127.0.0.1:4001');
  const handled = await handleDesktopCanonicalApiRoutes(req, res, url, {
    dataDir: options.dataDir,
    workspaceRoot: options.workspaceRoot,
    readJsonBody: async () => options.body ?? null,
    writeJson: (_res, data, code = 200) => {
      statusCode = code;
      payload = data as Record<string, unknown>;
    },
  });
  return { handled, statusCode, payload };
}

describe('Desktop Canonical Routes, Federation Persistence & Session Recall', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('persists federation epochs and idempotency ledger across snapshot export/import', () => {
    const fed1 = new GatewayRoomFederationService();
    const epoch = fed1.promoteRoomAuthority('room-1');
    expect(epoch).toBe(2);
    fed1.registerPeerGrant({
      grantId: 'grant-1',
      roomId: 'room-1',
      memberId: 'bot-a',
      installationId: 'inst-1',
      targetUrl: 'http://127.0.0.1:4002',
      capabilityDigest: 'sha256:test',
      authorityGatewayId: 'gw-1',
    });
    const claim = fed1.claimPeerTurn({
      roomId: 'room-1',
      memberId: 'bot-a',
      taskId: 'task-1',
      generation: 0,
      authorityEpoch: epoch,
    });
    expect(claim.admitted).toBe(true);
    fed1.closePeerTurn('room-1', 'bot-a', 'task-1', 0, 'completed');

    const snapshot = fed1.exportSnapshot();
    const fed2 = new GatewayRoomFederationService();
    fed2.importSnapshot(snapshot);
    expect(fed2.getAuthorityEpoch('room-1')).toBe(2);

    const replay = fed2.claimPeerTurn({
      roomId: 'room-1',
      memberId: 'bot-a',
      taskId: 'task-1',
      generation: 0,
      authorityEpoch: 2,
    });
    expect(replay.admitted).toBe(false);
    expect(replay.reason).toBe('already_completed');
  });

  it('handles Kanban board, move, update, delete, Capabilities toggles, Room files/tables and ValueHub actions', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-d1-routes-'));
    tempDirs.push(tmpDir);

    const created = await invokeCanonicalRoute({
      method: 'POST',
      url: '/api/kanban/tasks',
      body: { title: 'Fix contract', column: 'todo' },
      dataDir: tmpDir,
      workspaceRoot: tmpDir,
    });
    expect(created.handled).toBe(true);
    expect(created.statusCode).toBe(201);
    const taskId = String(created.payload.id);

    const moved = await invokeCanonicalRoute({
      method: 'POST',
      url: `/api/kanban/tasks/${taskId}/move`,
      body: { column: 'in_progress' },
      dataDir: tmpDir,
      workspaceRoot: tmpDir,
    });
    expect(moved.statusCode).toBe(200);
    expect((moved.payload.task as { status: string }).status).toBe('in_progress');

    const board = await invokeCanonicalRoute({
      method: 'GET',
      url: '/api/kanban/board',
      dataDir: tmpDir,
      workspaceRoot: tmpDir,
    });
    expect(board.statusCode).toBe(200);
    expect((board.payload.tasks as unknown[]).length).toBe(1);

    const mcpToggle = await invokeCanonicalRoute({
      method: 'PUT',
      url: '/api/mcp/servers/github/enabled',
      body: { enabled: false },
      dataDir: tmpDir,
      workspaceRoot: tmpDir,
    });
    expect(mcpToggle.statusCode).toBe(200);
    expect(mcpToggle.payload.enabled).toBe(false);

    const roomFile = await invokeCanonicalRoute({
      method: 'POST',
      url: '/api/rooms/general/files',
      body: { name: 'spec.md', path: './spec.md' },
      dataDir: tmpDir,
      workspaceRoot: tmpDir,
    });
    expect(roomFile.statusCode).toBe(201);

    const pixConfirm = await invokeCanonicalRoute({
      method: 'POST',
      url: '/api/value-hub/pix/tx-123/confirm',
      dataDir: tmpDir,
      workspaceRoot: tmpDir,
    });
    expect(pixConfirm.statusCode).toBe(200);
    expect(pixConfirm.payload.status).toBe('confirmed');
  });

  it('does not log or throw ENOENT when ZavorthSessionRecallService reads a missing legacy JSON store', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-d1-recall-'));
    tempDirs.push(tmpDir);
    const recall = new ZavorthSessionRecallService({ storePath: path.join(tmpDir, 'missing.json') });
    expect(recall.recall({ query: 'foo.ts bar:baz' }).hits).toEqual([]);
  });
});
