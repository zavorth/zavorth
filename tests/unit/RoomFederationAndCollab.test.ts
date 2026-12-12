import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from '@jest/globals';
import {
  RoomCollaborationService,
  sanitizeMessageForLanShare,
} from '../../src/domain/gateway/application/RoomCollaborationService.js';
import { GatewayRoomFederationService } from '../../src/domain/gateway/application/GatewayRoomFederationService.js';

describe('Onda U1: Unified Salas, Multi-Machine Federation, Threads, Feedback & LAN Share', () => {
  it('persists thread lifecycle states, private agent corrections, and credential-stripped LAN shares', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-onda-u1-'));
    try {
      const collab = new RoomCollaborationService(tmp);

      const thread = collab.setThreadState({
        roomId: 'room-eng',
        threadId: 'msg-101',
        state: 'closed',
        title: 'API Refactor',
        extractedMessageIds: ['msg-101', 'msg-102'],
        movedOutOfChannel: true,
      });
      expect(thread.state).toBe('closed');
      expect(collab.listThreadMetadata('room-eng')).toHaveLength(1);

      const fb = collab.recordFeedback({
        roomId: 'room-eng',
        messageId: 'msg-105',
        agentId: 'bot-dev',
        kind: 'down',
        correction: 'Always run typecheck before claiming green.',
      });
      expect(fb.kind).toBe('down');
      expect(collab.listFeedback('room-eng')[0]?.correction).toContain('typecheck');

      expect(sanitizeMessageForLanShare('Use token sk-secret1234567890abcdef please')).toBe(
        'Use token [REDACTED] please',
      );

      const share = collab.createLanShare({
        roomId: 'room-eng',
        roomTitle: 'Engineering Room',
        originBaseUrl: 'http://127.0.0.1:20128',
        messages: [
          {
            id: 'm1',
            author: 'Operator',
            role: 'user',
            body: 'Bearer ghp_1234567890abcdef123456',
            timestamp: Date.now(),
          },
        ],
      });
      expect(share.shareUrl).toContain(`/api/rooms/lan-share?token=${share.token}`);
      expect(share.messages[0]?.body).toBe('[REDACTED]');
      expect(collab.getLanShare(share.token)?.roomTitle).toBe('Engineering Room');

      expect(collab.revokeLanShare(share.token)).toBe(true);
      expect(collab.getLanShare(share.token)).toBeNull();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('enforces multi-machine peer grants, authorityEpoch fencing, and idempotent turn dispatch', () => {
    const fed = new GatewayRoomFederationService();
    const grant = fed.registerPeerGrant({
      grantId: 'grant-1',
      roomId: 'room-ops',
      memberId: 'mac-studio',
      installationId: 'node-mac-studio',
      targetUrl: 'http://192.168.1.50:20128',
      capabilityDigest: 'sha256:abc',
      authorityGatewayId: 'local-gw',
    });
    expect(grant.authorityEpoch).toBe(1);

    const firstClaim = fed.claimPeerTurn({
      roomId: 'room-ops',
      memberId: 'mac-studio',
      taskId: 'task-42',
      generation: 1,
      authorityEpoch: 1,
    });
    expect(firstClaim.admitted).toBe(true);

    const dupClaim = fed.claimPeerTurn({
      roomId: 'room-ops',
      memberId: 'mac-studio',
      taskId: 'task-42',
      generation: 1,
      authorityEpoch: 1,
    });
    expect(dupClaim.admitted).toBe(false);
    if (!dupClaim.admitted) {
      expect(dupClaim.reason).toBe('duplicate_in_flight');
    }

    const closed = fed.closePeerTurn('room-ops', 'mac-studio', 'task-42', 1, 'completed');
    expect(closed?.state).toBe('completed');

    const nextEpoch = fed.promoteRoomAuthority('room-ops');
    expect(nextEpoch).toBe(2);
  });
});
