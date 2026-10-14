import { ScopedCapabilityGrantService } from '../../../src/domain/security/ScopedCapabilityGrantService.js';

describe('ScopedCapabilityGrantService (F26.5)', () => {
  const fixedNow = () => new Date('2026-09-21T10:00:00Z');

  it('issues a grant with expiry and verifies it before it lapses', () => {
    const service = new ScopedCapabilityGrantService({ now: fixedNow });
    const grant = service.issueGrant({
      capabilityId: 'google-mail.send',
      operations: ['send'],
      ttlMinutes: 60,
      blastRadiusEstimate: '1 recipient',
      reversible: true,
    });

    expect(grant.expiresAt).toBe('2026-09-21T11:00:00.000Z');
    const verify = service.verifyGrant(grant.grantId, 'send');
    expect(verify.ok).toBe(true);
  });

  it('rejects expired grants as grant_expired', () => {
    let time = new Date('2026-09-21T10:00:00Z').getTime();
    const service = new ScopedCapabilityGrantService({
      now: () => new Date(time),
    });
    const grant = service.issueGrant({
      capabilityId: 'google-mail.send',
      operations: ['send'],
      ttlMinutes: 5,
    });
    time = new Date('2026-09-21T10:06:00Z').getTime();

    const verify = service.verifyGrant(grant.grantId, 'send');
    expect(verify.ok).toBe(false);
    expect(verify.reason).toBe('grant_expired');
  });

  it('rejects operations outside the scope', () => {
    const service = new ScopedCapabilityGrantService({ now: fixedNow });
    const grant = service.issueGrant({
      capabilityId: 'google-mail.send',
      operations: ['read'],
      ttlMinutes: 60,
    });

    const verify = service.verifyGrant(grant.grantId, 'delete');
    expect(verify.ok).toBe(false);
    expect(verify.reason).toBe('operation_not_in_scope');
  });

  it('revokes a grant so verification fails afterwards', () => {
    const service = new ScopedCapabilityGrantService({ now: fixedNow });
    const grant = service.issueGrant({
      capabilityId: 'google-mail.send',
      operations: ['send'],
      ttlMinutes: 60,
    });

    service.revokeGrant(grant.grantId);
    const verify = service.verifyGrant(grant.grantId, 'send');
    expect(verify.ok).toBe(false);
    expect(verify.reason).toBe('grant_revoked');
  });

  it('produces natural-language audit lines', () => {
    const service = new ScopedCapabilityGrantService({ now: fixedNow });
    const grant = service.issueGrant({
      capabilityId: 'google-mail.send',
      operations: ['send', 'read'],
      ttlMinutes: 60,
      blastRadiusEstimate: 'all recipients',
      reversible: false,
      subjectId: 'ana',
    });

    const audit = service.toAuditNL(grant.grantId, 'what did it do?');
    expect(audit).toContain('google-mail.send');
    expect(audit).toContain('blastRadius=all recipients');
    expect(audit).toContain('irreversible');
  });
});
