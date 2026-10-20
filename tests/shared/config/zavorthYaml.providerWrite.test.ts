import { describe, expect, it } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import yaml from 'js-yaml';
import { updateProviderInZavorthYaml } from '../../../src/shared/config/zavorthYaml';

const REF_A = '6f1c2a58-0000-4000-8000-000000000000';
const REF_B = '6f1c2a58-0000-4000-8000-000000000001';

function makeTempDir(yamlContent?: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-yaml-write-'));
  if (yamlContent !== undefined) {
    fs.writeFileSync(path.join(dir, 'zavorth.yml'), yamlContent, 'utf8');
  }
  return dir;
}

function readSettings(dir: string): Record<string, Record<string, unknown>> {
  const doc = yaml.load(fs.readFileSync(path.join(dir, 'zavorth.yml'), 'utf8')) as {
    providers?: { settings?: Record<string, Record<string, unknown>> };
  };
  return doc.providers?.settings ?? {};
}

describe('updateProviderInZavorthYaml (Phase 3 write path)', () => {
  it('persists only the vault reference, never a plaintext key', () => {
    const dir = makeTempDir('version: 1\n');
    try {
      updateProviderInZavorthYaml(
        'my-api',
        { baseUrl: 'http://localhost:8000', secretRef: REF_A, defaultModel: 'model-x' },
        dir,
      );

      const content = fs.readFileSync(path.join(dir, 'zavorth.yml'), 'utf8');
      expect(content).toContain(REF_A);
      expect(content).not.toContain('apiKey');

      const entry = readSettings(dir)['my-api'];
      expect(entry.secretRef).toBe(REF_A);
      expect(entry.baseUrl).toBe('http://localhost:8000');
      expect(entry.apiKey).toBeUndefined();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('strips legacy plaintext credentials left over from a pre-migration file', () => {
    const dir = makeTempDir(
      [
        'version: 1',
        'providers:',
        '  settings:',
        '    legacy-api:',
        '      baseUrl: http://localhost:9000',
        '      apiKey: sk-legacy-DO-NOT-PERSIST',
        '      keyPool:',
        '        - sk-legacy-pool',
      ].join('\n'),
    );
    try {
      updateProviderInZavorthYaml('legacy-api', { secretRef: REF_A }, dir);

      const content = fs.readFileSync(path.join(dir, 'zavorth.yml'), 'utf8');
      expect(content).not.toContain('sk-legacy-DO-NOT-PERSIST');
      expect(content).not.toContain('sk-legacy-pool');

      const entry = readSettings(dir)['legacy-api'];
      expect(entry.apiKey).toBeUndefined();
      expect(entry.keyPool).toBeUndefined();
      expect(entry.secretRef).toBe(REF_A);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('clearSecretRef removes the stored reference (credential disabled on purpose)', () => {
    const dir = makeTempDir('version: 1\n');
    try {
      updateProviderInZavorthYaml('my-api', { secretRef: REF_A, keyPoolRefs: [REF_B] }, dir);
      expect(readSettings(dir)['my-api'].secretRef).toBe(REF_A);

      updateProviderInZavorthYaml('my-api', { clearSecretRef: true }, dir);

      const entry = readSettings(dir)['my-api'];
      expect(entry.secretRef).toBeUndefined();
      expect(entry.keyPoolRefs).toBeUndefined();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps the stored reference on unrelated updates (no implicit clearing)', () => {
    const dir = makeTempDir('version: 1\n');
    try {
      updateProviderInZavorthYaml('my-api', { secretRef: REF_A }, dir);
      updateProviderInZavorthYaml('my-api', { defaultModel: 'model-y' }, dir);

      const entry = readSettings(dir)['my-api'];
      expect(entry.secretRef).toBe(REF_A);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
