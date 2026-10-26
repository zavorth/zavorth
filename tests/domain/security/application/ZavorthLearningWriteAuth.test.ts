import {
  canActorWriteLearning,
  isLearningWriteAllowed,
  isLoopbackRemoteAddress,
  resolveLearningLoopApiUserId,
} from '../../../../src/domain/security/application/ZavorthLearningWriteAuth.js';

describe('ZavorthLearningWriteAuth', () => {
  describe('canActorWriteLearning (role-governed, fail-closed)', () => {
    it('allows only owner or trusted roles, on every surface', () => {
      for (const surface of ['telegram', 'whatsapp', 'discord', 'slack', 'signal', 'web', 'cli', 'desktop', 'matrix', 'future-surface-xyz']) {
        expect(canActorWriteLearning({ surface, userId: 'u1', actorRole: 'owner' })).toBe(true);
        expect(canActorWriteLearning({ surface, userId: 'u1', actorRole: 'trusted' })).toBe(true);
        expect(canActorWriteLearning({ surface, userId: 'u1', actorRole: 'guest' })).toBe(false);
        expect(canActorWriteLearning({ surface, userId: 'u1', actorRole: 'anonymous' })).toBe(false);
        expect(canActorWriteLearning({ surface, userId: 'u1', actorRole: 'random-role' })).toBe(false);
        expect(canActorWriteLearning({ surface, userId: 'u1' })).toBe(false);
      }
    });

    it('normalizes role casing and whitespace before deciding', () => {
      expect(canActorWriteLearning({ surface: 'telegram', actorRole: ' Owner ' })).toBe(true);
      expect(canActorWriteLearning({ surface: 'web', actorRole: 'TRUSTED' })).toBe(true);
    });

    it('denies missing role even when the caller enables the write flag (no allow-through channel privilege)', () => {
      expect(canActorWriteLearning({ surface: 'telegram', userId: 'any', allowLearningWrite: true })).toBe(false);
      expect(canActorWriteLearning({ surface: 'cli', userId: 'any', allowLearningWrite: true })).toBe(false);
    });

    it('explicit allowLearningWrite=false always denies, even for the owner', () => {
      expect(canActorWriteLearning({ surface: 'desktop', actorRole: 'owner', allowLearningWrite: false })).toBe(false);
    });

    it('isLearningWriteAllowed is an alias of canActorWriteLearning', () => {
      expect(isLearningWriteAllowed({ surface: 'discord', actorRole: 'trusted' })).toBe(true);
      expect(isLearningWriteAllowed({ surface: 'discord', actorRole: 'guest' })).toBe(false);
    });
  });

  describe('resolveLearningLoopApiUserId', () => {
    it('prefers session over requested userId', () => {
      expect(
        resolveLearningLoopApiUserId({
          requestedUserId: 'attacker',
          authUserId: 'session-user',
        }),
      ).toEqual({ ok: true, userId: 'session-user' });

      expect(
        resolveLearningLoopApiUserId({
          requestedUserId: 'control',
          authUserId: 'session-user',
          allowLocalUiWithoutAuth: false,
        }),
      ).toEqual({ ok: true, userId: 'session-user' });
    });

    it('allows local UI only when allowLocalUiWithoutAuth is true', () => {
      expect(
        resolveLearningLoopApiUserId({
          requestedUserId: 'control',
          authUserId: '',
          allowLocalUiWithoutAuth: true,
        }),
      ).toEqual({ ok: true, userId: 'control' });

      expect(
        resolveLearningLoopApiUserId({
          requestedUserId: 'desktop',
          authUserId: '',
          allowLocalUiWithoutAuth: true,
        }),
      ).toEqual({ ok: true, userId: 'desktop' });

      expect(
        resolveLearningLoopApiUserId({
          requestedUserId: 'local-user',
          authUserId: '',
          allowLocalUiWithoutAuth: true,
        }),
      ).toEqual({ ok: true, userId: 'local-user' });

      expect(
        resolveLearningLoopApiUserId({
          requestedUserId: '',
          authUserId: '',
          allowLocalUiWithoutAuth: true,
        }),
      ).toEqual({ ok: true, userId: 'control' });
    });

    it('forbids non-local userId on loopback without auth', () => {
      expect(
        resolveLearningLoopApiUserId({
          requestedUserId: 'alice',
          authUserId: '',
          allowLocalUiWithoutAuth: true,
        }),
      ).toEqual({ ok: false, error: 'forbidden_user_id' });
    });

    it('requires auth when local UI shortcut is off (fail closed)', () => {
      expect(
        resolveLearningLoopApiUserId({ requestedUserId: 'control', authUserId: '' }),
      ).toEqual({ ok: false, error: 'auth_required' });

      expect(
        resolveLearningLoopApiUserId({
          requestedUserId: 'control',
          authUserId: '',
          allowLocalUiWithoutAuth: false,
        }),
      ).toEqual({ ok: false, error: 'auth_required' });

      expect(
        resolveLearningLoopApiUserId({
          requestedUserId: 'desktop',
          authUserId: '',
          allowLocalUiWithoutAuth: false,
        }),
      ).toEqual({ ok: false, error: 'auth_required' });

      expect(
        resolveLearningLoopApiUserId({
          requestedUserId: '',
          authUserId: '',
          allowLocalUiWithoutAuth: false,
        }),
      ).toEqual({ ok: false, error: 'auth_required' });
    });

    it('forbids arbitrary unauth userId when shortcut is off', () => {
      expect(
        resolveLearningLoopApiUserId({
          requestedUserId: 'alice',
          authUserId: '',
          allowLocalUiWithoutAuth: false,
        }),
      ).toEqual({ ok: false, error: 'forbidden_user_id' });
    });

    it('allows session user when shortcut is off', () => {
      expect(
        resolveLearningLoopApiUserId({
          requestedUserId: 'control',
          authUserId: 'session-user',
          allowLocalUiWithoutAuth: false,
        }),
      ).toEqual({ ok: true, userId: 'session-user' });
    });
  });

  describe('isLoopbackRemoteAddress', () => {
    it('matches classic loopback peers', () => {
      expect(isLoopbackRemoteAddress('127.0.0.1')).toBe(true);
      expect(isLoopbackRemoteAddress('::1')).toBe(true);
      expect(isLoopbackRemoteAddress('::ffff:127.0.0.1')).toBe(true);
      expect(isLoopbackRemoteAddress('localhost')).toBe(true);
      expect(isLoopbackRemoteAddress('LOCALHOST')).toBe(true);
      expect(isLoopbackRemoteAddress('192.168.1.10')).toBe(false);
      expect(isLoopbackRemoteAddress('10.0.0.5')).toBe(false);
      expect(isLoopbackRemoteAddress('')).toBe(false);
      expect(isLoopbackRemoteAddress(null)).toBe(false);
      expect(isLoopbackRemoteAddress(undefined)).toBe(false);
    });
  });
});
