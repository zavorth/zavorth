import { describe, expect, it } from 'vitest';

import {
  PENDING_APPROVAL_TTL_MINUTES,
  RISK_MAX_DURATION_MINUTES,
  computeGrantExpiry,
  computePendingApprovalExpiry,
  resolvePendingApproval,
  type ApprovalGrant,
  type ApprovalGrantScope,
  type ApprovalRiskLevel,
} from '../../../src/domain/approval';

const MINUTE_MS = 60_000;

describe('approval grant scope', () => {
  it('knows the four scopes', () => {
    const scopes: readonly ApprovalGrantScope[] = ['once', 'session', 'duration', 'always'];

    expect(scopes).toEqual(['once', 'session', 'duration', 'always']);
  });

  it('carries the duration on a duration grant', () => {
    const durationGrant: ApprovalGrant = { scope: 'duration', durationMinutes: 30 };
    const standingGrant: ApprovalGrant = { scope: 'always' };

    expect(durationGrant.scope).toBe('duration');
    expect(durationGrant.durationMinutes).toBe(30);
    expect(standingGrant).toEqual({ scope: 'always' });
  });
});

describe('risk time-to-live tables', () => {
  it('caps the duration of a grant per risk level', () => {
    expect(RISK_MAX_DURATION_MINUTES).toEqual({
      safe: 1440,
      low: 1440,
      medium: 120,
      high: 15,
      critical: 0,
      unknown: 0,
    });
  });

  it('keeps a pending request answerable per risk level', () => {
    expect(PENDING_APPROVAL_TTL_MINUTES).toEqual({
      safe: 1440,
      low: 1440,
      medium: 120,
      high: 15,
      critical: 15,
      unknown: 15,
    });
  });

  it('covers every risk level in both tables', () => {
    const riskLevels: readonly ApprovalRiskLevel[] = [
      'safe',
      'low',
      'medium',
      'high',
      'critical',
      'unknown',
    ];

    for (const riskLevel of riskLevels) {
      expect(RISK_MAX_DURATION_MINUTES[riskLevel]).toBeTypeOf('number');
      expect(PENDING_APPROVAL_TTL_MINUTES[riskLevel]).toBeTypeOf('number');
    }
  });
});

describe('expiry computation', () => {
  it('adds the pending window to the start instant', () => {
    expect(computePendingApprovalExpiry('medium', 1_000)).toBe(1_000 + 120 * MINUTE_MS);
    expect(computePendingApprovalExpiry('critical', 0)).toBe(15 * MINUTE_MS);
    expect(computePendingApprovalExpiry('safe', 0)).toBe(1440 * MINUTE_MS);
  });

  it('adds the grant window to the start instant', () => {
    expect(computeGrantExpiry('high', 1_000)).toBe(1_000 + 15 * MINUTE_MS);
    expect(computeGrantExpiry('critical', 1_000)).toBe(1_000);
    expect(computeGrantExpiry('unknown', 1_000)).toBe(1_000);
  });
});

describe('resolvePendingApproval', () => {
  const request = {
    id: 'request-1',
    subject: 'write to the workspace',
    riskLevel: 'medium' as ApprovalRiskLevel,
    requestedAt: 10_000,
  };

  it('keeps a live request pending', () => {
    const resolution = resolvePendingApproval(request, 10_000 + 60 * MINUTE_MS);

    expect(resolution.state).toBe('pending');
    expect(resolution.expired).toBe(false);
    expect(resolution.mayStillBeGranted).toBe(true);
    expect(resolution.expiresAt).toBe(10_000 + 120 * MINUTE_MS);
    expect(resolution.remainingMs).toBe(60 * MINUTE_MS);
    expect(resolution.requestId).toBe('request-1');
    expect(resolution.riskLevel).toBe('medium');
  });

  it('expires a request once the window has passed', () => {
    const resolution = resolvePendingApproval(request, 10_000 + 120 * MINUTE_MS);

    expect(resolution.state).toBe('expired');
    expect(resolution.expired).toBe(true);
    expect(resolution.remainingMs).toBe(0);
  });

  it('never turns an expired request into an approval', () => {
    const resolution = resolvePendingApproval(request, 10_000 + 121 * MINUTE_MS);

    expect(resolution.mayStillBeGranted).toBe(false);
  });
});
