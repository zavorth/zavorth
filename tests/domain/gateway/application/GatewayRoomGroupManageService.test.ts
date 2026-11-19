import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  GatewayRoomGroupManageService,
  type GatewayRoomGroupManageResult,
} from '../../../../src/domain/gateway/application/GatewayRoomGroupManageService.js';

describe('GatewayRoomGroupManageService', () => {
  const actorSessionId = 'session-actor';

  const tempDirs: string[] = [];

  function makeService(): GatewayRoomGroupManageService {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-group-manage-'));
    tempDirs.push(dir);
    return new GatewayRoomGroupManageService({ directory: dir });
  }

  afterEach(() => {
    for (const dir of tempDirs) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup errors.
      }
    }
    tempDirs.length = 0;
  });

  const groupId = 'group-manage-1';

  it('create operation creates a group and audits it', async () => {
    const service = makeService();
    const created: Record<string, unknown> = { id: groupId, name: 'Test Group', routing: 'everyone' };

    const result = (await service.manage({
      op: 'create',
      groupId,
      actorSessionId,
      params: { name: 'Test Group', routing: 'everyone' },
      execute: async () => created,
    })) as GatewayRoomGroupManageResult;

    expect(result.ok).toBe(true);
    expect(result.op).toBe('create');
    expect(result.groupId).toBe(groupId);
    expect(result.data).toEqual(created);

    const audit = service.auditFor(groupId);
    expect(audit).toHaveLength(1);
    expect(audit[0].op).toBe('create');
    expect(audit[0].actorSessionId).toBe(actorSessionId);
    expect(audit[0].result.ok).toBe(true);
  });

  it('invite operation adds a member', async () => {
    const service = makeService();
    const updated: Record<string, unknown> = {
      id: groupId,
      name: 'Test Group',
      sessionIds: ['session-a', 'session-b'],
      routing: 'everyone',
    };

    const result = (await service.manage({
      op: 'invite',
      groupId,
      actorSessionId,
      params: { groupId, memberId: 'session-b' },
      execute: async () => updated,
    })) as GatewayRoomGroupManageResult;

    expect(result.ok).toBe(true);
    expect(result.op).toBe('invite');
    expect(result.data).toEqual(updated);

    const audit = service.auditFor(groupId);
    expect(audit.filter((r) => r.op === 'invite')).toHaveLength(1);
    expect(audit[0].params.memberId).toBe('session-b');
  });

  it('set_leader operation defines the leader', async () => {
    const service = makeService();
    const updated: Record<string, unknown> = {
      id: groupId,
      name: 'Test Group',
      sessionIds: ['session-a', 'session-b'],
      leaderSessionId: 'session-b',
      routing: 'lead',
    };

    const result = (await service.manage({
      op: 'set_leader',
      groupId,
      actorSessionId,
      params: { groupId, leaderSessionId: 'session-b' },
      execute: async () => updated,
    })) as GatewayRoomGroupManageResult;

    expect(result.ok).toBe(true);
    expect(result.op).toBe('set_leader');
    expect(result.data).toEqual(updated);
  });

  it('set_policy operation changes routing policy', async () => {
    const service = makeService();
    const updated: Record<string, unknown> = {
      id: groupId,
      name: 'Test Group',
      sessionIds: ['session-a', 'session-b'],
      leaderSessionId: 'session-b',
      routing: 'auto',
    };

    const result = (await service.manage({
      op: 'set_policy',
      groupId,
      actorSessionId,
      params: { groupId, routing: 'auto' },
      execute: async () => updated,
    })) as GatewayRoomGroupManageResult;

    expect(result.ok).toBe(true);
    expect(result.op).toBe('set_policy');
    expect(result.data).toEqual(updated);
  });

  it('send operation routes a message', async () => {
    const service = makeService();
    const sent: Record<string, unknown> = {
      groupId,
      turnId: 'turn-1',
      policy: 'everyone',
      recipients: ['session-a', 'session-b'],
      assignments: [{ sessionId: 'session-a', ok: true }, { sessionId: 'session-b', ok: true }],
    };

    const result = (await service.manage({
      op: 'send',
      groupId,
      actorSessionId,
      params: { groupId, message: 'hello group' },
      execute: async () => sent,
    })) as GatewayRoomGroupManageResult;

    expect(result.ok).toBe(true);
    expect(result.op).toBe('send');
    expect(result.data).toEqual(sent);
  });

  it('failed operation records error in audit', async () => {
    const service = makeService();

    const result = (await service.manage({
      op: 'set_leader',
      groupId,
      actorSessionId,
      params: { groupId, leaderSessionId: 'unknown' },
      execute: async () => {
        throw new Error('Unknown session group');
      },
    })) as GatewayRoomGroupManageResult;

    expect(result.ok).toBe(false);
    expect(result.op).toBe('set_leader');
    expect(result.error).toContain('Unknown session group');

    const audit = service.auditFor(groupId);
    expect(audit[0].result.ok).toBe(false);
    expect(audit[0].result.error).toContain('Unknown session group');
  });

  it('audit is isolated by group', async () => {
    const service = makeService();

    await service.manage({
      op: 'create',
      groupId: 'group-a',
      actorSessionId,
      params: { name: 'A' },
      execute: async () => ({ id: 'group-a' }),
    });
    await service.manage({
      op: 'create',
      groupId: 'group-b',
      actorSessionId,
      params: { name: 'B' },
      execute: async () => ({ id: 'group-b' }),
    });

    expect(service.auditFor('group-a')).toHaveLength(1);
    expect(service.auditFor('group-b')).toHaveLength(1);
    expect(service.auditFor('group-c')).toHaveLength(0);
  });
});
