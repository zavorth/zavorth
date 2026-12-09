import { describe, expect, it } from '@jest/globals';
import {
  GatewayRoomFederationService,
  buildRoomTurnIdempotencyKey,
} from '../../src/domain/gateway/application/GatewayRoomFederationService.js';
import {
  AgentCloudTransferService,
  buildResumableTransferChunks,
  type AgentHomeSnapshot,
} from '../../src/domain/workspace/application/AgentCloudTransferService.js';
import {
  canAutoRestartForUpdate,
  planDifferentialUpdate,
} from '../../apps/zavorth-desktop/electron/updater/differential-update-planner.js';

describe('P2 — Multi-Machine Federated Rooms, Local↔Cloud Transfer with Undo & Differential Updater', () => {
  it('enforces peer grants, authorityEpoch fencing, and room:<task>:<generation> idempotency', () => {
    const fed = new GatewayRoomFederationService();
    const now = 1_700_000_000_000;

    expect(buildRoomTurnIdempotencyKey('task-42', 3)).toBe('room:task-42:3');

    fed.registerPeerGrant({
      grantId: 'grant-1',
      roomId: 'room-alpha',
      memberId: 'bot-remote',
      installationId: 'inst-vps-1',
      targetUrl: 'https://vps1.example.com/rpc',
      capabilityDigest: 'cap-abc',
      authorityGatewayId: 'gw-home',
      ttlMs: 300_000,
      now,
    });

    const first = fed.claimPeerTurn({
      roomId: 'room-alpha',
      memberId: 'bot-remote',
      taskId: 'task-42',
      generation: 1,
      authorityEpoch: 1,
      now,
    });
    expect(first.admitted).toBe(true);

    const dup = fed.claimPeerTurn({
      roomId: 'room-alpha',
      memberId: 'bot-remote',
      taskId: 'task-42',
      generation: 1,
      authorityEpoch: 1,
      now: now + 1000,
    });
    expect(dup.admitted).toBe(false);
    if (!dup.admitted) expect(dup.reason).toBe('duplicate_in_flight');

    fed.closePeerTurn('room-alpha', 'bot-remote', 'task-42', 1, 'discarded', now + 2000);
    const afterDiscard = fed.claimPeerTurn({
      roomId: 'room-alpha',
      memberId: 'bot-remote',
      taskId: 'task-42',
      generation: 1,
      authorityEpoch: 1,
      now: now + 3000,
    });
    expect(afterDiscard.admitted).toBe(false);
    if (!afterDiscard.admitted) expect(afterDiscard.reason).toBe('discarded');

    const newEpoch = fed.promoteRoomAuthority('room-alpha');
    expect(newEpoch).toBe(2);

    const staleWriter = fed.claimPeerTurn({
      roomId: 'room-alpha',
      memberId: 'bot-remote',
      taskId: 'task-43',
      generation: 1,
      authorityEpoch: 1,
      now: now + 4000,
    });
    expect(staleWriter.admitted).toBe(false);
    if (!staleWriter.admitted) expect(staleWriter.reason).toBe('stale_epoch');
  });

  it('streams checksummed chunks with keep-host, paused routines, disabled bots, and 1-click Undo', () => {
    const localSource: AgentHomeSnapshot = {
      agentId: 'zavorth-main',
      hostIdentity: { provider: 'ollama-local', workspacePath: 'C:/Users/dev/work' },
      routines: [{ id: 'r1', name: 'Morning brief', cron: '0 8 * * *', enabled: true }],
      channels: [{ id: 'c1', kind: 'telegram', enabled: true }],
      memoryEntries: ['User prefers concise Portuguese answers'],
      skills: ['clean-code', 'github-ops'],
    };

    const cloudTarget: AgentHomeSnapshot = {
      agentId: 'zavorth-cloud',
      hostIdentity: {
        provider: 'zavorth-cloud',
        workspacePath: '/srv/zavorth',
        dashboardLogin: 'cloud-op@zavorth.ai',
      },
      routines: [],
      channels: [],
      memoryEntries: ['Initial cloud state'],
      skills: ['cloud-web'],
    };

    const { chunks } = buildResumableTransferChunks(localSource, { chunkBytes: 256 });
    expect(chunks.length).toBeGreaterThan(1);

    const svc = new AgentCloudTransferService();
    const applied = svc.applyTransferWithUndo(cloudTarget, chunks, {
      keepHost: true,
      disableMessagingBots: true,
      pauseRoutines: true,
    });

    expect(applied.ok).toBe(true);
    expect(applied.restoredState.hostIdentity.workspacePath).toBe('/srv/zavorth');
    expect(applied.restoredState.hostIdentity.dashboardLogin).toBe('cloud-op@zavorth.ai');
    expect(applied.restoredState.routines[0]?.enabled).toBe(false);
    expect(applied.restoredState.channels[0]?.enabled).toBe(false);
    expect(applied.restoredState.skills).toEqual(['clean-code', 'github-ops']);

    const rolledBack = svc.rollbackToUndoPoint(applied.undoPoint.undoPointId);
    expect(rolledBack).toEqual(cloudTarget);
  });

  it('plans coalesced 64 KiB differential byte ranges and guards auto-restart during active work', () => {
    const localBlocks = [
      { index: 0, offset: 0, size: 65536, sha256: 'aaa' },
      { index: 1, offset: 65536, size: 65536, sha256: 'bbb' },
      { index: 2, offset: 131072, size: 65536, sha256: 'ccc' },
      { index: 3, offset: 196608, size: 65536, sha256: 'ddd' },
    ];
    const remoteBlocks = [
      { index: 0, offset: 0, size: 65536, sha256: 'aaa' },
      { index: 1, offset: 65536, size: 65536, sha256: 'new-1' },
      { index: 2, offset: 131072, size: 65536, sha256: 'new-2' },
      { index: 3, offset: 196608, size: 65536, sha256: 'ddd' },
    ];

    const plan = planDifferentialUpdate(localBlocks, remoteBlocks);
    expect(plan.reusedBytes).toBe(131072);
    expect(plan.downloadBytes).toBe(131072);
    expect(plan.savingsRatio).toBe(0.5);
    expect(plan.ranges).toEqual([{ start: 65536, end: 196607, size: 131072 }]);

    expect(
      canAutoRestartForUpdate({ stage: 'ready-to-restart', activeTurnCount: 0, activeSubagentCount: 1 }).allowed,
    ).toBe(false);
    expect(
      canAutoRestartForUpdate({ stage: 'ready-to-restart', activeTurnCount: 0, activeSubagentCount: 0 }).allowed,
    ).toBe(true);
  });
});
