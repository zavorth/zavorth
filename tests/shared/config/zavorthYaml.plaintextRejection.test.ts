import { describe, expect, it } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  loadZavorthYaml,
  PersistedProviderSettingsSchema,
  PlaintextProviderKeyError,
} from '../../../src/shared/config/zavorthYaml';

function makeTempZavorthDir(yamlContent: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-yaml-phase3-'));
  fs.writeFileSync(path.join(dir, 'zavorth.yml'), yamlContent, 'utf8');
  return dir;
}

describe('Phase 3 — strict persisted provider settings (no plaintext keys in zavorth.yml)', () => {
  it('rejects providers.settings entries carrying a plaintext apiKey at the Zod level', () => {
    expect(() =>
      PersistedProviderSettingsSchema.parse({
        apiKey: 'sk-plaintext-DO-NOT-PERSIST',
        baseUrl: 'http://localhost:8000',
      }),
    ).toThrow();
  });

  it('rejects providers.settings entries carrying a plaintext keyPool at the Zod level', () => {
    expect(() =>
      PersistedProviderSettingsSchema.parse({
        keyPool: ['sk-pool-1', 'sk-pool-2'],
      }),
    ).toThrow();
  });

  it('rejects unknown fields on providers.settings entries (strict object)', () => {
    expect(() =>
      PersistedProviderSettingsSchema.parse({
        secretRef: '6f1c2a58-0000-4000-8000-000000000000',
        notARealField: true,
      }),
    ).toThrow();
  });

  it('accepts vault-reference settings (secretRef / keyPoolRefs)', () => {
    const parsed = PersistedProviderSettingsSchema.parse({
      secretRef: '6f1c2a58-0000-4000-8000-000000000000',
      keyPoolRefs: ['6f1c2a58-0000-4000-8000-000000000001'],
      baseUrl: 'http://localhost:8000',
    });
    expect(parsed.secretRef).toBe('6f1c2a58-0000-4000-8000-000000000000');
    expect(parsed.keyPoolRefs).toEqual(['6f1c2a58-0000-4000-8000-000000000001']);
  });

  it('loadZavorthYaml fails closed with PlaintextProviderKeyError when apiKey is persisted', () => {
    const dir = makeTempZavorthDir(
      [
        'version: 1',
        'providers:',
        '  settings:',
        '    my-api:',
        '      baseUrl: http://localhost:8000',
        '      apiKey: sk-plaintext-DO-NOT-PERSIST',
      ].join('\n'),
    );
    try {
      expect(() => loadZavorthYaml(dir)).toThrow(PlaintextProviderKeyError);
      try {
        loadZavorthYaml(dir);
      } catch (error: unknown) {
        expect(error).toBeInstanceOf(PlaintextProviderKeyError);
        expect((error as PlaintextProviderKeyError).providers).toEqual(['my-api']);
        expect((error as PlaintextProviderKeyError).message).toContain('providers secret migrate');
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('loadZavorthYaml fails closed with PlaintextProviderKeyError when keyPool is persisted', () => {
    const dir = makeTempZavorthDir(
      [
        'version: 1',
        'providers:',
        '  settings:',
        '    pool-api:',
        '      keyPool:',
        '        - sk-pool-1',
        '        - sk-pool-2',
      ].join('\n'),
    );
    try {
      expect(() => loadZavorthYaml(dir)).toThrow(PlaintextProviderKeyError);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('loadZavorthYaml parses workspaces already migrated to vault references', () => {
    const dir = makeTempZavorthDir(
      [
        'version: 1',
        'providers:',
        '  settings:',
        '    vault-api:',
        '      baseUrl: http://localhost:8000',
        '      secretRef: 6f1c2a58-0000-4000-8000-000000000000',
        '      keyPoolRefs:',
        '        - 6f1c2a58-0000-4000-8000-000000000001',
      ].join('\n'),
    );
    try {
      const config = loadZavorthYaml(dir);
      const settings = config.providers?.settings?.['vault-api'];
      expect(settings?.secretRef).toBe('6f1c2a58-0000-4000-8000-000000000000');
      expect(settings?.keyPoolRefs).toEqual(['6f1c2a58-0000-4000-8000-000000000001']);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
