import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  TransactionCredentialResolverService,
  type OpaqueCredentialRef,
} from '../../../../src/domain/governance/infrastructure/transaction/TransactionCredentialResolverService.js';
import {
  UserCredentialVaultService,
  RUNTIME_SYSTEM_ACTOR_ID,
} from '../../../../src/domain/security/vault/UserCredentialVaultService.js';
import { InMemoryEncryptedStorage } from '../../../../src/domain/memory/infrastructure/persistence/InMemoryEncryptedStorage.js';
import { ZavorthTransactionApprovalLedgerService } from '../../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionApprovalLedgerService.js';

describe('VaultCredentialInjection - Opaque Credential Resolution & Dual-Key HITL', () => {
  let tempDir: string;
  let vaultPath: string;
  let ledgerPath: string;
  let vault: UserCredentialVaultService;
  let ledgerService: ZavorthTransactionApprovalLedgerService;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-vault-test-'));
    vaultPath = path.join(tempDir, 'vault.enc');
    ledgerPath = path.join(tempDir, 'test-ledger.jsonl');

    vault = new UserCredentialVaultService({
      storagePath: vaultPath,
      masterKey: 'test-master-sovereign-key-1234567890',
    });

    ledgerService = new ZavorthTransactionApprovalLedgerService({
      ledgerFile: ledgerPath,
      signingKey: 'test-signing-key-for-audit-ledger',
    });
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Best-effort cleanup
    }
  });

  it('resolves credentials as opaque references without leaking plaintext secret material', async () => {
    const rawApiKey = 'sk_live_inter_banking_ultra_secret_key_88492048';
    const secretRef = vault.store({
      kind: 'api_key',
      domain: 'inter.com.br',
      title: 'Banco Inter BaaS Production Key',
      key: rawApiKey,
    });

    const opaqueRef: OpaqueCredentialRef =
      await TransactionCredentialResolverService.resolveOpaqueCredential(
        secretRef.id,
        vault,
      );

    expect(opaqueRef.available).toBe(true);
    expect(opaqueRef.refId).toBe(secretRef.id);
    expect(opaqueRef.opaqueUri).toBe(`vault://credentials/${secretRef.id}`);
    expect(opaqueRef.kind).toBe('api_key');
    expect(opaqueRef.domain).toBe('inter.com.br');
    expect(opaqueRef.storageBackend).toBe('vault');

    // Strict zero-leakage invariant:
    const serialized = JSON.stringify(opaqueRef);
    expect(serialized).not.toContain(rawApiKey);
    expect(opaqueRef.maskedValue).not.toContain(rawApiKey);
  });

  it('resolves opaque references from encrypted knowledge storage', async () => {
    const encryptedStorage = new InMemoryEncryptedStorage();
    await encryptedStorage.initialize();

    await encryptedStorage.write([
      {
        id: 'cred:state_tax_portal',
        title: 'state_tax_portal',
        content: 'ENCRYPTED_STATE_TOKEN_VALUE',
        source: 'operator_vault',
        tags: ['gov', 'credential'],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ]);

    const opaqueRef =
      await TransactionCredentialResolverService.resolveOpaqueCredential(
        'state_tax_portal',
        vault,
        encryptedStorage,
      );

    expect(opaqueRef.available).toBe(true);
    expect(opaqueRef.storageBackend).toBe('sqlite_encrypted');
    expect(opaqueRef.opaqueUri).toBe('sqlite-enc://credentials/state_tax_portal');
    expect(JSON.stringify(opaqueRef)).not.toContain('ENCRYPTED_STATE_TOKEN_VALUE');
  });

  it('executes in isolated in-memory sandbox and immediately scrubs the secret', async () => {
    const rawSecret = 'disposable_stripe_issuance_key_994182';
    const secretRef = vault.store({
      kind: 'api_key',
      domain: 'stripe.com',
      title: 'Stripe Issuance Key',
      key: rawSecret,
    });

    let executedInsideSandbox = false;
    let interceptedSecretLength = 0;

    const result = await TransactionCredentialResolverService.executeWithOpaqueSecret(
      secretRef.id,
      RUNTIME_SYSTEM_ACTOR_ID,
      async (secret) => {
        executedInsideSandbox = true;
        interceptedSecretLength = secret.length;
        expect(secret).toBe(rawSecret);
        return { success: true, processedBytes: secret.length };
      },
      vault,
    );

    expect(executedInsideSandbox).toBe(true);
    expect(interceptedSecretLength).toBe(rawSecret.length);
    expect(result.success).toBe(true);
    expect(JSON.stringify(result)).not.toContain(rawSecret);
  });

  it('generates a strictly guarded Dual-Key HITL Action Card with zero plaintext secrets', async () => {
    const rawKey = 'sk_live_critical_treasury_key_112233';
    const secretRef = vault.store({
      kind: 'api_key',
      domain: 'treasury.gov.br',
      title: 'Treasury Federal Key',
      key: rawKey,
    });

    const opaqueRef = await TransactionCredentialResolverService.resolveOpaqueCredential(
      secretRef.id,
      vault,
    );

    const card = TransactionCredentialResolverService.createDualKeyActionCard({
      intentId: 'tx_gov_payment_981',
      title: 'Federal Tax Liquidation (DARF)',
      reason: 'Automated settlement of monthly federal tax slip',
      targetDomain: 'receita.fazenda.gov.br',
      opaqueRef,
      risk: 'high',
    });

    expect(card.id).toBe('card_tx_gov_payment_981');
    expect(card.status).toBe('pending');
    expect(card.risk).toBe('high');
    expect(card.tone).toBe('danger');
    expect(card.safety.rawSecretsSerialized).toBe(false);
    expect(card.actions).toHaveLength(2);
    expect(card.actions[0].kind).toBe('allow_once');
    expect(card.actions[1].kind).toBe('deny');

    const serializedCard = JSON.stringify(card);
    expect(serializedCard).not.toContain(rawKey);
  });

  it('settles approved dual-key transaction with signed immutable ledger entry', () => {
    const preview = ledgerService.buildPreviewFromText({
      text: 'Pay federal invoice of BRL 2,500.00 for Receita Federal',
      actionKind: 'payment-submit',
      kind: 'transfer',
      targetKind: 'merchant',
      channel: 'desktop-action-plane',
    });

    const entry = TransactionCredentialResolverService.settleDualKeyExecution({
      intentId: 'tx_gov_payment_981',
      approvedBy: 'chief-compliance-officer@zavorth.internal',
      userSignature: 'sig_rsa_4096_pkcs1_v1_5_valid_human_signature_proof',
      preview,
      ledgerService,
    });

    expect(entry.id).toBeTruthy();
    expect(entry.decision).toBe('approved');
    expect(entry.actor).toBe('owner');
    expect(entry.signature).toBeTruthy();
    expect(entry.reason).toContain('Dual-Key Human-In-The-Loop approval confirmed');

    // Confirm entry was durably written to ledger file
    const records = ledgerService.readLedger();
    expect(records.length).toBeGreaterThanOrEqual(1);
    expect(records.some((r) => r.id === entry.id)).toBe(true);
  });
});
