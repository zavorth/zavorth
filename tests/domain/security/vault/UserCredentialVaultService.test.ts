import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { UserCredentialVaultService } from '../../../../src/domain/security/vault/UserCredentialVaultService.js';
import { VaultAuditReceiptService } from '../../../../src/domain/security/vault/VaultAuditReceiptService.js';

describe('UserCredentialVaultService', () => {
  let tempDir: string;
  let vaultPath: string;
  let receiptsDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-vault-test-'));
    vaultPath = path.join(tempDir, 'vault.enc');
    receiptsDir = path.join(tempDir, 'receipts');
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('initializes and unlocks a new vault file', () => {
    const receiptService = new VaultAuditReceiptService({ storageDir: receiptsDir });
    const vault = new UserCredentialVaultService({
      storagePath: vaultPath,
      receiptService,
    });

    expect(vault.isUnlocked()).toBe(false);
    vault.unlock('master-test-key-123');
    expect(vault.isUnlocked()).toBe(true);
    expect(fs.existsSync(vaultPath)).toBe(true);

    const receiptsRaw = fs.readFileSync(receiptService.getReceiptsPath(), 'utf8');
    const receipts = JSON.parse(receiptsRaw);
    expect(receipts.length).toBeGreaterThan(0);
    expect(receipts[0].action).toBe('unlock');
    expect(receipts[0].status).toBe('success');
  });

  it('stores credentials, emits opaque SecretRef, and lists redacted views', () => {
    const vault = new UserCredentialVaultService({ storagePath: vaultPath });
    vault.unlock('test-master-key');

    const secretRef = vault.store({
      domain: 'github.com',
      kind: 'login',
      title: 'GitHub Work Account',
      username: 'agent-dev',
      password: 'super-secret-password-xyz',
      totpSecret: 'JBSWY3DPEHPK3PXP',
    });

    expect(secretRef.id).toBeDefined();
    expect(secretRef.domain).toBe('github.com');
    expect(secretRef.credentialKind).toBe('login');
    expect(secretRef.nativeContract).toBe('ExternalAgentSecretRef/v1');

    // List redacted views
    const list = vault.list();
    expect(list.length).toBe(1);
    expect(list[0].domain).toBe('github.com');
    expect(list[0].username).toBe('agent-dev');
    expect(list[0].maskedSecret).toBe('********');
    expect(list[0].hasTotp).toBe(true);
    // Raw password must never appear in redacted list
    expect(JSON.stringify(list)).not.toContain('super-secret-password-xyz');

    // Internal secret resolution
    const resolved = vault.resolveSecret(secretRef.id);
    expect(resolved.kind).toBe('login');
    if (resolved.kind === 'login') {
      expect(resolved.password).toBe('super-secret-password-xyz');
    }
  });

  it('enforces double-confirmation on payment cards', () => {
    const receiptService = new VaultAuditReceiptService({ storageDir: receiptsDir });
    const vault = new UserCredentialVaultService({ storagePath: vaultPath, receiptService });
    vault.unlock('test-master-key');

    const cardRef = vault.store({
      domain: 'billing.cloud.com',
      kind: 'card',
      cardNumber: '4532000011112222',
      expMonth: '12',
      expYear: '2028',
      cvv: '123',
    });

    expect(cardRef.requiresDoubleConfirmation).toBe(true);

    // Redacted view masks card number to last 4
    const views = vault.list({ domain: 'billing.cloud.com' });
    expect(views[0].maskedSecret).toBe('**** **** **** 2222');

    // Resolving without double-confirmation fails
    expect(() => {
      vault.resolveSecret(cardRef.id, { doubleConfirmationConfirmed: false });
    }).toThrow(/requires explicit operator double-confirmation/);

    // Resolving with double-confirmation succeeds
    const resolved = vault.resolveSecret(cardRef.id, { doubleConfirmationConfirmed: true });
    expect(resolved.kind).toBe('card');
    if (resolved.kind === 'card') {
      expect(resolved.cardNumber).toBe('4532000011112222');
      expect(resolved.cvv).toBe('123');
    }
  });

  it('persists encrypted data and prevents decryption with incorrect master key', () => {
    const vault1 = new UserCredentialVaultService({ storagePath: vaultPath });
    vault1.unlock('correct-master-key');
    const secretRef = vault1.store({
      domain: 'api.service.io',
      kind: 'api_key',
      key: 'sk-live-123456789abcdef',
    });
    vault1.lock();

    // Verify raw file content is encrypted and does not contain raw key
    const rawCiphertext = fs.readFileSync(vaultPath, 'utf8');
    expect(rawCiphertext).not.toContain('sk-live-123456789abcdef');

    // Attempting unlock with wrong key fails
    const vault2 = new UserCredentialVaultService({ storagePath: vaultPath });
    expect(() => {
      vault2.unlock('wrong-master-key');
    }).toThrow(/Vault unlock failed/);
    expect(vault2.isUnlocked()).toBe(false);

    // Unlocking with correct key succeeds
    vault2.unlock('correct-master-key');
    expect(vault2.isUnlocked()).toBe(true);
    const resolved = vault2.resolveSecret(secretRef.id);
    expect(resolved.kind).toBe('api_key');
    if (resolved.kind === 'api_key') {
      expect(resolved.key).toBe('sk-live-123456789abcdef');
    }
  });

  it('generates TOTP token for stored credential', () => {
    const vault = new UserCredentialVaultService({ storagePath: vaultPath });
    vault.unlock('master-key');

    const cred = vault.store({
      domain: 'secure.auth.org',
      kind: 'login',
      username: 'user1',
      password: 'pass1',
      totpSecret: 'JBSWY3DPEHPK3PXP',
    });

    const totp = vault.generateTotp(cred.id);
    expect(totp.token).toMatch(/^\d{6}$/);
    expect(totp.expiresInSeconds).toBeGreaterThan(0);
    expect(totp.expiresInSeconds).toBeLessThanOrEqual(30);
  });
});
