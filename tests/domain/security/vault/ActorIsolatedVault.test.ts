import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import {
  UserCredentialVaultService,
  AccessDeniedError,
  ResolveSecretContext,
} from '../../../../src/domain/security/vault/UserCredentialVaultService.js';
import { VaultAuditReceiptService } from '../../../../src/domain/security/vault/VaultAuditReceiptService.js';

describe('Actor-isolated credential vault access', () => {
  let tempDir: string;
  let vaultPath: string;
  let receiptsDir: string;
  let vault: UserCredentialVaultService;
  let receiptService: VaultAuditReceiptService;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-actor-vault-'));
    vaultPath = path.join(tempDir, 'vault.enc');
    receiptsDir = path.join(tempDir, 'receipts');
    receiptService = new VaultAuditReceiptService({ storageDir: receiptsDir });
    vault = new UserCredentialVaultService({
      storagePath: vaultPath,
      receiptService,
    });
    vault.unlock('actor-isolation-master-key');
  });

  afterEach(() => {
    vault.lock();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  function readReceipts(): Array<{
    action: string;
    status: string;
    actorId: string | null;
    summary: string;
  }> {
    const raw = fs.readFileSync(receiptService.getReceiptsPath(), 'utf8');
    return JSON.parse(raw) as Array<{
      action: string;
      status: string;
      actorId: string | null;
      summary: string;
    }>;
  }

  it('resolves a credential when the actor id matches the owner', () => {
    const ref = vault.store(
      {
        domain: 'github.com',
        kind: 'login',
        username: 'agent-a-user',
        password: 'agent-a-password',
      },
      { actorId: 'agent-a' },
    );

    expect(ref.ownerId).toBe('agent-a');

    const resolved = vault.resolveSecret(ref.id, { actorId: 'agent-a' });
    expect(resolved.kind).toBe('login');
    if (resolved.kind === 'login') {
      expect(resolved.password).toBe('agent-a-password');
      expect(resolved.ownerId).toBe('agent-a');
    }
  });

  it('denies resolution when the actor id does not match the owner', () => {
    const ref = vault.store(
      {
        domain: 'github.com',
        kind: 'login',
        username: 'agent-a-user',
        password: 'agent-a-password',
      },
      { actorId: 'agent-a' },
    );

    let thrown: unknown = null;
    try {
      vault.resolveSecret(ref.id, { actorId: 'agent-b' });
    } catch (error: unknown) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(AccessDeniedError);
    expect((thrown as AccessDeniedError).code).toBe('ACCESS_DENIED');
    expect((thrown as AccessDeniedError).message).not.toContain('agent-a-password');

    // Denial must leave a failed audit receipt naming the rejected actor.
    const deniedReceipts = readReceipts().filter(
      (receipt) => receipt.status === 'failed' && receipt.actorId === 'agent-b',
    );
    expect(deniedReceipts.length).toBeGreaterThan(0);
    expect(deniedReceipts[0].summary).toContain('AccessDenied');
  });

  it('keeps legacy credentials (no owner) resolvable by any actor for retrocompat', () => {
    const ref = vault.store({
      domain: 'legacy.example.com',
      kind: 'api_key',
      key: 'sk-legacy-123456',
    });

    expect(ref.ownerId).toBeUndefined();

    for (const actorId of ['agent-a', 'agent-b', 'zavorth-operator']) {
      const resolved = vault.resolveSecret(ref.id, { actorId });
      expect(resolved.kind).toBe('api_key');
      if (resolved.kind === 'api_key') {
        expect(resolved.key).toBe('sk-legacy-123456');
      }
    }
  });

  it('denies resolution of owned credentials when no actor id is provided', () => {
    const ref = vault.store(
      {
        domain: 'private.example.com',
        kind: 'login',
        username: 'agent-a-user',
        password: 'agent-a-password',
      },
      { actorId: 'agent-a' },
    );

    expect(() => vault.resolveSecret(ref.id)).toThrow(AccessDeniedError);

    // A context that omits actorId equally fails to prove possession.
    const contextWithoutActor = {
      doubleConfirmationConfirmed: false,
    } as ResolveSecretContext;
    expect(() => vault.resolveSecret(ref.id, contextWithoutActor)).toThrow(AccessDeniedError);
  });

  it('scopes list results to the acting actor plus legacy credentials', () => {
    vault.store(
      { domain: 'a.example.com', kind: 'login', username: 'u', password: 'p' },
      { actorId: 'agent-a' },
    );
    vault.store(
      { domain: 'b.example.com', kind: 'login', username: 'u', password: 'p' },
      { actorId: 'agent-b' },
    );
    vault.store({ domain: 'legacy.example.com', kind: 'login', username: 'u', password: 'p' });

    const scoped = vault.list({ actorId: 'agent-a' });
    const scopedDomains = scoped.map((view) => view.domain).sort();
    expect(scopedDomains).toEqual(['a.example.com', 'legacy.example.com']);

    // Without an actor filter the global operator still sees everything.
    const all = vault.list();
    expect(all.length).toBe(3);
  });

  it("scopes the agent vault port so agent-b cannot resolve agent-a's ref", () => {
    const refA = vault.store(
      { domain: 'a.example.com', kind: 'login', username: 'u', password: 'p' },
      { actorId: 'agent-a' },
    );

    const portB = vault.getAgentCredentialVault('agent-b');

    expect(() => portB.resolveSecret(refA.id)).toThrow(AccessDeniedError);

    // Positive control: the scoped port fully works for its own credentials.
    const refB = portB.store({
      domain: 'b.example.com',
      kind: 'login',
      username: 'u',
      password: 'p',
    });
    expect(refB.ownerId).toBe('agent-b');
    const resolvedByB = portB.resolveSecret(refB.id);
    expect(resolvedByB.kind).toBe('login');
  });
});
