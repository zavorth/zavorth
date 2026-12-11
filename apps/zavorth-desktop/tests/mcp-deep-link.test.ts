import { describe, expect, it } from 'vitest';

import { parseMcpInstallDeepLink } from '../src/core/marketplace/mcpDeepLink';

function b64url(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

describe('parseMcpInstallDeepLink', () => {
  it('accepts an http server config', () => {
    const config = { url: 'https://mcp.example.com/sse' };
    const result = parseMcpInstallDeepLink({ name: 'remote', config: b64url(config) });

    expect(result).toEqual({ ok: true, request: { name: 'remote', config, transport: 'http' } });
  });

  it('accepts a stdio server config', () => {
    const config = { command: 'npx', args: ['-y', 'server-filesystem'] };
    const result = parseMcpInstallDeepLink({ name: 'files', config: b64url(config) });

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.request.transport).toBe('stdio');
  });

  it('rejects an invalid server name', () => {
    const result = parseMcpInstallDeepLink({ name: 'bad name!', config: b64url({ url: 'https://x.example.com' }) });
    expect(result).toEqual({ ok: false, error: 'invalid_name' });
  });

  it('rejects a config carrying both url and command', () => {
    const result = parseMcpInstallDeepLink({
      name: 'mixed',
      config: b64url({ url: 'https://x.example.com', command: 'npx' }),
    });
    expect(result).toEqual({ ok: false, error: 'invalid_shape' });
  });

  it('rejects a config with neither url nor command', () => {
    const result = parseMcpInstallDeepLink({ name: 'empty', config: b64url({ env: {} }) });
    expect(result).toEqual({ ok: false, error: 'invalid_shape' });
  });

  it('rejects a non-http url', () => {
    const result = parseMcpInstallDeepLink({ name: 'local', config: b64url({ url: 'file:///etc/passwd' }) });
    expect(result).toEqual({ ok: false, error: 'invalid_url' });
  });

  it('rejects malformed base64 and non-object JSON', () => {
    expect(parseMcpInstallDeepLink({ name: 'x', config: '!!!not-base64!!!' })).toEqual({
      ok: false,
      error: 'bad_encoding',
    });
    expect(parseMcpInstallDeepLink({ name: 'x', config: b64url([1, 2, 3]) })).toEqual({
      ok: false,
      error: 'not_an_object',
    });
  });

  it('rejects a missing config and an oversized payload', () => {
    expect(parseMcpInstallDeepLink({ name: 'x' })).toEqual({ ok: false, error: 'missing_config' });
    const big = b64url({ url: 'https://x.example.com', pad: 'p'.repeat(40_000) });
    expect(parseMcpInstallDeepLink({ name: 'big', config: big })).toEqual({
      ok: false,
      error: 'payload_too_large',
    });
  });
});
