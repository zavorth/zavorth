import {
  isTrustedExecutionProfile,
  resolveComputerUseAllowed,
  resolveComputerUseExplicit,
  resolveComputerUseProfile,
  selectBrowserIsolation,
} from '../../src/shared/config/computerUseGate.js';
import { ZavorthYamlSchema } from '../../src/shared/config/zavorthYaml.js';

describe('zavorth.yml computerUse section', () => {
  it('parses enabled, profile and browserIsolation', () => {
    const parsed = ZavorthYamlSchema.parse({
      computerUse: { enabled: true, profile: 'trusted', browserIsolation: 'sidecar' },
    });
    expect(parsed.computerUse?.enabled).toBe(true);
    expect(parsed.computerUse?.profile).toBe('trusted');
    expect(parsed.computerUse?.browserIsolation).toBe('sidecar');
  });

  it('rejects non-boolean enabled', () => {
    expect(() => ZavorthYamlSchema.parse({ computerUse: { enabled: 'yes' } })).toThrow();
  });
});

describe('resolveComputerUseExplicit', () => {
  it('prefers explicit yaml over env', () => {
    expect(
      resolveComputerUseExplicit({ yamlEnabled: false, env: { ZAVORTH_COMPUTER_USE_ENABLED: 'true' } }),
    ).toEqual({ explicit: false, source: 'yaml' });
    expect(
      resolveComputerUseExplicit({ yamlEnabled: true, env: { ZAVORTH_COMPUTER_USE_ENABLED: 'false' } }),
    ).toEqual({ explicit: true, source: 'yaml' });
  });

  it('honors the deprecated env flag with source labeled', () => {
    expect(resolveComputerUseExplicit({ env: { ZAVORTH_COMPUTER_USE_ENABLED: 'true' } })).toEqual({
      explicit: true,
      source: 'env-deprecated',
    });
    expect(resolveComputerUseExplicit({ env: { ZAVORTH_COMPUTER_USE_ENABLED: 'FALSE' } })).toEqual({
      explicit: false,
      source: 'env-deprecated',
    });
  });

  it('returns null explicit when nothing is set', () => {
    expect(resolveComputerUseExplicit({ env: {} })).toEqual({ explicit: null, source: 'profile-default' });
  });
});

describe('resolveComputerUseAllowed preserves per-site profile chains', () => {
  const webKeys = [
    'ZAVORTH_COMPUTER_USE_PROFILE',
    'ZAVORTH_WEB_RUNTIME_PROFILE',
    'ZAVORTH_MCP_PROFILE',
  ] as const;
  const agentKeys = ['ZAVORTH_COMPUTER_USE_PROFILE', 'ZAVORTH_MCP_PROFILE'] as const;

  it('allows on trusted profile through the full chain', () => {
    const env = { ZAVORTH_WEB_RUNTIME_PROFILE: 'trusted' };
    expect(resolveComputerUseAllowed({ env, profileKeys: [...webKeys] })).toEqual({
      allowed: true,
      source: 'profile-default',
    });
  });

  it('keeps the agent chain narrower: web-only profile does not enable the agent path', () => {
    const env = { ZAVORTH_WEB_RUNTIME_PROFILE: 'trusted' };
    expect(
      resolveComputerUseAllowed({ env, profileKeys: [...agentKeys] }).allowed,
    ).toBe(false);
    expect(
      resolveComputerUseAllowed({
        env: { ZAVORTH_MCP_PROFILE: 'dangerous' },
        profileKeys: [...agentKeys],
      }).allowed,
    ).toBe(true);
  });

  it('denies on safe default with empty env', () => {
    expect(resolveComputerUseAllowed({ env: {} }).allowed).toBe(false);
  });

  it('yaml profile overrides env profiles', () => {
    expect(
      resolveComputerUseAllowed({
        yamlProfile: 'trusted',
        env: { ZAVORTH_COMPUTER_USE_PROFILE: 'safe' },
        profileKeys: [...webKeys],
      }).allowed,
    ).toBe(true);
  });
});

describe('resolveComputerUseProfile', () => {
  it('falls back to safe when nothing is configured', () => {
    expect(resolveComputerUseProfile({ env: {} })).toBe('safe');
  });
});

describe('isTrustedExecutionProfile', () => {
  it('accepts trusted and dangerous, case-insensitively', () => {
    expect(isTrustedExecutionProfile('trusted')).toBe(true);
    expect(isTrustedExecutionProfile('Dangerous')).toBe(true);
    expect(isTrustedExecutionProfile('safe')).toBe(false);
    expect(isTrustedExecutionProfile('')).toBe(false);
  });
});

describe('selectBrowserIsolation precedence', () => {
  it('orders request over yaml over env over none', () => {
    expect(
      selectBrowserIsolation({ requestValue: 'sidecar', yamlValue: 'host', envValue: 'ephemeral' }),
    ).toEqual({ value: 'sidecar', source: 'request' });
    expect(selectBrowserIsolation({ yamlValue: 'host', envValue: 'ephemeral' })).toEqual({
      value: 'host',
      source: 'yaml',
    });
    expect(selectBrowserIsolation({ envValue: 'ephemeral' })).toEqual({
      value: 'ephemeral',
      source: 'env-deprecated',
    });
    expect(selectBrowserIsolation({})).toEqual({ value: '', source: 'none' });
  });

  it('trims values and ignores blanks', () => {
    expect(selectBrowserIsolation({ requestValue: '  ', yamlValue: ' sidecar ' })).toEqual({
      value: 'sidecar',
      source: 'yaml',
    });
  });
});
