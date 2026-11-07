import fs from 'node:fs';
import path from 'node:path';

import { config } from '../../../../../shared/config/index.js';
import type { ConsentRecord, ConsentServiceStorage } from '../../../voice/VoiceConsentService.js';

export const VOICE_CONSENT_STORAGE_VERSION = 'voice-consent/v1' as const;

/**
 * The grants live in a file beside the voice preferences, under the runtime
 * data of the machine. They are local, they are readable by the operator and
 * they survive the process: a grant that is forgotten when the runtime exits
 * is not a grant.
 */
export class VoiceConsentFileStorage implements ConsentServiceStorage {
  constructor(private readonly filePath: string) {}

  public getFilePath(): string {
    return this.filePath;
  }

  public load(userId: string, scope: string): ConsentRecord | null {
    const found = this.readRecords().find(
      (record) => record.userId === userId && record.scope === scope,
    );
    return found || null;
  }

  public save(record: ConsentRecord): void {
    const kept = this.readRecords().filter(
      (stored) => !(stored.userId === record.userId && stored.scope === record.scope),
    );
    kept.push(record);
    this.writeRecords(kept);
  }

  private readRecords(): ConsentRecord[] {
    if (!fs.existsSync(this.filePath)) {
      return [];
    }
    let raw: unknown = null;
    try {
      raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
    } catch {
      return [];
    }
    const records = (raw as { records?: unknown })?.records;
    if (!Array.isArray(records)) {
      return [];
    }
    return records.filter(isConsentRecord);
  }

  private writeRecords(records: ConsentRecord[]): void {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const payload = `${JSON.stringify(
      { version: VOICE_CONSENT_STORAGE_VERSION, records },
      null,
      2,
    )}\n`;
    const temporaryPath = `${this.filePath}.tmp`;
    fs.writeFileSync(temporaryPath, payload, 'utf8');
    fs.renameSync(temporaryPath, this.filePath);
  }
}

const isConsentRecord = (value: unknown): value is ConsentRecord => {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const record = value as Partial<ConsentRecord>;
  return (
    typeof record.id === 'string' &&
    record.id.length > 0 &&
    typeof record.userId === 'string' &&
    record.userId.length > 0 &&
    typeof record.scope === 'string' &&
    record.scope.length > 0 &&
    typeof record.version === 'string' &&
    record.version.length > 0 &&
    (record.status === 'pending' || record.status === 'accepted' || record.status === 'revoked') &&
    (record.acceptedAt === null || typeof record.acceptedAt === 'string') &&
    (record.revokedAt === null || typeof record.revokedAt === 'string')
  );
};

/** The storage of the grants, in the runtime data of the machine. */
export function createVoiceConsentFileStorage(projectRoot?: string): VoiceConsentFileStorage {
  const root = path.resolve(projectRoot || config.projectRoot || process.cwd());
  return new VoiceConsentFileStorage(path.join(root, 'data', 'runtime', 'voice', 'consent.json'));
}
