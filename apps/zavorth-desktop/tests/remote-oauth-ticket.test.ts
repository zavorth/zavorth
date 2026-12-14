// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  resolveRemoteOauthTicket,
  rosterSourceEnumerationTimeoutMs,
} from '../electron/bridge/gateway/RemoteOauthTicket.js';
import { ReauthLatch } from '../electron/bridge/gateway/ReauthLatch.js';
import { isGatewayAuthRejection } from '../electron/bridge/gateway/ConnectionProfile.js';

describe('rosterSourceEnumerationTimeoutMs', () => {
  it('gives oauth remote sources the extended enumeration budget', () => {
    expect(rosterSourceEnumerationTimeoutMs({ kind: 'remote', authMode: 'oauth' })).toBe(30_000);
    expect(rosterSourceEnumerationTimeoutMs({ kind: 'cloud', authMode: 'oauth' })).toBe(30_000);
    expect(rosterSourceEnumerationTimeoutMs({ kind: 'remote', authMode: 'token' })).toBe(10_000);
    expect(rosterSourceEnumerationTimeoutMs({ kind: 'local' })).toBe(10_000);
  });
});

describe('resolveRemoteOauthTicket', () => {
  it('returns the minted ticket and snapshots native state only for copy', async () => {
    const mint = vi.fn(async () => 'ticket-1');
    const hasNativeSession = vi.fn(() => true);
    await expect(
      resolveRemoteOauthTicket('https://gw.example.com', {}, { hasNativeSession, mintGatewayWsTicket: mint }),
    ).resolves.toBe('ticket-1');
    expect(hasNativeSession).toHaveBeenCalledWith('https://gw.example.com');
  });

  it('tags auth rejections as needsOauthLogin + reauth-required with status preserved', async () => {
    const failure = Object.assign(new Error('401: unauthorized'), { statusCode: 401 });
    const promise = resolveRemoteOauthTicket('https://gw.example.com', {}, {
      hasNativeSession: () => true,
      mintGatewayWsTicket: async () => {
        throw failure;
      },
    });
    await expect(promise).rejects.toMatchObject({ needsOauthLogin: true, isReauthRequired: true, statusCode: 401 });
    await expect(promise).rejects.toThrow('expired');
  });

  it('uses not-signed-in copy when there was no decryptable native session', async () => {
    const failure = Object.assign(new Error('403: forbidden'), { statusCode: 403 });
    await expect(
      resolveRemoteOauthTicket('https://gw.example.com', {}, {
        hasNativeSession: () => false,
        mintGatewayWsTicket: async () => {
          throw failure;
        },
      }),
    ).rejects.toThrow('not signed in');
  });

  it('classifies cloud server faults as backend-down with status preserved', async () => {
    const failure = Object.assign(new Error('503: unavailable'), { statusCode: 503 });
    const promise = resolveRemoteOauthTicket('https://agent-1.agents.zavorth.com', {}, {
      hasNativeSession: () => false,
      mintGatewayWsTicket: async () => {
        throw failure;
      },
    });
    await expect(promise).rejects.toMatchObject({ isCloudBackendDown: true, statusCode: 503 });
  });

  it('keeps transport failures as transport copy without reauth flags', async () => {
    const promise = resolveRemoteOauthTicket('https://gw.example.com', {}, {
      hasNativeSession: () => false,
      mintGatewayWsTicket: async () => {
        throw new Error('socket hang up');
      },
    });
    await expect(promise).rejects.toThrow('Could not reach');
    await expect(promise).rejects.not.toMatchObject({ needsOauthLogin: true });
  });
});

describe('ReauthLatch + isGatewayAuthRejection', () => {
  it('recognizes structured flags and 401/403 only', () => {
    expect(isGatewayAuthRejection(Object.assign(new Error('x'), { needsOauthLogin: true }))).toBe(true);
    expect(isGatewayAuthRejection(Object.assign(new Error('401: x'), { statusCode: 401 }))).toBe(true);
    expect(isGatewayAuthRejection(Object.assign(new Error('403: x'), { statusCode: 403 }))).toBe(true);
    expect(isGatewayAuthRejection(Object.assign(new Error('500: x'), { statusCode: 500 }))).toBe(false);
    expect(isGatewayAuthRejection(new Error('401: text only'))).toBe(false);
  });

  it('latches once until reset; non-auth errors never latch', () => {
    const latch = new ReauthLatch();
    const authError = Object.assign(new Error('401: x'), { statusCode: 401 });
    expect(latch.trigger(authError)).toBe(true);
    expect(latch.latched).toBe(true);
    expect(latch.trigger(authError)).toBe(false);
    latch.reset();
    expect(latch.latched).toBe(false);
    expect(latch.trigger(new Error('boom'))).toBe(false);
    expect(latch.latched).toBe(false);
  });
});
