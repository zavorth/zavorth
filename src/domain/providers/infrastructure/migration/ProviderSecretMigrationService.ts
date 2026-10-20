/**
 * ProviderSecretMigrationService — Phase 3 vault migration.
 *
 * Moves plaintext provider credentials out of `zavorth.yml` into the
 * AES-256-GCM `ProviderSecretStore`, replacing them with `secretRef` /
 * `keyPoolRefs` references. The file is rewritten atomically after a
 * timestamped backup is taken.
 *
 * Limitation (explicit, not hidden): the rewrite round-trips the YAML through
 * js-yaml, so comments and formatting of the original file are not preserved.
 * The backup file mitigates this.
 *
 * Dry-run performs zero writes and zero vault insertions: it only reports
 * what would migrate.
 */

import * as crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { findProjectRoot } from '../../../../shared/config/configHelpers.js';
import { LocalEncryptedProviderSecretStore } from '../../application/services/ProviderSecretStore.js';

export interface ProviderSecretMigrationEntry {
  providerId: string;
  kind: 'apiKey' | 'keyPool';
  /** Real ref after apply; `null` on dry-run (nothing was stored). */
  secretRef: string | null;
  keySuffix: string;
  keyFingerprint: string;
}

export interface ProviderSecretMigrationReport {
  dryRun: boolean;
  /** Providers that still carry plaintext credentials. */
  entries: ProviderSecretMigrationEntry[];
  /** Number of plaintext credentials found (apiKey + keyPool entries). */
  plaintextCredentialCount: number;
  /** Providers already fully migrated (skipped). */
  skippedProviders: string[];
  /** Absolute path of the backup file (apply mode only). */
  backupPath: string | null;
  yamlPath: string | null;
  applied: boolean;
}

export interface ProviderSecretMigrationOptions {
  projectRoot?: string;
  dryRun?: boolean;
  /** Test seam: inject an alternative secret store. */
  secretStore?: LocalEncryptedProviderSecretStore;
}

type RawProviderSettings = {
  apiKey?: unknown;
  keyPool?: unknown;
  secretRef?: unknown;
  keyPoolRefs?: unknown;
};

function keySuffixOf(rawKey: string): string {
  return rawKey.length > 4 ? rawKey.substring(rawKey.length - 4) : '***';
}

function keyFingerprintOf(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex').substring(0, 16);
}

export class ProviderSecretMigrationService {
  private readonly secretStore: LocalEncryptedProviderSecretStore;

  constructor(options: { secretStore?: LocalEncryptedProviderSecretStore } = {}) {
    this.secretStore = options.secretStore || LocalEncryptedProviderSecretStore.getInstance();
  }

  public async migrate(options: ProviderSecretMigrationOptions = {}): Promise<ProviderSecretMigrationReport> {
    const dryRun = options.dryRun === true;
    const root = options.projectRoot || findProjectRoot();

    const candidateFiles = [
      path.join(root, 'zavorth.yml'),
      path.join(root, 'zavorth.yaml'),
    ];
    const yamlPath = candidateFiles.find((candidate) => fs.existsSync(candidate)) || null;

    if (!yamlPath) {
      return {
        dryRun,
        entries: [],
        plaintextCredentialCount: 0,
        skippedProviders: [],
        backupPath: null,
        yamlPath: null,
        applied: false,
      };
    }

    const raw = yaml.load(fs.readFileSync(yamlPath, 'utf8'));
    const doc = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    if (!doc.providers || typeof doc.providers !== 'object') {
      doc.providers = {};
    }
    const providersSection = doc.providers as Record<string, unknown>;
    if (!providersSection.settings || typeof providersSection.settings !== 'object') {
      providersSection.settings = {};
    }
    const settingsMap = providersSection.settings as Record<string, Record<string, unknown>>;

    const entries: ProviderSecretMigrationEntry[] = [];
    const skippedProviders: string[] = [];
    const pendingSaves: Array<{ providerId: string; kind: 'apiKey' | 'keyPool'; rawKey: string }> = [];

    for (const [providerId, entry] of Object.entries(settingsMap)) {
      const settings = (entry || {}) as RawProviderSettings;
      const hasPlaintextApiKey = typeof settings.apiKey === 'string' && settings.apiKey.trim().length > 0;
      const hasPlaintextKeyPool = Array.isArray(settings.keyPool) &&
        settings.keyPool.some((key) => typeof key === 'string' && key.trim().length > 0);

      if (!hasPlaintextApiKey && !hasPlaintextKeyPool) {
        skippedProviders.push(providerId);
        continue;
      }

      if (hasPlaintextApiKey) {
        const rawKey = String(settings.apiKey).trim();
        pendingSaves.push({ providerId, kind: 'apiKey', rawKey });
        entries.push({
          providerId,
          kind: 'apiKey',
          secretRef: null,
          keySuffix: keySuffixOf(rawKey),
          keyFingerprint: keyFingerprintOf(rawKey),
        });
      }
      if (hasPlaintextKeyPool) {
        for (const rawKey of settings.keyPool as string[]) {
          const cleanKey = String(rawKey || '').trim();
          if (!cleanKey) {
            continue;
          }
          pendingSaves.push({ providerId, kind: 'keyPool', rawKey: cleanKey });
          entries.push({
            providerId,
            kind: 'keyPool',
            secretRef: null,
            keySuffix: keySuffixOf(cleanKey),
            keyFingerprint: keyFingerprintOf(cleanKey),
          });
        }
      }
    }

    if (dryRun || pendingSaves.length === 0) {
      return {
        dryRun,
        entries,
        plaintextCredentialCount: pendingSaves.length,
        skippedProviders,
        backupPath: null,
        yamlPath,
        applied: false,
      };
    }

    // Apply: store every plaintext credential, then rewrite the YAML.
    const savedByCredential = new Map<string, { secretRef: string; kind: 'apiKey' | 'keyPool'; providerId: string }>();
    for (const pending of pendingSaves) {
      const saved = await this.secretStore.saveSecret(pending.providerId, pending.rawKey);
      savedByCredential.set(`${pending.providerId}::${pending.kind}::${pending.rawKey}`, {
        secretRef: saved.secretRef,
        kind: pending.kind,
        providerId: pending.providerId,
      });
      const reportEntry = entries.find(
        (candidate) =>
          candidate.providerId === pending.providerId &&
          candidate.kind === pending.kind &&
          candidate.keyFingerprint === keyFingerprintOf(pending.rawKey) &&
          candidate.secretRef === null,
      );
      if (reportEntry) {
        reportEntry.secretRef = saved.secretRef;
      }
    }

    // Rewrite settings: apiKey -> secretRef, keyPool -> keyPoolRefs.
    for (const providerId of new Set(pendingSaves.map((pending) => pending.providerId))) {
      const settings = settingsMap[providerId] as RawProviderSettings;
      const apiKeyPending = pendingSaves.find((p) => p.providerId === providerId && p.kind === 'apiKey');
      if (apiKeyPending) {
        const saved = savedByCredential.get(`${providerId}::apiKey::${apiKeyPending.rawKey}`);
        if (saved) {
          settings.secretRef = saved.secretRef;
        }
        delete settings.apiKey;
      }

      const keyPoolPendings = pendingSaves.filter((p) => p.providerId === providerId && p.kind === 'keyPool');
      if (keyPoolPendings.length > 0) {
        const previousRefs = Array.isArray(settings.keyPoolRefs)
          ? (settings.keyPoolRefs as string[]).filter((ref) => typeof ref === 'string' && ref.trim().length > 0)
          : [];
        const newRefs = keyPoolPendings
          .map((pending) => savedByCredential.get(`${providerId}::keyPool::${pending.rawKey}`)?.secretRef)
          .filter((ref): ref is string => Boolean(ref));
        settings.keyPoolRefs = [...previousRefs, ...newRefs];
        delete settings.keyPool;
      }
    }

    // Backup, then atomic write (tmp + rename).
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = `${yamlPath}.bak-${timestamp}`;
    fs.copyFileSync(yamlPath, backupPath);

    const tmpPath = `${yamlPath}.tmp-${timestamp}`;
    fs.writeFileSync(tmpPath, yaml.dump(doc, { indent: 2 }), 'utf8');
    fs.renameSync(tmpPath, yamlPath);

    return {
      dryRun: false,
      entries,
      plaintextCredentialCount: pendingSaves.length,
      skippedProviders,
      backupPath,
      yamlPath,
      applied: true,
    };
  }
}
