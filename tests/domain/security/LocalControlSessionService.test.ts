import {
  LocalControlSessionService,
  LocalControlSessionServiceError,
} from '../../../src/domain/security/LocalControlSessionService.js';

const BASE_REQUEST = {
  tenantId: 'tenant-a',
  principalId: 'user-a',
  workspaceId: 'workspace-a',
  scope: 'native-http-control',
  authenticationStrength: 'local-trusted-device' as const,
};

describe('LocalControlSessionService', () => {
  it('issues an opaque session that never returns its stored secret', () => {
    const service = new LocalControlSessionService({ now: () => new Date('2026-11-24T10:00:00.000Z') });

    const issued = service.openSession(BASE_REQUEST);
    const resumed = service.resumeSession(issued.secret);

    expect(issued.secret).not.toBe('');
    expect(resumed.id).toBe(issued.session.id);
    expect(Object.keys(resumed)).not.toContain('secret');
    expect(JSON.stringify(resumed)).not.toContain(issued.secret);
  });

  it('reuses the newest live session of a principal for token authentication', () => {
    const service = new LocalControlSessionService();
    const first = service.openSession(BASE_REQUEST);

    const reused = service.ensurePrincipalSession({
      ...BASE_REQUEST,
      authenticationStrength: 'legacy-scoped-token',
    });

    expect(reused.id).toBe(first.session.id);
  });

  it('denies an unknown, empty, or revoked presented session', () => {
    const service = new LocalControlSessionService();
    const issued = service.openSession(BASE_REQUEST);
    service.closeSession(issued.secret);

    expect(() => service.resumeSession(issued.secret)).toThrow(LocalControlSessionServiceError);
    expect(() => service.resumeSession('not-a-session')).toThrow(
      expect.objectContaining({ code: 'SESSION_NOT_FOUND' }),
    );
    expect(() => service.resumeSession('')).toThrow(
      expect.objectContaining({ code: 'INVALID_CREDENTIAL' }),
    );
  });

  it('expires a session by idleness before any effect is authorized', () => {
    let now = new Date('2026-11-24T10:00:00.000Z');
    const service = new LocalControlSessionService({ now: () => now, idleTtlMs: 60_000 });

    const issued = service.openSession(BASE_REQUEST);
    now = new Date('2026-11-24T10:00:59.000Z');
    expect(service.resumeSession(issued.secret).id).toBe(issued.session.id);

    now = new Date('2026-11-24T10:01:01.000Z');
    expect(() => service.resumeSession(issued.secret)).toThrow(
      expect.objectContaining({ code: 'SESSION_EXPIRED' }),
    );
  });

  it('caps renewal at the absolute session lifetime', () => {
    let now = new Date('2026-11-24T10:00:00.000Z');
    const service = new LocalControlSessionService({
      now: () => now,
      idleTtlMs: 2 * 60 * 60 * 1000,
      absoluteTtlMs: 3 * 60 * 60 * 1000,
    });

    const issued = service.openSession(BASE_REQUEST);
    now = new Date('2026-11-24T11:30:00.000Z');
    const renewed = service.renewSession(issued.secret);

    // The idle window alone would run to 13:30, but the absolute cap ends the
    // session three hours after it was issued.
    expect(Date.parse(renewed.expiresAt)).toBe(Date.parse(issued.session.issuedAt) + 3 * 60 * 60 * 1000);
    expect(Date.parse(renewed.expiresAt)).toBeLessThan(now.getTime() + 2 * 60 * 60 * 1000);
  });

  it('rejects a principal or tenant session after the canonical authority revokes it', () => {
    const counters: Record<string, number> = {};
    const revocationAuthority = {
      getRevocationVersion: (scope: { tenantId: string; sessionId: string; principalId: string }): number => {
        const keys = [
          `tenant:${scope.tenantId}`,
          `session:${scope.sessionId}`,
          `principal:${scope.principalId}`,
        ].filter((key) => !key.endsWith(':'));
        return keys.reduce((current, key) => Math.max(current, counters[key] || 0), 0);
      },
      getCurrentVersion: () => 1,
      revoke: (request: { sessionId?: string; principalId?: string; tenantId?: string }): void => {
        const key = request.sessionId
          ? `session:${request.sessionId}`
          : request.principalId
            ? `principal:${request.principalId}`
            : `tenant:${request.tenantId}`;
        counters[key] = (counters[key] || 0) + 1;
      },
    };

    const service = new LocalControlSessionService({ revocationAuthority });
    const issued = service.openSession(BASE_REQUEST);
    const second = service.openSession({ ...BASE_REQUEST, principalId: 'user-b' });

    service.revokePrincipal('user-a', 'operator revoked');

    expect(() => service.resumeSession(issued.secret)).toThrow(
      expect.objectContaining({ code: 'SESSION_EXPIRED' }),
    );
    expect(service.resumeSession(second.secret).id).toBe(second.session.id);
  });

  it('rejects a revocation request without a usable scope', () => {
    const service = new LocalControlSessionService();

    expect(() => service.revokePrincipal('')).toThrow(
      expect.objectContaining({ code: 'INVALID_REQUEST' }),
    );
    expect(() => service.revokeTenant('')).toThrow(
      expect.objectContaining({ code: 'INVALID_REQUEST' }),
    );
  });
});