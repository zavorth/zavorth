import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ZavorthYamlSchema } from '../../src/shared/config/zavorthYaml.js';
import { buildRuntimePathConfig } from '../../src/shared/config/sections/runtimePathConfig.js';
import { selectMemoryVaultDir } from '../../src/shared/config/memoryVault.js';

describe('zavorth.yml memory section', () => {
  it('parses windowSize and vaultDir', () => {
    const parsed = ZavorthYamlSchema.parse({
      memory: { recallScoring: 'live', windowSize: 33, vaultDir: '/var/mnemos' },
    });
    expect(parsed.memory?.windowSize).toBe(33);
    expect(parsed.memory?.vaultDir).toBe('/var/mnemos');
  });

  it('rejects non-positive or non-numeric windowSize', () => {
    expect(() => ZavorthYamlSchema.parse({ memory: { windowSize: 'big' } })).toThrow();
    expect(() => ZavorthYamlSchema.parse({ memory: { windowSize: 0 } })).toThrow();
    expect(() => ZavorthYamlSchema.parse({ memory: { windowSize: -5 } })).toThrow();
  });
});

describe('selectMemoryVaultDir precedence', () => {
  it('prefers the configured vault over the process boundary', () => {
    expect(
      selectMemoryVaultDir({
        yamlDir: '/yaml/vault',
        env: { ZAVORTH_MEMORY_VAULT_DIR: '/env/vault' },
        projectRoot: '/project',
      }),
    ).toEqual({ dir: path.resolve('/yaml/vault'), source: 'yaml' });
  });

  it('resolves a relative configured vault against the project root', () => {
    expect(
      selectMemoryVaultDir({
        yamlDir: 'vaults/knowledge',
        env: {},
        projectRoot: '/project',
      }),
    ).toEqual({ dir: path.resolve('/project', 'vaults/knowledge'), source: 'yaml' });
  });

  it('reads the process boundary when the project names no vault', () => {
    expect(
      selectMemoryVaultDir({
        yamlDir: null,
        env: { ZAVORTH_MEMORY_VAULT_DIR: '/env/vault' },
        projectRoot: '/project',
      }),
    ).toEqual({ dir: path.resolve('/env/vault'), source: 'env' });
  });

  it('falls back to the vault folder the project owns', () => {
    expect(
      selectMemoryVaultDir({
        yamlDir: '   ',
        env: { ZAVORTH_MEMORY_VAULT_DIR: '  ' },
        projectRoot: '/project',
      }),
    ).toEqual({
      dir: path.resolve('/project', 'data', 'memory_vault'),
      source: 'default',
    });
  });
});

describe('memory.windowSize wiring', () => {
  let tempRoots: string[] = [];
  const originalWindowSize = process.env.MEMORY_WINDOW_SIZE;

  const makeRoot = async (yaml: string | null): Promise<string> => {
    const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zavorth-memory-yaml-'));
    tempRoots.push(root);
    if (yaml !== null) {
      await fs.promises.writeFile(path.join(root, 'zavorth.yml'), yaml, 'utf8');
    }
    return root;
  };

  afterEach(async () => {
    if (originalWindowSize === undefined) delete process.env.MEMORY_WINDOW_SIZE;
    else process.env.MEMORY_WINDOW_SIZE = originalWindowSize;
    for (const root of tempRoots) {
      try {
        await fs.promises.rm(root, { recursive: true, force: true });
      } catch {
        // Ignore cleanup error
      }
    }
    tempRoots = [];
  });

  it('yaml windowSize wins over env', async () => {
    const root = await makeRoot('memory:\n  windowSize: 33\n');
    process.env.MEMORY_WINDOW_SIZE = '42';
    const runtime = buildRuntimePathConfig(root, path.join(root, 'tunnel.json'));
    expect(runtime.memoryWindowSize).toBe(33);
  });

  it('falls back to deprecated env when yaml is absent', async () => {
    const root = await makeRoot(null);
    process.env.MEMORY_WINDOW_SIZE = '42';
    const runtime = buildRuntimePathConfig(root, path.join(root, 'tunnel.json'));
    expect(runtime.memoryWindowSize).toBe(42);
  });

  it('defaults to 20 with neither yaml nor env', async () => {
    const root = await makeRoot(null);
    delete process.env.MEMORY_WINDOW_SIZE;
    const runtime = buildRuntimePathConfig(root, path.join(root, 'tunnel.json'));
    expect(runtime.memoryWindowSize).toBe(20);
  });
});
