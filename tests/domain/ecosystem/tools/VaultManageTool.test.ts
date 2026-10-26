import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { VaultManageTool } from '../../../../src/domain/ecosystem/tools/VaultManageTool.js';
import { UserCredentialVaultService } from '../../../../src/domain/security/vault/UserCredentialVaultService.js';
import { VaultAuditReceiptService } from '../../../../src/domain/security/vault/VaultAuditReceiptService.js';

describe('VaultManageTool', () => {
  let tempDir: string;
  let vaultPath: string;
  let receiptsDir: string;
  let vault: UserCredentialVaultService;
  let tool: VaultManageTool;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-tool-test-'));
    vaultPath = path.join(tempDir, 'vault.enc');
    receiptsDir = path.join(tempDir, 'receipts');

    const receiptService = new VaultAuditReceiptService({ storageDir: receiptsDir });
    vault = new UserCredentialVaultService({
      storagePath: vaultPath,
      receiptService,
    });
    tool = new VaultManageTool(vault);
  });

  afterEach(() => {
    vault.lock();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('reports status correctly when locked and unlocked', async () => {
    const status1 = await tool.execute({ action: 'status' });
    expect(status1.success).toBe(true);
    expect((status1.data as { unlocked: boolean }).unlocked).toBe(false);

    const unlock = await tool.execute({ action: 'unlock', masterKey: 'tool-test-key' });
    expect(unlock.success).toBe(true);

    const status2 = await tool.execute({ action: 'status' });
    expect(status2.success).toBe(true);
    expect((status2.data as { unlocked: boolean }).unlocked).toBe(true);
  });

  it('stores credential, lists redacted view, and generates TOTP', async () => {
    await tool.execute({ action: 'unlock', masterKey: 'tool-test-key' });

    const storeRes = await tool.execute({
      action: 'store',
      domain: 'service.example.org',
      kind: 'login',
      title: 'Example Login',
      username: 'admin',
      password: 'password-12345',
      totpSecret: 'JBSWY3DPEHPK3PXP',
    });

    expect(storeRes.success).toBe(true);
    const data = storeRes.data as { secretRef: { id: string; domain: string } };
    expect(data.secretRef.id).toBeDefined();

    // List credentials
    const listRes = await tool.execute({ action: 'list', domain: 'service.example.org' });
    expect(listRes.success).toBe(true);
    const listData = listRes.data as { items: Array<{ maskedSecret: string }> };
    expect(listData.items.length).toBe(1);
    expect(listData.items[0].maskedSecret).toBe('********');

    // Generate TOTP
    const totpRes = await tool.execute({ action: 'generate_totp', itemId: data.secretRef.id });
    expect(totpRes.success).toBe(true);
    const totpData = totpRes.data as { token: string; expiresInSeconds: number };
    expect(totpData.token).toMatch(/^\d{6}$/);

    // Delete credential
    const delRes = await tool.execute({ action: 'delete', itemId: data.secretRef.id });
    expect(delRes.success).toBe(true);

    // Lock vault
    const lockRes = await tool.execute({ action: 'lock' });
    expect(lockRes.success).toBe(true);
  });
});
