import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildLocalBackendKernelSnapshot,
  writeBackendPluginProfile,
} from '../electron/services/DesktopPluginHostService';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-pillar-f-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Pillar F — Live Electron Backend Kernel Snapshot & Profile Persistence', () => {
  it('combines core backend plugins and disk plugins while respecting backend-plugin-profile.json', () => {
    const root = createTempDir();
    const pluginsRoot = path.join(root, 'plugins');
    const widgetDir = path.join(pluginsRoot, 'live-badge');
    fs.mkdirSync(widgetDir, { recursive: true });
    fs.writeFileSync(
      path.join(widgetDir, 'zavorth.plugin.json'),
      JSON.stringify({
        schemaVersion: 'zavorth.plugin/1',
        id: 'live-badge',
        name: 'Live Badge',
        version: '1.0.0',
        kind: 'desktop-ui',
        desktop: {
          isolation: 'iframe',
          slots: [{ id: 'live-badge:titlebar-right', slot: 'titlebar-right', label: 'Live Badge' }],
          tabs: [],
        },
      }),
      'utf8',
    );

    const profilePath = path.join(root, 'backend-plugin-profile.json');
    const initial = buildLocalBackendKernelSnapshot([pluginsRoot], profilePath);
    expect(initial.totalPlugins).toBe(7);
    expect(initial.activeCount).toBe(7);
    expect(initial.plugins.some((p) => p.id === 'zavorth.core.creator' && p.state === 'active')).toBe(
      true,
    );
    expect(initial.plugins.some((p) => p.id === 'zavorth.disk.live-badge' && p.state === 'active')).toBe(
      true,
    );

    writeBackendPluginProfile('zavorth.disk.live-badge', false, profilePath);
    const updated = buildLocalBackendKernelSnapshot([pluginsRoot], profilePath);
    expect(updated.activeCount).toBe(6);
    expect(
      updated.plugins.find((p) => p.id === 'zavorth.disk.live-badge')?.state,
    ).toBe('disabled');
  });
});
