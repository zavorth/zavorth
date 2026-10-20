import { describe, expect, it, jest } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import yaml from 'js-yaml';
import {
  ProviderSecretMigrationService,
  type ProviderSecretMigrationReport,
} from '../../../../../src/domain/providers/infrastructure/migration/ProviderSecretMigrationService';
import type { LocalEncryptedProviderSecretStore, SecretSaveResult } from '../../../../../src/domain/providers/application/services/ProviderSecretStore';

const PLAINTEXT_PRIMARY = 'sk-primary-DO-NOT-LEAK-9f3a';
const PLAINTEXT_POOL_1 = 'sk-pool1-DO-NOT-LEAK-11aa';
const PLAINTEXT_POOL_2 = 'sk-pool2-DO-NOT-LEAK-22bb';

function makeFakeStore(): { store: LocalEncryptedProviderSecretStore; saveSecret: jest.Mock } {
  let counter = 0;
  const saveSecret = jest.fn(async (_providerId: string, rawKey: string): Promise<SecretSaveResult> => {
    counter += 1;
    return {
      secretRef: `ref-${counter}`,
      keyFingerprint: `fp-${counter}`,
      keySuffix: rawKey.slice(-4),
      storeType: 'test_store',
    };
  });
  const store = {
    saveSecret,
    getSecret: jest.fn(async () => null),
    getSecretSync: jest.fn(() => null),
    deleteSecret: jest.fn(async () => true),
    isAvailable: () => true,
  } as unknown as LocalEncryptedProviderSecretStore;
  return { store, saveSecret };
}

function makeTempZavorthDir(settingsYaml: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-secret-migration-'));
  fs.writeFileSync(
    path.join(dir, 'zavorth.yml'),
    ['version: 1', 'providers:', '  settings:', settingsYaml].join('\n') + '\n',
    'utf8',
  );
  return dir;
}

function readRawSettings(dir: string): Record<string, Record<string, unknown>> {
  const doc = yaml.load(fs.readFileSync(path.join(dir, 'zavorth.yml'), 'utf8')) as {
    providers?: { settings?: Record<string, Record<string, unknown>> };
  };
  return doc.providers?.settings ?? {};
}

describe('ProviderSecretMigrationService (Phase 3 vault migration)', () => {
  it('dry-run reports plaintext credentials without writing files or vault entries', async () => {
    const dir = makeTempZavorthDir(
      [
        '    my-api:',
        `      baseUrl: http://localhost:8000`,
        `      apiKey: ${PLAINTEXT_PRIMARY}`,
        '      keyPool:',
        `        - ${PLAINTEXT_POOL_1}`,
        `        - ${PLAINTEXT_POOL_2}`,
      ].join('\n'),
    );
    const { store, saveSecret } = makeFakeStore();
    const service = new ProviderSecretMigrationService({ secretStore: store });

    try {
      const before = fs.readFileSync(path.join(dir, 'zavorth.yml'), 'utf8');
      const report: ProviderSecretMigrationReport = await service.migrate({ projectRoot: dir, dryRun: true });

      expect(report.dryRun).toBe(true);
      expect(report.applied).toBe(false);
      expect(report.plaintextCredentialCount).toBe(3);
      expect(report.entries.map((entry) => entry.kind).sort()).toEqual(['apiKey', 'keyPool', 'keyPool']);
      expect(report.entries.every((entry) => entry.secretRef === null)).toBe(true);
      expect(report.entries.every((entry) => !entry.keySuffix.includes('sk-'))).toBe(true);

      // Nothing written: file unchanged, vault untouched.
      expect(fs.readFileSync(path.join(dir, 'zavorth.yml'), 'utf8')).toBe(before);
      expect(saveSecret).not.toHaveBeenCalled();
      expect(fs.readdirSync(dir).filter((name) => name.includes('.bak-'))).toEqual([]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('apply stores every credential in the vault and rewrites the YAML with references only', async () => {
    const dir = makeTempZavorthDir(
      [
        '    my-api:',
        `      baseUrl: http://localhost:8000`,
        `      apiKey: ${PLAINTEXT_PRIMARY}`,
        '      keyPool:',
        `        - ${PLAINTEXT_POOL_1}`,
        `        - ${PLAINTEXT_POOL_2}`,
      ].join('\n'),
    );
    const { store, saveSecret } = makeFakeStore();
    const service = new ProviderSecretMigrationService({ secretStore: store });

    try {
      const report = await service.migrate({ projectRoot: dir });

      expect(report.applied).toBe(true);
      expect(report.plaintextCredentialCount).toBe(3);
      expect(saveSecret).toHaveBeenCalledTimes(3);
      expect(report.backupPath).toBeTruthy();
      expect(fs.existsSync(report.backupPath as string)).toBe(true);
      // The backup still contains the plaintext (that is its purpose).
      expect(fs.readFileSync(report.backupPath as string, 'utf8')).toContain(PLAINTEXT_PRIMARY);

      // No tmp leftovers from the atomic write.
      expect(fs.readdirSync(dir).some((name) => name.includes('.tmp-'))).toBe(false);

      const settings = readRawSettings(dir);
      const entry = settings['my-api'];
      expect(entry.apiKey).toBeUndefined();
      expect(entry.keyPool).toBeUndefined();
      expect(typeof entry.secretRef).toBe('string');
      expect((entry.keyPoolRefs as string[]).length).toBe(2);
      expect(entry.baseUrl).toBe('http://localhost:8000');

      // The migrated file carries zero plaintext credentials.
      const migratedContent = fs.readFileSync(path.join(dir, 'zavorth.yml'), 'utf8');
      expect(migratedContent).not.toContain(PLAINTEXT_PRIMARY);
      expect(migratedContent).not.toContain(PLAINTEXT_POOL_1);
      expect(migratedContent).not.toContain(PLAINTEXT_POOL_2);

      // The report exposes the real refs after apply.
      const reportedRefs = report.entries.map((entry) => entry.secretRef);
      expect(reportedRefs).toEqual(expect.arrayContaining([
        entry.secretRef,
        ...(entry.keyPoolRefs as string[]),
      ]));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('is idempotent: a second run finds nothing to migrate', async () => {
    const dir = makeTempZavorthDir(
      [
        '    my-api:',
        `      apiKey: ${PLAINTEXT_PRIMARY}`,
      ].join('\n'),
    );
    const { store } = makeFakeStore();
    const service = new ProviderSecretMigrationService({ secretStore: store });

    try {
      const first = await service.migrate({ projectRoot: dir });
      expect(first.applied).toBe(true);

      const second = await service.migrate({ projectRoot: dir });
      expect(second.applied).toBe(false);
      expect(second.plaintextCredentialCount).toBe(0);
      expect(second.entries).toEqual([]);
      expect(second.skippedProviders).toEqual(['my-api']);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reports an empty result when zavorth.yml does not exist', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-secret-migration-empty-'));
    const { store } = makeFakeStore();
    const service = new ProviderSecretMigrationService({ secretStore: store });

    try {
      const report = await service.migrate({ projectRoot: dir, dryRun: true });
      expect(report.yamlPath).toBeNull();
      expect(report.entries).toEqual([]);
      expect(report.plaintextCredentialCount).toBe(0);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
