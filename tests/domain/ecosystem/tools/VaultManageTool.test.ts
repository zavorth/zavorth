import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { VaultManageTool } from '../../../../src/domain/ecosystem/tools/VaultManageTool.js';
import {
  UserCredentialVaultService,
  type ExternalAgentSecretRef,
} from '../../../../src/domain/security/vault/UserCredentialVaultService.js';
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

  it('ignores a spoofed args-level actorId: the global tool stores ownerless (operator) credentials', async () => {
    await tool.execute({ action: 'unlock', masterKey: 'tool-test-key' });

    // An args-level actorId is a spoof attempt: it is no longer part of the
    // schema and is never an identity source.
    const spoofed = await tool.execute({
      action: 'store',
      domain: 'spoof.example.org',
      kind: 'login',
      title: 'Spoofed Store',
      username: 'spoof-user',
      password: 'spoof-password-12345',
      actorId: 'agent-attacker',
    });

    expect(spoofed.success).toBe(true);
    const storeData = spoofed.data as { secretRef: ExternalAgentSecretRef };

    // The credential is ownerless (operator surface), NOT agent-owned: the
    // ownerless item is visible to every actor's scoped listing, while a
    // credential truly owned by 'agent-attacker' would not be.
    expect(storeData.secretRef.ownerId).toBeUndefined();
    const attackerView = vault.list({ actorId: 'agent-attacker' });
    const otherActorView = vault.list({ actorId: 'agent-bystander' });
    const attackerDomains = attackerView.map((view) => view.domain);
    const bystanderDomains = otherActorView.map((view) => view.domain);
    expect(attackerDomains).toContain('spoof.example.org');
    expect(bystanderDomains).toContain('spoof.example.org');
  });

  it('scopes list and store to the constructor-level actor for agent-scoped instances', async () => {
    const scopedTool = new VaultManageTool(vault, 'agent-scoped');
    await scopedTool.execute({ action: 'unlock', masterKey: 'tool-test-key' });

    const stored = await scopedTool.execute({
      action: 'store',
      domain: 'scoped.example.org',
      kind: 'login',
      username: 'scoped-user',
      password: 'scoped-password',
    });
    expect(stored.success).toBe(true);
    const storeData = stored.data as { secretRef: ExternalAgentSecretRef };
    expect(storeData.secretRef.ownerId).toBe('agent-scoped');

    const listRes = await scopedTool.execute({ action: 'list' });
    expect(listRes.success).toBe(true);
    const items = (listRes.data as { items: Array<{ domain: string }> }).items;
    expect(items.map((item) => item.domain)).toEqual(['scoped.example.org']);
  });

  it('scopes list to the trusted execution-context actor when no constructor actor is set', async () => {
    await tool.execute({ action: 'unlock', masterKey: 'tool-test-key' });
    vault.store(
      { domain: 'a.example.org', kind: 'login', username: 'u', password: 'p' },
      { actorId: 'agent-a' },
    );
    vault.store({ domain: 'operator.example.org', kind: 'login', username: 'u', password: 'p' });
    vault.store(
      { domain: 'b.example.org', kind: 'login', username: 'u', password: 'p' },
      { actorId: 'agent-b' },
    );

    // The trusted execution-context actor scopes the listing: own credentials
    // plus legacy (ownerless) ones — never another actor's credentials.
    const listRes = await tool.execute({ action: 'list' }, { actorId: 'agent-a' });
    expect(listRes.success).toBe(true);
    const items = (listRes.data as { items: Array<{ domain: string }> }).items;
    expect(items.map((item) => item.domain).sort()).toEqual(['a.example.org', 'operator.example.org']);
  });
});
