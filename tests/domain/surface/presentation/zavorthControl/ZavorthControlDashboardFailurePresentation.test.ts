import path from 'path';

import { ZavorthControlDashboardAssetReader } from '../../../../../src/domain/surface/presentation/zavorthControl/ZavorthControlDashboardAssetReader.js';

const ROOT = path.resolve(__dirname, '../../../../..');
const script = new ZavorthControlDashboardAssetReader({ projectRoot: ROOT }).read('script');

/**
 * Phase U3 contract, now pinned against the dashboard that ships at
 * assets/zavorth-control. The retired web-console shell exposed
 * renderCliErrorToText/buildCliFailureError; the dashboard carries the same
 * contract through messageFromErrorPayload/messageFromCaughtError: failures are
 * composed into operator copy, and a raw error object never reaches the surface.
 */
describe('dashboard failure presentation', () => {
  it('exposes the unified failure renderer to the browser', () => {
    expect(script).toContain('function messageFromErrorPayload(payload, fallback');
    expect(script).toContain('function messageFromCaughtError(error, fallback');
  });

  it('falls back to composed copy instead of echoing a raw error object', () => {
    expect(script).toContain("String(error?.message || '').trim()");
    expect(script).toContain("if (message && message !== '[object Object]') return message;");
    expect(script).toContain('return messageFromErrorPayload(error?.payload, fallback);');
  });

  it('never chooses between a raw error and a string on the display path', () => {
    const rawDisplays = script
      .split('\n')
      .map((line) => line.trim())
      .filter((trimmed) => trimmed.startsWith('//') === false)
      .filter((trimmed) => /(^|[^?\w])err\.message\s*\?/.test(trimmed) || /\.message\s*:\s*String\(/.test(trimmed));

    expect(rawDisplays).toEqual([]);
  });

  it('reads composed copy from a server-composed error payload', () => {
    expect(script).toContain('payload?.error');
    expect(script).toContain('payload?.message');
    expect(script).toContain('payload?.reason');
    expect(script).toContain('payload?.detail');
  });
});