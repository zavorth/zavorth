import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ZavorthYamlSchema } from '../../src/shared/config/zavorthYaml.js';
import { buildRuntimePathConfig } from '../../src/shared/config/sections/runtimePathConfig.js';

describe('zavorth.yml companion section', () => {
  it('parses mobileLeaseTtlMs', () => {
    const parsed = ZavorthYamlSchema.parse({ companion: { mobileLeaseTtlMs: 3600000 } });
    expect(parsed.companion?.mobileLeaseTtlMs).toBe(3600000);
  });

  it('rejects non-positive or non-numeric mobileLeaseTtlMs', () => {
    expect(() => ZavorthYamlSchema.parse({ companion: { mobileLeaseTtlMs: 0 } })).toThrow();
    expect(() => ZavorthYamlSchema.parse({ companion: { mobileLeaseTtlMs: 'soon' } })).toThrow();
  });
});

describe('companion.mobileLeaseTtlMs wiring', () => {
  let tempRoots: string[] = [];
  const originalLeaseTtl = process.env.ZAVORTH_ZAVORTH_BRIDGE_MOBILE_LEASE_TTL_MS;

  const makeRoot = async (yaml: string | null): Promise<string> => {
    const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zavorth-companion-yaml-'));
    tempRoots.push(root);
    if (yaml !== null) {
      await fs.promises.writeFile(path.join(root, 'zavorth.yml'), yaml, 'utf8');
    }
    return root;
  };

  afterEach(async () => {
    if (originalLeaseTtl === undefined) delete process.env.ZAVORTH_ZAVORTH_BRIDGE_MOBILE_LEASE_TTL_MS;
    else process.env.ZAVORTH_ZAVORTH_BRIDGE_MOBILE_LEASE_TTL_MS = originalLeaseTtl;
    for (const root of tempRoots) {
      try {
        await fs.promises.rm(root, { recursive: true, force: true });
      } catch {
        // Ignore cleanup error
      }
    }
    tempRoots = [];
  });

  it('yaml mobileLeaseTtlMs wins over env', async () => {
    const root = await makeRoot('companion:\n  mobileLeaseTtlMs: 3600000\n');
    process.env.ZAVORTH_ZAVORTH_BRIDGE_MOBILE_LEASE_TTL_MS = '60000';
    const runtime = buildRuntimePathConfig(root, path.join(root, 'tunnel.json'));
    expect(runtime.zavorthBridgeMobileLeaseTtlMs).toBe(3600000);
  });

  it('falls back to deprecated env when yaml is absent', async () => {
    const root = await makeRoot(null);
    process.env.ZAVORTH_ZAVORTH_BRIDGE_MOBILE_LEASE_TTL_MS = '60000';
    const runtime = buildRuntimePathConfig(root, path.join(root, 'tunnel.json'));
    expect(runtime.zavorthBridgeMobileLeaseTtlMs).toBe(60000);
  });

  it('defaults to 2h with neither yaml nor env', async () => {
    const root = await makeRoot(null);
    delete process.env.ZAVORTH_ZAVORTH_BRIDGE_MOBILE_LEASE_TTL_MS;
    const runtime = buildRuntimePathConfig(root, path.join(root, 'tunnel.json'));
    expect(runtime.zavorthBridgeMobileLeaseTtlMs).toBe(2 * 60 * 60 * 1000);
  });
});
