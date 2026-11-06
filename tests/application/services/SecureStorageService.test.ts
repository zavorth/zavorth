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

describe('SecureStorageService key of the plane', () => {
  const originalKeyFile = config.dbEncryptionKeyFile;
  const originalKey = config.dbEncryptionKey;
  let tempDir = '';

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-secure-key-'));
    (asPartial(config)).dbEncryptionKey = '';
    (asPartial(config)).dbEncryptionKeyFile = path.join(tempDir, 'field.key');
  });

  afterEach(() => {
    (asPartial(config)).dbEncryptionKey = originalKey;
    (asPartial(config)).dbEncryptionKeyFile = originalKeyFile;
    fs.rmSync(tempDir, { recursive: true, force: true });
    jest.useRealTimers();
  });

  it('derives the key from the file once for a whole batch of facts', () => {
    const keyFile = (asPartial(config)).dbEncryptionKeyFile;
    fs.writeFileSync(keyFile, 'a-stable-key-for-the-plane', 'utf8');
    const exists = jest.spyOn(fs, 'existsSync');
    const readFile = jest.spyOn(fs, 'readFileSync');
    const storage = new SecureStorageService();

    const encrypted = Array.from({ length: 50 }, (_, index) =>
      storage.encryptString(`fact ${index}`),
    );

    // The key of the plane is derived once: the batch of facts does not read
    // the key file once per fact.
    const accesses = [...exists.mock.calls, ...readFile.mock.calls].filter(
      ([target]) => String(target) === keyFile,
    ).length;
    expect(accesses).toBeLessThanOrEqual(2);

    // Every fact of the batch answers with its own text: they share the key.
    encrypted.forEach((value, index) => {
      expect(storage.decryptString(value)).toBe(`fact ${index}`);
    });

    exists.mockRestore();
    readFile.mockRestore();
  });

  it('picks up a rotated key instead of keeping the old one', () => {
    jest.useFakeTimers();
    const keyFile = (asPartial(config)).dbEncryptionKeyFile;
    const storage = new SecureStorageService();

    const beforeRotation = storage.encryptString('written before the rotation');

    // The plane rotates its key: the file behind it now holds another secret.
    fs.writeFileSync(keyFile, 'a-rotated-key-that-is-longer', 'utf8');
    jest.advanceTimersByTime(1_000);

    const afterRotation = storage.encryptString('written after the rotation');

    // The fact written before the rotation belongs to the old key, and the
    // fact written after it belongs to the new one: the plane did not keep
    // encrypting with a secret that is no longer the secret of the plane.
    expect(storage.decryptString(afterRotation)).toBe('written after the rotation');
    expect(storage.decryptString(beforeRotation)).not.toBe('written before the rotation');
  });
});
