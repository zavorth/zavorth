import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  SecurityRevocationAuthorityService,
  SecurityRevocationAuthorityServiceError,
} from '../../../src/domain/security/SecurityRevocationAuthorityService.js';

describe('SecurityRevocationAuthorityService', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-security-revocation-'));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('starts a fresh authority at version zero', () => {
    const authority = new SecurityRevocationAuthorityService({ rootDir: root });

    expect(authority.getCurrentVersion()).toBe(0);
    expect(authority.getRevocationVersion({
      tenantId: 'tenant-a',
      sessionId: 'session-a',
      principalId: 'user-a',
    })).toBe(0);
  });

  it('revokes only the requested tenant scope and bumps its counter', () => {
    const authority = new SecurityRevocationAuthorityService({ rootDir: root, now: () => new Date('2026-11-24T10:00:00.000Z') });

    const record = authority.revoke({ tenantId: 'tenant-a', expectedVersion: 0, reason: 'tenant revoked' });

    expect(record.version).toBe(1);
    expect(record.revision).toBe(1);
    expect(authority.getRevocationVersion({
      tenantId: 'tenant-a',
      sessionId: 'session-a',
      principalId: 'user-a',
    })).toBe(1);
    expect(authority.getRevocationVersion({
      tenantId: 'tenant-b',
      sessionId: 'session-b',
      principalId: 'user-b',
    })).toBe(0);
  });

  it('revokes a principal and a session independently', () => {
    const authority = new SecurityRevocationAuthorityService({ rootDir: root });

    authority.revoke({ principalId: 'user-a', expectedVersion: 0 });
    expect(authority.getRevocationVersion({
      tenantId: 'tenant-a',
      sessionId: 'session-a',
      principalId: 'user-a',
    })).toBe(1);

    authority.revoke({ sessionId: 'session-b', tenantId: 'tenant-b', expectedVersion: 1 });
    expect(authority.getRevocationVersion({
      tenantId: 'tenant-b',
      sessionId: 'session-b',
      principalId: 'user-b',
    })).toBe(1);
    expect(authority.getRevocationVersion({
      tenantId: 'tenant-b',
      sessionId: 'session-c',
      principalId: 'user-b',
    })).toBe(0);
  });

  it('keeps an unrelated tenant authorized after another tenant is revoked', () => {
    const authority = new SecurityRevocationAuthorityService({ rootDir: root });

    authority.revoke({ tenantId: 'tenant-a', expectedVersion: 0 });
    authority.revoke({ tenantId: 'tenant-a', expectedVersion: 1 });

    expect(authority.getRevocationVersion({
      tenantId: 'tenant-a',
      sessionId: 'session-a',
      principalId: 'user-a',
    })).toBe(2);
    expect(authority.getRevocationVersion({
      tenantId: 'tenant-b',
      sessionId: 'session-b',
      principalId: 'user-b',
    })).toBe(0);
    expect(authority.getCurrentVersion()).toBe(2);
  });

  it('rejects a stale compare-and-swap without publishing a new revision', () => {
    const authority = new SecurityRevocationAuthorityService({ rootDir: root });
    authority.revoke({ principalId: 'user-a', expectedVersion: 0 });

    expect(() => authority.revoke({ principalId: 'user-b', expectedVersion: 0 })).toThrow(
      SecurityRevocationAuthorityServiceError,
    );
    expect(authority.getCurrentVersion()).toBe(1);
  });

  it('rejects revocation without a usable scope', () => {
    const authority = new SecurityRevocationAuthorityService({ rootDir: root });

    expect(() => authority.revoke({ expectedVersion: 0 })).toThrow(
      SecurityRevocationAuthorityServiceError,
    );
  });
});