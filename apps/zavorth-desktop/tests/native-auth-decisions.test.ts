// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  normalizeAdvertisedAuthProviders,
  oauthGuardMayHardFail,
  oauthSessionIsLive,
  oauthTicketFailureAuthMessage,
  resolveGatedDownloadAuth,
  resolveJsonBody,
  resolveOauthRestAuth,
  resolveReadinessProbeAuth,
  shouldRotateNativeTokenAfterRejection,
} from '../electron/bridge/gateway/NativeAuthDecisions.js';

describe('pinned auth decisions', () => {
  it('json body passes through unchanged (no double-encode)', () => {
    const body = { code: 'x', code_verifier: 'v' };
    expect(resolveJsonBody(body)).toBe(body);
  });

  it('live when bearer OR cookie session exists', () => {
    expect(oauthSessionIsLive(true, false)).toBe(true);
    expect(oauthSessionIsLive(false, true)).toBe(true);
    expect(oauthSessionIsLive(false, false)).toBe(false);
  });

  it('rest auth prefers bearer, falls back to cookie', () => {
    expect(resolveOauthRestAuth('tok')).toEqual({ kind: 'bearer', token: 'tok' });
    expect(resolveOauthRestAuth(null)).toEqual({ kind: 'cookie' });
    expect(resolveOauthRestAuth('')).toEqual({ kind: 'cookie' });
  });

  it('readiness probe mirrors rest auth; token mode presents connection token; local stays public', () => {
    expect(resolveReadinessProbeAuth('oauth', 'tok')).toEqual({ kind: 'bearer', token: 'tok' });
    expect(resolveReadinessProbeAuth('oauth', null)).toEqual({ kind: 'cookie' });
    expect(resolveReadinessProbeAuth('token', null, 'ctok')).toEqual({ kind: 'token', token: 'ctok' });
    expect(resolveReadinessProbeAuth('local', 'tok', 'ctok')).toEqual({ kind: 'public' });
    expect(resolveReadinessProbeAuth(undefined)).toEqual({ kind: 'public' });
  });

  it('gated download mirrors oauth rest, else connection token', () => {
    expect(resolveGatedDownloadAuth('oauth', 'tok')).toEqual({ kind: 'bearer', token: 'tok' });
    expect(resolveGatedDownloadAuth('oauth', null, 'ctok')).toEqual({ kind: 'cookie' });
    expect(resolveGatedDownloadAuth('token', 'tok', 'ctok')).toEqual({ kind: 'token', token: 'ctok' });
  });

  it('guard may hard-fail unless every advertised provider is password-only', () => {
    expect(oauthGuardMayHardFail([])).toBe(true);
    expect(oauthGuardMayHardFail(undefined)).toBe(true);
    expect(oauthGuardMayHardFail([{ name: 'basic', supportsPassword: true }])).toBe(false);
    expect(oauthGuardMayHardFail(['basic'])).toBe(false);
    expect(oauthGuardMayHardFail([{ name: 'portal', supportsPassword: false }])).toBe(true);
    expect(oauthGuardMayHardFail([{ name: 'basic' }, { name: 'portal', supportsPassword: false }])).toBe(true);
  });

  it('provider normalization accepts strings and snake_case flags', () => {
    expect(normalizeAdvertisedAuthProviders(['basic', ' portal '])).toEqual([
      { name: 'basic', supportsPassword: true },
      { name: 'portal', supportsPassword: false },
    ]);
    expect(normalizeAdvertisedAuthProviders([{ name: 'x', supports_password: true }])).toEqual([
      { name: 'x', supportsPassword: true },
    ]);
    expect(normalizeAdvertisedAuthProviders('nope')).toEqual([]);
  });

  it('ticket failure copy distinguishes not-signed-in from expired', () => {
    expect(oauthTicketFailureAuthMessage(false)).toContain('not signed in');
    expect(oauthTicketFailureAuthMessage(true)).toContain('expired');
  });

  it('only structured 401 earns a forced rotation', () => {
    const err401 = Object.assign(new Error('401: unauthorized'), { statusCode: 401 });
    const err403 = Object.assign(new Error('403: forbidden'), { statusCode: 403 });
    expect(shouldRotateNativeTokenAfterRejection(err401)).toBe(true);
    expect(shouldRotateNativeTokenAfterRejection(err403)).toBe(false);
    expect(shouldRotateNativeTokenAfterRejection(new Error('socket hang up'))).toBe(false);
    expect(shouldRotateNativeTokenAfterRejection('401: unauthorized')).toBe(false);
  });
});
