import { SessionPresenceService } from '../../../src/application/actors/SessionPresenceService.js';
import { AgentContextTaintTracker } from '../../../src/domain/security/sentinel/AgentContextTaintTracker.js';
import { ActorRegistryService } from '../../../src/application/actors/ActorRegistryService.js';
import { ScopedCapabilityGrantService } from '../../../src/domain/security/ScopedCapabilityGrantService.js';
import type { ActorSqliteStore } from '../../../src/infrastructure/actors/ActorSqliteStore.js';

describe('SessionPresenceService & Session Invite Sharing', () => {
  describe('SessionPresenceService', () => {
    it('records heartbeat, derives deterministic color, and tracks operator presence', () => {
      const currentTime = new Date('2026-09-23T12:00:00.000Z');
      const service = new SessionPresenceService({
        now: () => currentTime,
      });

      const presence = service.recordHeartbeat({
        sessionId: 'session-alpha',
        operatorId: 'op-1',
        displayName: 'Alice Operator',
        role: 'operator',
        activeView: 'editor',
      });

      expect(presence).toMatchObject({
        sessionId: 'session-alpha',
        operatorId: 'op-1',
        displayName: 'Alice Operator',
        role: 'operator',
        activeView: 'editor',
        isTyping: false,
        lastSeenAt: '2026-09-23T12:00:00.000Z',
      });
      expect(presence.color).toMatch(/^#[0-9a-f]{6}$/);

      const list = service.listActiveOperators('session-alpha');
      expect(list).toHaveLength(1);
      expect(list[0].operatorId).toBe('op-1');
    });

    it('prunes inactive operators exceeding maxAgeMs threshold', () => {
      let currentTime = new Date('2026-09-23T12:00:00.000Z');
      const service = new SessionPresenceService({
        now: () => currentTime,
      });

      service.recordHeartbeat({
        sessionId: 'session-alpha',
        operatorId: 'op-1',
        displayName: 'Alice',
      });

      // Advance time beyond 30s
      currentTime = new Date('2026-09-23T12:00:35.000Z');

      service.recordHeartbeat({
        sessionId: 'session-alpha',
        operatorId: 'op-2',
        displayName: 'Bob',
      });

      const active = service.listActiveOperators('session-alpha', 30_000);
      expect(active).toHaveLength(1);
      expect(active[0].operatorId).toBe('op-2');
    });

    it('manages typing status and session departures', () => {
      const service = new SessionPresenceService();

      service.recordHeartbeat({
        sessionId: 'session-beta',
        operatorId: 'op-3',
        displayName: 'Charlie',
      });

      expect(service.setTypingStatus('session-beta', 'op-3', true)).toBe(true);
      expect(service.listActiveOperators('session-beta')[0].isTyping).toBe(true);

      expect(service.setTypingStatus('session-beta', 'non-existent', true)).toBe(false);

      expect(service.leaveSession('session-beta', 'op-3')).toBe(true);
      expect(service.listActiveOperators('session-beta')).toHaveLength(0);
    });

    it('evaluates role-based permissions and enforces fail-closed lockout on TAINTED sessions', () => {
      const taintTracker = new AgentContextTaintTracker();
      const service = new SessionPresenceService({ taintTracker });

      service.recordHeartbeat({
        sessionId: 'session-gamma',
        operatorId: 'owner-user',
        displayName: 'Owner User',
        role: 'owner',
      });

      service.recordHeartbeat({
        sessionId: 'session-gamma',
        operatorId: 'operator-user',
        displayName: 'Staff Operator',
        role: 'operator',
      });

      service.recordHeartbeat({
        sessionId: 'session-gamma',
        operatorId: 'guest-user',
        displayName: 'Visitor Guest',
        role: 'guest',
      });

      // 1. CLEAN session
      expect(service.evaluatePermission('session-gamma', 'owner-user', 'execute').allowed).toBe(true);
      expect(service.evaluatePermission('session-gamma', 'operator-user', 'write').allowed).toBe(true);
      expect(service.evaluatePermission('session-gamma', 'guest-user', 'read').allowed).toBe(true);
      expect(service.evaluatePermission('session-gamma', 'guest-user', 'suggest').allowed).toBe(true);
      expect(service.evaluatePermission('session-gamma', 'guest-user', 'write').allowed).toBe(false);
      expect(service.evaluatePermission('session-gamma', 'guest-user', 'execute').allowed).toBe(false);

      // 2. TAINTED session
      taintTracker.getOrCreateSession('session-gamma').level = 'TAINTED';

      // Guest write/execute is locked out
      const guestWrite = service.evaluatePermission('session-gamma', 'guest-user', 'write');
      expect(guestWrite.allowed).toBe(false);
      expect(guestWrite.reason).toContain('TAINTED');

      const guestExec = service.evaluatePermission('session-gamma', 'guest-user', 'execute');
      expect(guestExec.allowed).toBe(false);
      expect(guestExec.reason).toContain('TAINTED');

      // Operator execute locked out under taint without untaint lease
      const operatorExec = service.evaluatePermission('session-gamma', 'operator-user', 'execute');
      expect(operatorExec.allowed).toBe(false);
      expect(operatorExec.reason).toContain('TAINTED');

      // Owner retains authority
      expect(service.evaluatePermission('session-gamma', 'owner-user', 'read').allowed).toBe(true);
    });
  });

  describe('ActorRegistryService Session Invites', () => {
    const mockStore: ActorSqliteStore = {
      getActorById: jest.fn(),
      getActorByPlatformRef: jest.fn(),
      upsertActor: jest.fn(),
      bindActorToBundle: jest.fn(),
      updateActorStatus: jest.fn(),
      getActorBundle: jest.fn(),
      listActors: jest.fn(() => []),
      deleteActor: jest.fn(() => true),
    } as unknown as ActorSqliteStore;

    it('issues, verifies, and revokes scoped session invite tokens', () => {
      const currentTime = new Date('2026-09-23T12:00:00.000Z');
      const grantService = new ScopedCapabilityGrantService({
        now: () => currentTime,
      });
      const registry = new ActorRegistryService(mockStore, grantService);

      const invite = registry.createSessionInvite({
        sessionId: 'session-multiplayer-1',
        inviterActorId: 'act-owner-42',
        role: 'suggest',
        ttlMinutes: 60,
      });

      expect(invite.inviteToken).toMatch(/^cap-grant-/);
      expect(invite.sessionId).toBe('session-multiplayer-1');
      expect(invite.role).toBe('suggest');
      expect(invite.expiresAt).toBe('2026-09-23T13:00:00.000Z');

      // Successful verification
      const verifySuccess = registry.verifySessionInvite(
        invite.inviteToken,
        'session-multiplayer-1',
        'suggest',
      );
      expect(verifySuccess.ok).toBe(true);
      expect(verifySuccess.role).toBe('suggest');

      // Fails on session mismatch
      const verifyMismatch = registry.verifySessionInvite(
        invite.inviteToken,
        'other-session',
      );
      expect(verifyMismatch.ok).toBe(false);
      expect(verifyMismatch.reason).toBe('session_mismatch');

      // Fails after revocation
      expect(registry.revokeSessionInvite(invite.inviteToken)).toBe(true);
      const verifyRevoked = registry.verifySessionInvite(
        invite.inviteToken,
        'session-multiplayer-1',
      );
      expect(verifyRevoked.ok).toBe(false);
      expect(verifyRevoked.reason).toBe('grant_revoked');
    });
  });
});
