import { describe, expect, it } from 'vitest';

import {
  extractDeepLinkFromArgv,
  parseDeepLink,
  ZAVORTH_DEV_PROTOCOL,
  ZAVORTH_PROTOCOL,
} from '../src/core/contracts/deep-link.js';

describe('parseDeepLink', () => {
  it('parses a settings tab', () => {
    const target = parseDeepLink('zavorth://settings/providers');

    expect(target).toMatchObject({
      kind: 'settings',
      name: 'providers',
      params: {},
    });
  });

  it('parses query parameters', () => {
    const target = parseDeepLink('zavorth://settings/providers?pview=keys');

    expect(target?.params).toEqual({ pview: 'keys' });
  });

  it('parses a surface without a name', () => {
    expect(parseDeepLink('zavorth://onboarding')).toMatchObject({
      kind: 'onboarding',
      name: null,
    });
  });

  it('accepts the legacy desktop settings shape', () => {
    expect(parseDeepLink('zavorth://desktop?settings=mcp')).toMatchObject({
      kind: 'settings',
      name: 'mcp',
    });
  });

  it('accepts the development scheme', () => {
    expect(parseDeepLink(`${ZAVORTH_DEV_PROTOCOL}://workspace`)).toMatchObject({
      kind: 'workspace',
    });
  });

  it('rejects another scheme', () => {
    expect(parseDeepLink('https://settings/providers')).toBeNull();
  });

  it('rejects an unknown kind', () => {
    expect(parseDeepLink('zavorth://unknown/thing')).toBeNull();
  });

  it('rejects a nested path', () => {
    expect(parseDeepLink('zavorth://settings/providers/keys')).toBeNull();
  });

  it('rejects a traversal segment', () => {
    expect(parseDeepLink('zavorth://settings/..')).toBeNull();
    expect(parseDeepLink('zavorth://settings/%2e%2e')).toBeNull();
  });

  it('rejects a control character', () => {
    expect(parseDeepLink('zavorth://settings/prov\u0000iders')).toBeNull();
  });

  it('parses an mcp install link with name and config params', () => {
    const target = parseDeepLink('zavorth://mcp/install?name=github&config=eyJ1cmwiOiJodHRwczovL2V4YW1wbGUuY29tIn0');

    expect(target).toMatchObject({
      kind: 'mcp-install',
      name: 'github',
      params: { name: 'github', config: 'eyJ1cmwiOiJodHRwczovL2V4YW1wbGUuY29tIn0' },
    });
  });

  it('accepts an mcp install link longer than the generic cap', () => {
    const config = 'e'.repeat(3000);
    const target = parseDeepLink(`zavorth://mcp/install?name=big&config=${config}`);

    expect(target?.kind).toBe('mcp-install');
    expect(target?.params.config).toBe(config);
  });

  it('rejects mcp install links with a wrong path, missing params, or oversize', () => {
    expect(parseDeepLink('zavorth://mcp/other?name=github&config=abc')).toBeNull();
    expect(parseDeepLink('zavorth://mcp/install?name=github')).toBeNull();
    expect(parseDeepLink('zavorth://mcp/install?config=abc')).toBeNull();
    expect(parseDeepLink(`zavorth://mcp/install?name=big&config=${'e'.repeat(70_000)}`)).toBeNull();
  });

  it('rejects a link longer than the limit', () => {
    expect(parseDeepLink(`zavorth://settings/${'a'.repeat(2100)}`)).toBeNull();
  });
});

describe('extractDeepLinkFromArgv', () => {
  it('finds the first matching argument', () => {
    expect(
      extractDeepLinkFromArgv(['zavorth.exe', '--flag', 'zavorth://settings/about']),
    ).toBe('zavorth://settings/about');
  });

  it('uses the provided scheme list', () => {
    expect(extractDeepLinkFromArgv(['zavorth-dev://workspace'], [ZAVORTH_PROTOCOL])).toBeNull();
    expect(
      extractDeepLinkFromArgv(['zavorth-dev://workspace'], [ZAVORTH_DEV_PROTOCOL]),
    ).toBe('zavorth-dev://workspace');
  });

  it('returns null when no argument is a link', () => {
    expect(extractDeepLinkFromArgv(['zavorth.exe', '--flag'])).toBeNull();
  });
});
