import fs from 'fs';
import os from 'os';
import path from 'path';
import { config } from '../../../src/shared/config/index';
import { SecureStorageService } from '../../../src/application/services/SecureStorageService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('SecureStorageService secret store', () => {
  const originalKeyFile = config.dbEncryptionKeyFile;
  const originalSecretsFile = (asPartial(config)).secureSecretsFile;
  const originalKey = config.dbEncryptionKey;
  let tempDir = '';

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-secure-storage-'));
    (asPartial(config)).dbEncryptionKey = '';
    (asPartial(config)).dbEncryptionKeyFile = path.join(tempDir, 'field.key');
    (asPartial(config)).secureSecretsFile = path.join(tempDir, 'secure-secrets.json');
  });

  afterEach(() => {
    (asPartial(config)).dbEncryptionKey = originalKey;
    (asPartial(config)).dbEncryptionKeyFile = originalKeyFile;
    (asPartial(config)).secureSecretsFile = originalSecretsFile;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('stores named secrets encrypted at rest and reads them back without exposing plaintext in the file', () => {
    const storage = new SecureStorageService();

    expect(storage.writeSecret('High Risk Approval TOTP', 'totp-secret-value')).toBe(true);
    expect(storage.readSecret('high-risk-approval-totp')).toBe('totp-secret-value');

    const rawStore = fs.readFileSync((asPartial(config)).secureSecretsFile, 'utf8');
    expect(rawStore).not.toContain('totp-secret-value');
    expect(rawStore).toContain('enc:v1:');
  });
});
