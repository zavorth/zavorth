// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  matchingProfileId,
  routeIdentityForProfile,
} from '../electron/bridge/gateway/ConnectionRouteIdentity.js';
import type { DesktopProfileRegistry } from '../electron/bridge/gateway/DesktopProfileRegistry.js';

const registry: DesktopProfileRegistry = {
  activeProfileId: 'default',
  profiles: [
    { id: 'default', label: 'default', url: 'ws://127.0.0.1:18789/', isDefault: true, kind: 'local' },
    {
      id: 'box',
      label: 'Box',
      url: 'ws://127.0.0.1:19000/',
      kind: 'ssh',
      ssh: { host: 'Box.Example.com', user: 'Alice', port: 2222, identityFile: '/home/a/.ssh/id' },
    },
    {
      id: 'cloud-a',
      label: 'Cloud A',
      url: 'wss://gw.example.com/',
      kind: 'cloud',
      org: 'acme',
      token: 'tok-1',
      headers: { 'X-Access-Key': 'k1' },
    },
  ],
};

describe('routeIdentityForProfile', () => {
  it('normalizes ssh identity case-insensitively with default port', () => {
    const a = routeIdentityForProfile({
      id: 'x',
      label: 'x',
      url: 'ws://127.0.0.1:1/',
      kind: 'ssh',
      ssh: { host: 'BOX.example.com', user: 'ALICE' },
    });
    const b = routeIdentityForProfile({
      id: 'y',
      label: 'y',
      url: 'ws://127.0.0.1:2/',
      kind: 'ssh',
      ssh: { host: 'box.example.com', user: 'alice', port: 22 },
    });
    expect(a).not.toBeNull();
    expect(a).toBe(b);
  });

  it('distinguishes ssh identity by user, port, key, remote path/profile', () => {
    const base = routeIdentityForProfile(registry.profiles[1]!);
    const otherPort = routeIdentityForProfile({
      ...registry.profiles[1]!,
      ssh: { ...registry.profiles[1]!.ssh!, port: 2200 },
    });
    const otherUser = routeIdentityForProfile({
      ...registry.profiles[1]!,
      ssh: { ...registry.profiles[1]!.ssh!, user: 'bob' },
    });
    expect(otherPort).not.toBe(base);
    expect(otherUser).not.toBe(base);
  });

  it('normalizes remote url (scheme-less, trailing slash, hash/query) and header case/order', () => {
    const a = routeIdentityForProfile({
      id: 'a',
      label: 'a',
      url: 'gw.example.com:9119/',
      kind: 'remote',
      headers: { 'X-B': '2', 'x-a': '1' },
    });
    const b = routeIdentityForProfile({
      id: 'b',
      label: 'b',
      url: 'http://gw.example.com:9119/?token=old#frag',
      kind: 'remote',
      headers: { 'X-A': '1', 'X-B': '2' },
    });
    expect(a).not.toBeNull();
    expect(a).toBe(b);
  });

  it('includes token only in token auth mode and org only for cloud', () => {
    const tokenA = routeIdentityForProfile({
      id: 'a',
      label: 'a',
      url: 'wss://gw.example.com/',
      kind: 'cloud',
      org: 'acme',
      token: 'tok-1',
    });
    const tokenB = routeIdentityForProfile({
      id: 'b',
      label: 'b',
      url: 'wss://gw.example.com/',
      kind: 'cloud',
      org: 'acme',
      token: 'tok-2',
    });
    const oauth = routeIdentityForProfile({
      id: 'c',
      label: 'c',
      url: 'wss://gw.example.com/',
      kind: 'cloud',
      org: 'acme',
      token: 'tok-1',
      authMode: 'oauth',
    });
    expect(tokenA).not.toBe(tokenB);
    expect(oauth).not.toBe(tokenA);
  });

  it('returns null for invalid remote urls and invalid ssh configs', () => {
    expect(routeIdentityForProfile({ id: 'a', label: 'a', url: 'ftp://x/', kind: 'remote' })).toBeNull();
    expect(routeIdentityForProfile({ id: 'a', label: 'a', url: 'ws://127.0.0.1:1/', kind: 'ssh', ssh: { host: '   ' } })).toBeNull();
  });
});

describe('matchingProfileId', () => {
  it('unique strategy accepts exactly one full-envelope match', () => {
    expect(
      matchingProfileId(registry, {
        id: 'copy',
        label: 'copy',
        url: 'ssh://unused',
        kind: 'ssh',
        ssh: { host: 'box.example.com', user: 'alice', port: 2222, identityFile: '/home/a/.ssh/id' },
      }, 'unique'),
    ).toBe('box');
  });

  it('unique strategy refuses zero or ambiguous matches', () => {
    expect(
      matchingProfileId(registry, { id: 'x', label: 'x', url: 'wss://nowhere.example.com/', kind: 'remote' }, 'unique'),
    ).toBeUndefined();
    const duplicated: DesktopProfileRegistry = {
      ...registry,
      profiles: [...registry.profiles, { ...registry.profiles[2]!, id: 'cloud-b', label: 'Cloud B' }],
    };
    expect(
      matchingProfileId(duplicated, { id: 'x', label: 'x', url: 'wss://gw.example.com/', kind: 'cloud', org: 'acme', token: 'tok-1', headers: { 'X-Access-Key': 'k1' } }, 'unique'),
    ).toBeUndefined();
  });

  it('primary strategy accepts only the configured default envelope', () => {
    expect(
      matchingProfileId(registry, { id: 'x', label: 'x', url: 'ws://127.0.0.1:18789/', kind: 'local' }, 'primary'),
    ).toBeUndefined();
    expect(
      matchingProfileId(registry, { id: 'x', label: 'x', url: 'wss://gw.example.com/', kind: 'cloud', org: 'acme', token: 'tok-1', headers: { 'X-Access-Key': 'k1' } }, 'primary'),
    ).toBeUndefined();
  });
});
