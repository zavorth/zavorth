import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ZavorthYamlSchema } from '../../src/shared/config/zavorthYaml.js';
import { buildRuntimePathConfig } from '../../src/shared/config/sections/runtimePathConfig.js';
import { selectMnemosVaultDir } from '../../src/domain/memory/learned-knowledge/LearnedKnowledgeAdvanced.js';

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

describe('selectMnemosVaultDir precedence', () => {
  it('prefers explicit yaml over every env name', () => {
    expect(
      selectMnemosVaultDir('/yaml/vault', {
        MNEMOS_VAULT_DIR: '/env/vault',
        ZAVORTH_MNEMOS_VAULT: '/env/vault2',
        ZAVORTH_MNEMOS_VAULT_DIR: '/env/vault3',
      }),
    ).toEqual({ dir: '/yaml/vault', source: 'yaml' });
  });

  it('keeps the legacy triple-env order as deprecated fallback', () => {
    expect(selectMnemosVaultDir(null, { MNEMOS_VAULT_DIR: '/a' })).toEqual({
      dir: '/a',
      source: 'env-deprecated',
    });
    expect(selectMnemosVaultDir(null, { ZAVORTH_MNEMOS_VAULT: '/b' })).toEqual({
      dir: '/b',
      source: 'env-deprecated',
    });
    expect(
      selectMnemosVaultDir(null, {
        ZAVORTH_MNEMOS_VAULT: '/b',
        ZAVORTH_MNEMOS_VAULT_DIR: '/c',
      }),
    ).toEqual({ dir: '/b', source: 'env-deprecated' });
  });

  it('returns none for empty or whitespace-only values', () => {
    expect(selectMnemosVaultDir('   ', { MNEMOS_VAULT_DIR: '  ' })).toEqual({
      dir: null,
      source: 'none',
    });
    expect(selectMnemosVaultDir(null, {})).toEqual({ dir: null, source: 'none' });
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
