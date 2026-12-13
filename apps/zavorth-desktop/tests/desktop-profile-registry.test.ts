// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  loadDesktopProfileRegistry,
  removeDesktopProfile,
  setPrimaryDesktopProfile,
} from '../electron/bridge/gateway/DesktopProfileRegistry.js';

let dir: string;
let file: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-profiles-'));
  file = path.join(dir, 'desktop-profiles.json');
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const connection = { url: 'ws://127.0.0.1:18789/' };

function writeRegistry(data: unknown): void {
  fs.writeFileSync(file, JSON.stringify(data), 'utf8');
}

describe('loadDesktopProfileRegistry schema', () => {
  it('parses ssh config, headers (sanitized), org and authMode', () => {
    writeRegistry({
      activeProfileId: 'box',
      profiles: [
        { id: 'default', label: 'default', url: 'ws://127.0.0.1:18789/', isDefault: true },
        {
          id: 'box',
          label: 'Box',
          url: 'ws://127.0.0.1:19000/',
          kind: 'ssh',
          ssh: { host: 'alice@Box.Example.com:2222', identityFile: '/home/a/.ssh/id', remoteProfile: 'main' },
          headers: { 'X-Access-Key': 'k1\nInjected: no', Authorization: 'Bearer drop-me', 'X-Ok': ' v ' },
          org: 'acme',
          authMode: 'oauth',
        },
        { id: 'bad', label: 'Bad', url: 'ftp://x/' },
        { id: 'box', label: 'Duplicate id dropped', url: 'ws://127.0.0.1:19001/' },
      ],
    });
    const registry = loadDesktopProfileRegistry(connection, file);
    const box = registry.profiles.find((p) => p.id === 'box');
    expect(box?.ssh).toEqual({
      host: 'Box.Example.com',
      user: 'alice',
      port: 2222,
      identityFile: '/home/a/.ssh/id',
      remoteProfile: 'main',
    });
    expect(box?.headers).toEqual({ 'X-Access-Key': 'k1Injected: no', 'X-Ok': 'v' });
    expect(box?.org).toBe('acme');
    expect(box?.authMode).toBe('oauth');
    expect(registry.profiles.map((p) => p.id)).toEqual(['default', 'box']);
    expect(registry.activeProfileId).toBe('box');
  });

  it('accepts ssh-only profiles without a stored url', () => {
    writeRegistry({
      activeProfileId: 'box',
      profiles: [
        { id: 'default', label: 'default', url: 'ws://127.0.0.1:18789/', isDefault: true },
        { id: 'box', label: 'Box', kind: 'ssh', ssh: { host: 'box.example.com' } },
      ],
    });
    const registry = loadDesktopProfileRegistry(connection, file);
    expect(registry.profiles.find((p) => p.id === 'box')?.ssh?.host).toBe('box.example.com');
  });
});

describe('removeDesktopProfile / setPrimaryDesktopProfile', () => {
  const base = () => ({
    activeProfileId: 'box',
    profiles: [
      { id: 'default', label: 'default', url: 'ws://127.0.0.1:18789/', isDefault: true },
      { id: 'box', label: 'Box', url: 'ws://127.0.0.1:19000/', kind: 'ssh' as const },
    ],
  });

  it('remove refuses unknown ids and dropping the last profile; active falls back', () => {
    expect(removeDesktopProfile(base(), 'nope')).toBeNull();
    const removed = removeDesktopProfile(base(), 'box');
    expect(removed?.profiles.map((p) => p.id)).toEqual(['default']);
    expect(removed?.activeProfileId).toBe('default');
    const single = { activeProfileId: 'default', profiles: [base().profiles[0]!] };
    expect(removeDesktopProfile(single, 'default')).toBeNull();
  });

  it('setPrimary moves the default flag and active pointer to the target only', () => {
    const next = setPrimaryDesktopProfile(base(), 'box');
    expect(next?.activeProfileId).toBe('box');
    expect(next?.profiles.find((p) => p.id === 'box')?.isDefault).toBe(true);
    expect(next?.profiles.find((p) => p.id === 'default')?.isDefault).toBeUndefined();
    expect(setPrimaryDesktopProfile(base(), 'nope')).toBeNull();
  });
});
