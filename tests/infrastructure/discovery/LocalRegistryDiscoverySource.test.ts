import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { LocalRegistryDiscoverySource } from '../../../src/infrastructure/discovery/LocalRegistryDiscoverySource.js';

const PROFILE_CLI = {
  id: 'codex',
  label: 'Codex',
  adapter: 'cli',
  status: 'enabled',
  root: '/opt/codex',
  command: 'codex',
  endpoint: null,
  allowedCapabilities: ['tool.search', 'tool.patch'],
};

const PROFILE_HTTP = {
  id: 'remote-agent',
  label: 'Remote Agent',
  adapter: 'http',
  status: 'disabled',
  endpoint: 'http://localhost:8080',
  allowedCapabilities: [],
};

describe('LocalRegistryDiscoverySource (discovery P1.b.2)', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-local-registry-test-'));
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  function writeRegistry(profiles: unknown[], fileName = 'external-agent-profiles.json'): string {
    const dir = path.join(tempDir, 'data', 'runtime');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, fileName);
    fs.writeFileSync(file, JSON.stringify({ contractVersion: 'zavorth-external-agent-gateway/1', profiles }), 'utf8');
    return file;
  }

  it('maps every registered profile with its declared capabilities', async () => {
    writeRegistry([PROFILE_CLI, PROFILE_HTTP]);

    const source = new LocalRegistryDiscoverySource({ projectRoot: tempDir });
    const result = await source.collect();

    expect(result.warnings).toEqual([]);
    expect(result.candidates).toHaveLength(2);

    const cli = result.candidates[0];
    expect(cli?.sourceKind).toBe('local-registry');
    expect(cli?.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(cli?.evidence[0]).toContain('local registry entry "codex"');
    expect(cli?.evidence[0]).toContain('adapter=cli');
    expect(cli?.evidence[0]).toContain('status=enabled');
    expect(cli?.declaredCapabilities).toEqual(['tool.search', 'tool.patch']);
    expect((cli?.rawManifest as Record<string, unknown>).command).toBe('codex');

    const http = result.candidates[1];
    expect(http?.evidence[0]).toContain('status=disabled');
    expect(http?.declaredCapabilities).toBeUndefined();
  });

  it('uses an explicit registry file path when provided', async () => {
    writeRegistry([PROFILE_CLI], 'custom-registry.json');
    const source = new LocalRegistryDiscoverySource({
      projectRoot: tempDir,
      registryFile: path.join(tempDir, 'data', 'runtime', 'custom-registry.json'),
    });
    const result = await source.collect();
    expect(result.candidates).toHaveLength(1);
  });

  it('degrades a missing registry file into a warning', async () => {
    const source = new LocalRegistryDiscoverySource({ projectRoot: tempDir });
    const result = await source.collect();
    expect(result.candidates).toEqual([]);
    expect(result.warnings[0]).toContain('local registry file not found');
  });

  it('degrades a corrupt registry file into a warning', async () => {
    const dir = path.join(tempDir, 'data', 'runtime');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'external-agent-profiles.json'), '{broken json', 'utf8');

    const source = new LocalRegistryDiscoverySource({ projectRoot: tempDir });
    const result = await source.collect();
    expect(result.candidates).toEqual([]);
    expect(result.warnings[0]).toContain('local registry file is not valid JSON');
  });

  it('rejects a registry payload without a profiles array', async () => {
    const dir = path.join(tempDir, 'data', 'runtime');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'external-agent-profiles.json'), JSON.stringify({ profiles: 'nope' }), 'utf8');

    const source = new LocalRegistryDiscoverySource({ projectRoot: tempDir });
    const result = await source.collect();
    expect(result.candidates).toEqual([]);
    expect(result.warnings[0]).toContain('no profiles array');
  });

  it('skips profiles without a transport anchor fail-closed', async () => {
    writeRegistry([{ id: 'ghost' }, PROFILE_CLI]);

    const source = new LocalRegistryDiscoverySource({ projectRoot: tempDir });
    const result = await source.collect();
    expect(result.candidates).toHaveLength(1);
    expect(result.warnings).toEqual(['local registry skipped 1 unanchored profile(s) fail-closed']);
  });
});
