import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createDefaultProfileRegistry,
  loadDesktopProfileRegistry,
  saveDesktopProfileRegistry,
  type DesktopProfileRegistry,
} from '../electron/bridge/gateway/DesktopProfileRegistry';

const temporaryDirectories: string[] = [];
const defaultConnection = { url: 'ws://127.0.0.1:18789', httpUrl: 'http://127.0.0.1:18789' };

function temporaryRegistryPath(): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-profile-registry-'));
  temporaryDirectories.push(directory);
  return path.join(directory, 'desktop-profiles.json');
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    if (path.isAbsolute(directory) && directory.includes('zavorth-profile-registry-')) {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  }
});

describe('DesktopProfileRegistry', () => {
  it('uses only the resolved default when no persisted registry exists', () => {
    const registry = loadDesktopProfileRegistry(defaultConnection, temporaryRegistryPath());
    expect(registry).toEqual(createDefaultProfileRegistry(defaultConnection));
    expect(registry.profiles.map((profile) => profile.id)).toEqual(['default']);
  });

  it('loads valid persisted profiles and rejects an unknown active profile', () => {
    const filePath = temporaryRegistryPath();
    fs.writeFileSync(filePath, JSON.stringify({
      activeProfileId: 'missing',
      profiles: [
        { id: 'work', label: 'Work', url: 'wss://work.example.test/ws' },
        { id: '../invalid', label: 'Invalid', url: 'ws://127.0.0.1:19999' },
        { id: 'bad-url', label: 'Invalid URL', url: 'https://example.test' },
      ],
    }));
    const registry = loadDesktopProfileRegistry(defaultConnection, filePath);
    expect(registry.activeProfileId).toBe('default');
    expect(registry.profiles.map((profile) => profile.id)).toEqual(['default', 'work']);
    expect(registry.profiles[1]?.label).toBe('Work');
  });

  it('round-trips the active profile through an atomic save without temporary artifacts', () => {
    const filePath = temporaryRegistryPath();
    const registry: DesktopProfileRegistry = {
      activeProfileId: 'work',
      profiles: [
        { id: 'default', label: 'Default', isDefault: true, ...defaultConnection },
        { id: 'work', label: 'Work', url: 'wss://work.example.test/ws' },
      ],
    };
    saveDesktopProfileRegistry(registry, filePath);
    expect(loadDesktopProfileRegistry(defaultConnection, filePath)).toEqual(registry);
    expect(fs.readdirSync(path.dirname(filePath))).toEqual(['desktop-profiles.json']);
  });

  it('falls back safely when the registry contains malformed JSON', () => {
    const filePath = temporaryRegistryPath();
    fs.writeFileSync(filePath, '{not-json');
    expect(loadDesktopProfileRegistry(defaultConnection, filePath)).toEqual(
      createDefaultProfileRegistry(defaultConnection),
    );
  });
});
