import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Phase 3: providerConfig resolves persisted secretRefs through the domain
// secret store via a lazy dynamic require. Mocking the store module keeps
// this boundary test hermetic (no SQLite, no master key file).
const getSecretSyncMock = jest.fn<(secretRef: string) => string | null>();

jest.mock('../../src/domain/providers/application/services/ProviderSecretStore.js', () => ({
  ProviderSecretStore: class {},
  LocalEncryptedProviderSecretStore: {
    getInstance: () => ({
      getSecretSync: (secretRef: string) => getSecretSyncMock(secretRef),
    }),
  },
}));

// The module-level settings helper resolves the active project root
// (no explicit root parameter). Pin it to the temp workspace so the test
// exercises a real zavorth.yml instead of the repository one.
jest.mock('../../src/shared/config/configHelpers', () => {
  const actual = jest.requireActual('../../src/shared/config/configHelpers') as Record<string, unknown>;
  const state = { root: '' };
  return {
    ...actual,
    findProjectRoot: () => state.root,
    __setProjectRoot: (root: string) => {
      state.root = root;
    },
  };
});

import {
  buildProviderConfig,
  getProviderSettings,
  resolveProviderSecretRefSync,
} from '../../src/shared/config/sections/providerConfig';

// The pin is defined by the mock above, not by the real module - reading it
// back from the mock keeps the import honest about where the helper lives.
const { __setProjectRoot } = jest.requireMock('../../src/shared/config/configHelpers') as {
  __setProjectRoot(root: string): void;
};

const REF_PRIMARY = '6f1c2a58-0000-4000-8000-000000000000';
const REF_POOL_1 = '6f1c2a58-0000-4000-8000-000000000001';
const REF_POOL_2 = '6f1c2a58-0000-4000-8000-000000000002';

describe('providerConfig vault resolution (Phase 3)', () => {
  let tempDir: string;
  const originalEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-provider-config-vault-'));
    __setProjectRoot(tempDir);
    getSecretSyncMock.mockReset();
    getSecretSyncMock.mockImplementation((secretRef: string) => {
      if (secretRef === REF_PRIMARY) return 'vault-resolved-primary-key';
      if (secretRef === REF_POOL_1) return 'vault-resolved-pool-1';
      if (secretRef === REF_POOL_2) return 'vault-resolved-pool-2';
      if (secretRef === '6f1c2a58-0000-4000-8000-00000000000b') return 'vault-resolved-primary-key';
      if (secretRef === '6f1c2a58-0000-4000-8000-00000000000c') return 'vault-resolved-primary-key';
      return null;
    });
    for (const key of ['VAULTPROV_API_KEY', 'VAULTPROV_API_KEY_2']) {
      originalEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  it('resolves a persisted secretRef to apiKey through the vault at the runtime boundary', () => {
    fs.writeFileSync(
      path.join(tempDir, 'zavorth.yml'),
      [
        'version: 1',
        'providers:',
        '  settings:',
        '    vaultprov:',
        '      baseUrl: http://localhost:8000',
        `      secretRef: ${REF_PRIMARY}`,
        '      keyPoolRefs:',
        `        - ${REF_POOL_1}`,
        `        - ${REF_POOL_2}`,
      ].join('\n'),
      'utf8',
    );

    const config = buildProviderConfig(tempDir);
    const settings = config.getProviderSettings('vaultprov');

    expect(settings.apiKey).toBe('vault-resolved-primary-key');
    expect(settings.keyPool).toEqual(['vault-resolved-pool-1', 'vault-resolved-pool-2']);
    expect(settings.baseUrl).toBe('http://localhost:8000');
    // The reference mirror stays visible for introspection.
    expect(settings.secretRef).toBe(REF_PRIMARY);
    expect(settings.keyPoolRefs).toEqual([REF_POOL_1, REF_POOL_2]);

    // Every decrypted ref was requested at most once (cache + lazy load).
    expect(getSecretSyncMock).toHaveBeenCalledWith(REF_PRIMARY);
    expect(getSecretSyncMock).toHaveBeenCalledWith(REF_POOL_1);
    expect(getSecretSyncMock).toHaveBeenCalledWith(REF_POOL_2);
  });

  it('prefers the vault reference over ambient env credentials (explicit YAML wins)', () => {
    process.env.VAULTPROV_API_KEY = 'env-ambient-key';
    fs.writeFileSync(
      path.join(tempDir, 'zavorth.yml'),
      [
        'version: 1',
        'providers:',
        '  settings:',
        '    vaultprov:',
        `      secretRef: ${REF_PRIMARY}`,
      ].join('\n'),
      'utf8',
    );

    const config = buildProviderConfig(tempDir);
    const settings = config.getProviderSettings('vaultprov');

    expect(settings.apiKey).toBe('vault-resolved-primary-key');
  });

  it('falls back to env credentials when the vault cannot resolve the ref', () => {
    process.env.VAULTPROV_API_KEY = 'env-ambient-key';
    getSecretSyncMock.mockImplementation(() => null);
    fs.writeFileSync(
      path.join(tempDir, 'zavorth.yml'),
      [
        'version: 1',
        'providers:',
        '  settings:',
        '    vaultprov:',
        '      secretRef: 6f1c2a58-0000-4000-8000-00000000000a',
      ].join('\n'),
      'utf8',
    );

    const config = buildProviderConfig(tempDir);
    const settings = config.getProviderSettings('vaultprov');

    expect(settings.apiKey).toBe('env-ambient-key');
  });

  it('caches resolved refs so repeated resolutions do not re-decrypt', () => {
    fs.writeFileSync(
      path.join(tempDir, 'zavorth.yml'),
      [
        'version: 1',
        'providers:',
        '  settings:',
        '    vaultprov:',
        '      secretRef: 6f1c2a58-0000-4000-8000-00000000000b',
      ].join('\n'),
      'utf8',
    );

    const first = resolveProviderSecretRefSync('6f1c2a58-0000-4000-8000-00000000000b');
    const second = resolveProviderSecretRefSync('6f1c2a58-0000-4000-8000-00000000000b');

    expect(first).toBe('vault-resolved-primary-key');
    expect(second).toBe('vault-resolved-primary-key');
    expect(getSecretSyncMock).toHaveBeenCalledTimes(1);
  });

  it('returns an empty credential for unknown refs (fail-closed, no throw)', () => {
    expect(resolveProviderSecretRefSync('6f1c2a58-0000-4000-8000-000000000099')).toBe('');
    expect(resolveProviderSecretRefSync(undefined)).toBe('');
    expect(resolveProviderSecretRefSync('')).toBe('');
  });

  it('module-level getProviderSettings resolves vault refs (the runtime port path)', () => {
    // The provider runtime port and the CLI doctor read settings through the
    // module-level helper — it must see vault-backed credentials too.
    fs.writeFileSync(
      path.join(tempDir, 'zavorth.yml'),
      [
        'version: 1',
        'providers:',
        '  settings:',
        '    vaultprov:',
        '      baseUrl: http://localhost:8000',
        '      secretRef: 6f1c2a58-0000-4000-8000-00000000000c',
      ].join('\n'),
      'utf8',
    );

    const settings = getProviderSettings('vaultprov', {});
    expect(settings.apiKey).toBe('vault-resolved-primary-key');
    expect(settings.baseUrl).toBe('http://localhost:8000');
    expect(settings.secretRef).toBe('6f1c2a58-0000-4000-8000-00000000000c');
  });
});
