import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { UserCredentialVaultService } from '../../../../src/domain/security/vault/UserCredentialVaultService.js';
import { SensitiveInputVaultBridge } from '../../../../src/domain/surface/sensitive/SensitiveInputVaultBridge.js';
import { renderSurfaceBlock } from '../../../../src/domain/surface/application/surface-response/SurfaceResponseUtils.js';

describe('SensitiveInputVaultLeakAudit', () => {
  let tmpDir: string;
  let vaultPath: string;
  let vault: UserCredentialVaultService;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-vault-leak-audit-'));
    vaultPath = path.join(tmpDir, 'credentials.vault.enc');
    vault = new UserCredentialVaultService({ storagePath: vaultPath });
    vault.unlock('audit-master-passphrase-2026!');
  });

  afterEach(() => {
    try {
      if (vault.isUnlocked()) {
        vault.lock();
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Cleanup best effort
    }
  });

  it('converts raw sensitive submission into vault ExternalAgentSecretRef without leakage', () => {
    const rawSecretValue = 'sk-live-super-secret-production-token-987654321';
    const protectedInput = SensitiveInputVaultBridge.protectSubmission(
      {
        fieldId: 'apiKey',
        value: rawSecretValue,
        label: 'Production API Key',
        domain: 'api.openai.com',
      },
      vault,
    );

    expect(protectedInput.fieldId).toBe('apiKey');
    expect(protectedInput.maskedToken).toMatch(/^\[SECRET_REF:cred-/);
    expect(protectedInput.secretRef.nativeContract).toBe('ExternalAgentSecretRef/v1');
    expect(protectedInput.secretRef.requiresDoubleConfirmation).toBe(true);

    // Verify raw secret does NOT exist in the secretRef object
    const serializedRef = JSON.stringify(protectedInput.secretRef);
    expect(serializedRef).not.toContain(rawSecretValue);

    // Verify raw secret does NOT exist in the protectedInput object
    const serializedProtected = JSON.stringify(protectedInput);
    expect(serializedProtected).not.toContain(rawSecretValue);

    // Verify vault persistence contains ciphertext only (AES-256-GCM)
    const vaultFileContent = fs.readFileSync(vaultPath, 'utf8');
    expect(vaultFileContent).not.toContain(rawSecretValue);
    expect(vaultFileContent).toContain('"ciphertext"');
    expect(vaultFileContent).toContain('"iv"');
    expect(vaultFileContent).toContain('"tag"');
  });

  it('ensures sensitive-input surface block strictly degrades to [VAULT_PROTECTED]', () => {
    const blockLines = renderSurfaceBlock({
      kind: 'sensitive-input',
      fieldId: 'cardCvv',
      label: 'Security Code CVV',
    });

    const rendered = blockLines.join('\n');
    expect(rendered).toContain('[sensitive-input] Security Code CVV: [VAULT_PROTECTED]');
    expect(rendered).not.toContain('undefined');
    expect(rendered).not.toContain('null');
  });

  it('redacts sensitive values from trace strings', () => {
    const raw = 'Authorization: Bearer sk-live-secret-12345 in flight';
    const redacted = SensitiveInputVaultBridge.redactString(raw, 'sk-live-secret-12345');
    expect(redacted).toBe('Authorization: Bearer [redacted-secret] in flight');
  });
});
