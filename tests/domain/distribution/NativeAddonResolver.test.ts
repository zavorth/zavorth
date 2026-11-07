import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NativeAddonResolver } from '../../../src/domain/distribution/domain/services/NativeAddonResolver';

describe('NativeAddonResolver', () => {
  let resolver: NativeAddonResolver;
  let tempDir: string;

  beforeEach(() => {
    resolver = new NativeAddonResolver();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-addon-test-'));
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('resolves addon from custom search directory when present', () => {
    const customDir = path.join(tempDir, 'custom-native');
    fs.mkdirSync(customDir, { recursive: true });
    const targetFile = path.join(customDir, 'better_sqlite3.node');
    fs.writeFileSync(targetFile, 'mock addon binary');

    const result = resolver.resolveAddon(tempDir, 'win32', 'x64', [customDir]);

    expect(result.found).toBe(true);
    expect(result.resolvedPath).toBe(targetFile);
    expect(result.platform).toBe('win32');
    expect(result.arch).toBe('x64');
  });

  it('resolves addon from simulated prebuilds directory for darwin-arm64 (Apple Silicon)', () => {
    const prebuildsDir = path.join(tempDir, 'node_modules', 'better-sqlite3', 'prebuilds', 'darwin-arm64');
    fs.mkdirSync(prebuildsDir, { recursive: true });
    const addonFile = path.join(prebuildsDir, 'better_sqlite3.node');
    fs.writeFileSync(addonFile, 'mock apple silicon binary');

    const result = resolver.resolveAddon(tempDir, 'darwin', 'arm64');

    expect(result.found).toBe(true);
    expect(result.resolvedPath).toBe(addonFile);
    expect(result.platform).toBe('darwin');
    expect(result.arch).toBe('arm64');
  });

  it('resolves addon from simulated build/Release directory for linux-x64', () => {
    const releaseDir = path.join(tempDir, 'node_modules', 'better-sqlite3', 'build', 'Release');
    fs.mkdirSync(releaseDir, { recursive: true });
    const addonFile = path.join(releaseDir, 'better_sqlite3.node');
    fs.writeFileSync(addonFile, 'mock linux binary');

    const result = resolver.resolveAddon(tempDir, 'linux', 'x64');

    expect(result.found).toBe(true);
    expect(result.resolvedPath).toBe(addonFile);
  });

  it('returns clean diagnostic error for missing recognized target', () => {
    const result = resolver.resolveAddon(tempDir, 'linux', 'arm64');

    expect(result.found).toBe(false);
    expect(result.error).toContain('Native addon better_sqlite3.node not found for target linux-arm64');
    expect(result.candidatePaths.length).toBeGreaterThan(0);
  });

  it('flags unrecognized architecture/platform target cleanly', () => {
    const result = resolver.resolveAddon(tempDir, 'sunos' as NodeJS.Platform, 'sparc64');

    expect(result.found).toBe(false);
    expect(result.error).toContain('Unsupported platform/architecture target: sunos-sparc64');
  });
});
