// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { LEGACY_OAUTH_PARTITION, resolveOauthPartition } from '../electron/bridge/gateway/OauthPartition.js';

const registry = {
  primary: 'main',
  connections: [
    { id: 'main', kind: 'remote', authMode: 'oauth', url: 'https://gw.example.com' },
    { id: 'box-b', kind: 'remote', authMode: 'oauth', url: 'https://gw.example.com:8443' },
    { id: 'cloud-1', kind: 'cloud', authMode: 'oauth', url: 'https://cloud.example.com' },
    { id: 'tok-1', kind: 'remote', authMode: 'token', url: 'https://tok.example.com' },
  ],
};

describe('resolveOauthPartition', () => {
  it('non-primary remote oauth entries get their own colon-free partition', () => {
    const partition = resolveOauthPartition('https://gw.example.com:8443/api/status', { registry });
    expect(partition).toBe('persist:zavorth-remote-oauth-conn-box-b');
    expect(partition).not.toContain('%');
    expect(partition.slice('persist:zavorth-remote-oauth-conn-'.length)).not.toContain(':');
  });

  it('primary, cloud, token-auth and unmatched requests stay on the legacy jar', () => {
    expect(resolveOauthPartition('https://gw.example.com/api/status', { registry })).toBe(LEGACY_OAUTH_PARTITION);
    expect(resolveOauthPartition('https://cloud.example.com/api/status', { registry })).toBe(LEGACY_OAUTH_PARTITION);
    expect(resolveOauthPartition('https://tok.example.com/api/status', { registry })).toBe(LEGACY_OAUTH_PARTITION);
    expect(resolveOauthPartition('https://unknown.example.com/', { registry })).toBe(LEGACY_OAUTH_PARTITION);
    expect(resolveOauthPartition('not-a-url', { registry })).toBe(LEGACY_OAUTH_PARTITION);
    expect(resolveOauthPartition('https://gw.example.com/', {})).toBe(LEGACY_OAUTH_PARTITION);
  });

  it('does not match look-alike suffix hosts', () => {
    expect(resolveOauthPartition('https://gw.example.com.evil.tld/api', { registry })).toBe(LEGACY_OAUTH_PARTITION);
    expect(resolveOauthPartition('https://gw.example.com:8443.evil.tld/api', { registry })).toBe(LEGACY_OAUTH_PARTITION);
  });

  it('v1 remote url keeps the legacy jar even for the matching entry', () => {
    const withV1 = resolveOauthPartition('https://gw.example.com:8443/api/status', {
      registry,
      v1RemoteUrl: 'https://gw.example.com:8443',
    });
    expect(withV1).toBe(LEGACY_OAUTH_PARTITION);
  });

  it('sanitizes connection ids into the partition component', () => {
    const reg = {
      primary: 'main',
      connections: [{ id: 'weird id/x', kind: 'remote', authMode: 'oauth', url: 'https://w.example.com' }],
    };
    const partition = resolveOauthPartition('https://w.example.com/api', { registry: reg });
    expect(partition).not.toContain('%');
    expect(partition).toContain('weird');
  });
});
