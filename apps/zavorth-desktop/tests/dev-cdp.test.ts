// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { describeDevCdpDecision, resolveDevCdpPort } from '../electron/dev-cdp.js';

describe('resolveDevCdpPort', () => {
  const dev = { isPackaged: false, devServer: 'http://127.0.0.1:5174' };

  it('opens the default port on a dev-server run', () => {
    expect(resolveDevCdpPort({ env: {}, ...dev })).toEqual({ port: 9222, reason: null });
  });

  it('honors an explicit valid port', () => {
    expect(resolveDevCdpPort({ env: { ZAVORTH_DESKTOP_CDP_PORT: '9333' }, ...dev })).toEqual({
      port: 9333,
      reason: null,
    });
  });

  it('packaged builds are always closed, whatever the env says', () => {
    expect(resolveDevCdpPort({ env: { ZAVORTH_DESKTOP_CDP_PORT: '9333' }, isPackaged: true, devServer: dev.devServer })).toEqual({
      port: null,
      reason: 'packaged',
    });
  });

  it('unpackaged dist runs without a dev server stay closed', () => {
    expect(resolveDevCdpPort({ env: {}, isPackaged: false, devServer: undefined })).toEqual({
      port: null,
      reason: 'no-dev-server',
    });
  });

  it.each(['0', 'off', 'false', 'no', ' OFF '])('opts out for %s', (value) => {
    expect(resolveDevCdpPort({ env: { ZAVORTH_DESKTOP_CDP_PORT: value }, ...dev })).toEqual({
      port: null,
      reason: 'opted-out',
    });
  });

  it.each(['80', '70000', 'abc', '9222.5'])('rejects invalid port %s', (value) => {
    expect(resolveDevCdpPort({ env: { ZAVORTH_DESKTOP_CDP_PORT: value }, ...dev })).toEqual({
      port: null,
      reason: 'invalid-port',
    });
  });
});

describe('describeDevCdpDecision', () => {
  it('stays silent for a healthy open and the common closed cases', () => {
    expect(describeDevCdpDecision({ port: 9222, reason: null })).toBeNull();
    expect(describeDevCdpDecision({ port: null, reason: 'packaged' })).toBeNull();
    expect(describeDevCdpDecision({ port: null, reason: 'no-dev-server' })).toBeNull();
  });

  it('explains actionable closures', () => {
    expect(describeDevCdpDecision({ port: null, reason: 'invalid-port' })).toContain('not a valid port');
    expect(describeDevCdpDecision({ port: null, reason: 'opted-out' })).toContain('disabled by ZAVORTH_DESKTOP_CDP_PORT');
  });
});
