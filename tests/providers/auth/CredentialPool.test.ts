import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CredentialPool, getCredentialPool, setCredentialPoolForTests } from '../../../src/domain/providers/infrastructure/auth/CredentialPool';
import { resolveCallAuth } from '../../../src/domain/providers/infrastructure/auth/resolveCallAuth';
import { registerAuth } from '../../../src/domain/providers/infrastructure/auth/Registry';
import type { AdapterConfig } from '../../../src/domain/providers/infrastructure/protocols/ProtocolAdapter';

const baseConfig = (overrides: Partial<AdapterConfig> = {}): AdapterConfig => ({
  providerId: 'test-provider',
  protocol: 'openai_compatible',
  baseUrl: 'https://example.invalid/v1',
  apiKey: 'original-key',
  defaultModel: 'test-model',
  ...overrides,
});

function buildPool(
  entries: Array<{
    id: string;
    provider?: string;
    envRef?: string;
    secret?: string;
    primary?: boolean;
    status?: 'active' | 'dead';
    failureCount?: number;
    cooldownUntilMs?: number;
  }>,
  filePath?: string,
): CredentialPool {
  const pool = CredentialPool.fromRaw(
    { entries: entries.map((entry) => ({ provider: 'test-provider', ...entry })) },
    filePath,
  );
  if (!pool) {
    throw new Error('expected pool to validate');
  }
  return pool;
}

describe('CredentialPool.fromRaw', () => {
  it('returns null on schema violations', () => {
    expect(CredentialPool.fromRaw({ entries: [] })).toBeNull();
    expect(CredentialPool.fromRaw({ version: 1 })).toBeNull();
    expect(CredentialPool.fromRaw('not-an-object')).toBeNull();
  });

  it('skips entries with neither envRef nor secret and duplicate ids', () => {
    const pool = CredentialPool.fromRaw({
      entries: [
        { id: 'a', provider: 'p' },
        { id: 'b', provider: 'p', secret: 'one' },
        { id: 'b', provider: 'p', secret: 'duplicate' },
        { id: 'c', provider: 'p', envRef: 'C_KEY' },
      ],
    });
    expect(pool).not.toBeNull();
    const selection = pool?.select('p', { C_KEY: 'from-env' });
    expect(selection?.entry.id).toBe('b');
  });

  it('marks the first entry primary when none declares primary', () => {
    const pool = CredentialPool.fromRaw({
      entries: [
        { id: 'first', provider: 'p', secret: 's1' },
        { id: 'second', provider: 'p', secret: 's2' },
      ],
    });
    const selection = pool?.select('p', {});
    expect(selection?.entry.id).toBe('first');
    expect(selection?.entry.primary).toBe(true);
  });
});

describe('CredentialPool.select', () => {
  const env = { KEY_A: 'value-a', KEY_B: 'value-b' };

  it('prefers the primary entry while healthy', () => {
    const pool = buildPool([
      { id: 'primary', envRef: 'KEY_A', primary: true },
      { id: 'secondary', envRef: 'KEY_B' },
    ]);
    expect(pool.select('test-provider', env)?.entry.id).toBe('primary');
  });

  it('returns undefined for unknown providers', () => {
    const pool = buildPool([{ id: 'primary', envRef: 'KEY_A', primary: true }]);
    expect(pool.select('other-provider', env)).toBeUndefined();
  });

  it('skips entries whose envRef has no environment value', () => {
    const pool = buildPool([
      { id: 'primary', envRef: 'MISSING_KEY', primary: true },
      { id: 'secondary', envRef: 'KEY_B' },
    ]);
    const selection = pool.select('test-provider', env);
    expect(selection?.entry.id).toBe('secondary');
    expect(selection?.value).toBe('value-b');
  });

  it('skips cooled-down entries until the cooldown expires', () => {
    const pool = buildPool([
      { id: 'primary', envRef: 'KEY_A', primary: true, cooldownUntilMs: 5_000 },
      { id: 'secondary', envRef: 'KEY_B' },
    ]);
    expect(pool.select('test-provider', env, 1_000)?.entry.id).toBe('secondary');
    expect(pool.select('test-provider', env, 6_000)?.entry.id).toBe('primary');
  });

  it('skips dead entries', () => {
    const pool = buildPool([
      { id: 'primary', envRef: 'KEY_A', primary: true, status: 'dead' },
      { id: 'secondary', envRef: 'KEY_B' },
    ]);
    expect(pool.select('test-provider', env)?.entry.id).toBe('secondary');
  });

  it('uses inline secrets when no envRef is set', () => {
    const pool = buildPool([{ id: 'primary', secret: 'inline-secret', primary: true }]);
    expect(pool.select('test-provider', {})?.value).toBe('inline-secret');
  });
});

describe('CredentialPool failover lifecycle', () => {
  it('cools the primary down after an auth failure and selects the secondary', () => {
    const pool = buildPool([
      { id: 'primary', envRef: 'KEY_A', primary: true },
      { id: 'secondary', envRef: 'KEY_B' },
    ]);
    const env = { KEY_A: 'value-a', KEY_B: 'value-b' };

    pool.markAuthFailure('primary', 1_000);
    const selection = pool.select('test-provider', env, 2_000);
    expect(selection?.entry.id).toBe('secondary');
    expect(pool.select('test-provider', env, 1_000 + 30_001)?.entry.id).toBe('primary');
  });

  it('marks an entry dead after repeated auth failures', () => {
    const pool = buildPool([
      { id: 'primary', envRef: 'KEY_A', primary: true },
      { id: 'secondary', envRef: 'KEY_B' },
    ]);
    const env = { KEY_A: 'value-a', KEY_B: 'value-b' };
    for (let attempt = 0; attempt < 5; attempt += 1) {
      pool.markAuthFailure('primary', 1_000);
    }
    expect(pool.select('test-provider', env, 10_000_000)?.entry.id).toBe('secondary');
    expect(pool.select('test-provider', env, 10_000_000)).not.toBeUndefined();
  });

  it('revives a dead primary after a secondary success', () => {
    const pool = buildPool([
      { id: 'primary', envRef: 'KEY_A', primary: true },
      { id: 'secondary', envRef: 'KEY_B' },
    ]);
    const env = { KEY_A: 'value-a', KEY_B: 'value-b' };
    for (let attempt = 0; attempt < 5; attempt += 1) {
      pool.markAuthFailure('primary', 1_000);
    }
    pool.select('test-provider', env, 1_000);
    pool.markSuccess('secondary', 2_000);
    expect(pool.select('test-provider', env, 3_000)?.entry.id).toBe('primary');
  });

  it('ignores unknown entry ids in feedback calls', () => {
    const pool = buildPool([{ id: 'primary', envRef: 'KEY_A', primary: true }]);
    expect(() => {
      pool.markAuthFailure('nope');
      pool.markSuccess('nope');
    }).not.toThrow();
  });
});

describe('CredentialPool file persistence', () => {
  let dir: string | undefined;
  let poolPath: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'zavorth-pool-'));
    poolPath = join(dir, 'pool.json');
  });

  afterEach(async () => {
    if (dir) {
      await rm(dir, { recursive: true, force: true });
      dir = undefined;
    }
    setCredentialPoolForTests(undefined);
  });

  it('loads a valid file and disables on missing or invalid files', async () => {
    await writeFile(
      poolPath,
      JSON.stringify({ entries: [{ id: 'p', provider: 'test-provider', secret: 's', primary: true }] }),
      'utf-8',
    );
    const loaded = await CredentialPool.load(poolPath);
    expect(loaded).not.toBeNull();
    expect(loaded?.select('test-provider', {})?.value).toBe('s');

    expect(await CredentialPool.load(join(dir as string, 'missing.json'))).toBeNull();
    await writeFile(poolPath, '{broken', 'utf-8');
    expect(await CredentialPool.load(poolPath)).toBeNull();
  });

  it('persists runtime state after auth failure', async () => {
    await writeFile(
      poolPath,
      JSON.stringify({ entries: [{ id: 'p', provider: 'test-provider', secret: 's', primary: true }] }),
      'utf-8',
    );
    const pool = await CredentialPool.load(poolPath);
    pool?.markAuthFailure('p', 1_000);
    await new Promise((resolve) => setTimeout(resolve, 50));
    const onDisk = JSON.parse(await readFile(poolPath, 'utf-8')) as {
      entries: Array<{ id: string; failureCount: number; cooldownUntilMs: number }>;
    };
    expect(onDisk.entries[0].id).toBe('p');
    expect(onDisk.entries[0].failureCount).toBe(1);
    expect(onDisk.entries[0].cooldownUntilMs).toBe(31_000);
  });

  it('getCredentialPool honors ZAVORTH_CREDENTIAL_POOL and memoizes', async () => {
    await writeFile(
      poolPath,
      JSON.stringify({ entries: [{ id: 'p', provider: 'test-provider', secret: 's', primary: true }] }),
      'utf-8',
    );
    setCredentialPoolForTests(undefined);
    const first = await getCredentialPool({ ZAVORTH_CREDENTIAL_POOL: poolPath });
    expect(first).not.toBeNull();
    const second = await getCredentialPool({ ZAVORTH_CREDENTIAL_POOL: undefined });
    expect(second).toBe(first as unknown);
    const disabled = await (async () => {
      setCredentialPoolForTests(undefined);
      return getCredentialPool({});
    })();
    expect(disabled).toBeNull();
  });
});

describe('resolveCallAuth', () => {
  afterEach(() => {
    setCredentialPoolForTests(undefined);
  });

  it('returns the config unchanged for api_key without a pool selection', async () => {
    const config = baseConfig();
    const result = await resolveCallAuth(config, null, {});
    expect(result.callConfig).toBe(config);
    expect(result.poolEntryId).toBeUndefined();
  });

  it('overrides apiKey from a pool selection on the api_key path', async () => {
    const pool = buildPool([{ id: 'primary', secret: 'pooled-key', primary: true }]);
    const result = await resolveCallAuth(baseConfig(), pool, {});
    expect(result.callConfig.apiKey).toBe('pooled-key');
    expect(result.poolEntryId).toBe('primary');
  });

  it('keeps legacy registry behavior for non-api_key auth without a pool', async () => {
    registerAuth('test_bearer', {
      authType: 'test_bearer',
      resolveCredentials: async () => ({ token: 'registry-token' }),
      buildHeaders: (credentials) => ({ Authorization: `Bearer ${credentials.token ?? ''}` }),
      buildRequestInit: (credentials) => ({ headers: { Authorization: `Bearer ${credentials.token ?? ''}` } }),
    });
    const config = baseConfig({ authType: 'test_bearer', apiKey: '' });
    const result = await resolveCallAuth(config, null, {});
    const headers = result.callConfig.extra?.['headers'] as Record<string, string> | undefined;
    expect(headers?.['Authorization']).toBe('Bearer registry-token');
    expect(result.poolEntryId).toBeUndefined();
  });

  it('applies registry headers and still records the pool entry for non-api_key auth', async () => {
    registerAuth('test_bearer', {
      authType: 'test_bearer',
      resolveCredentials: async () => ({ token: 'registry-token' }),
      buildHeaders: (credentials) => ({ Authorization: `Bearer ${credentials.token ?? ''}` }),
      buildRequestInit: (credentials) => ({ headers: { Authorization: `Bearer ${credentials.token ?? ''}` } }),
    });
    const pool = buildPool([{ id: 'primary', secret: 'pooled-key', primary: true }]);
    const result = await resolveCallAuth(baseConfig({ authType: 'test_bearer' }), pool, {});
    const headers = result.callConfig.extra?.['headers'] as Record<string, string> | undefined;
    expect(headers?.['Authorization']).toBe('Bearer registry-token');
    expect(result.callConfig.apiKey).toBe('pooled-key');
    expect(result.poolEntryId).toBe('primary');
  });

  it('continues without headers when registry resolution throws (no silent swallow)', async () => {
    registerAuth('test_broken', {
      authType: 'test_broken',
      resolveCredentials: async () => {
        throw new Error('missing token');
      },
      buildHeaders: () => ({}),
      buildRequestInit: () => ({}),
    });
    const config = baseConfig({ authType: 'test_broken' });
    const result = await resolveCallAuth(config, null, {});
    expect(result.callConfig.extra?.['headers']).toBeUndefined();
  });
});
