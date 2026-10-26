import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { AgentCredentialGrantService } from '../../../src/application/external-agents/AgentCredentialGrantService.js';
import { isGrantActive } from '../../../src/domain/ecosystem/domain/external-agents/AgentCredentialGrant.js';

describe('AgentCredentialGrantService (PLANO-5 L5 / U5)', () => {
  let tempDir: string;
  let vaultDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-grant-test-'));
    vaultDir = path.join(tempDir, 'vaults');
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Best effort cleanup
    }
  });

  it('issues an active scoped grant with AES-256-GCM encrypted persistence when approved', async () => {
    const service = new AgentCredentialGrantService({
      vaultBaseDir: vaultDir,
      masterKey: 'test-master-key-32-chars-long-abcde',
    });

    const grant = await service.issueGrant({
      profileId: 'claude-engineer',
      providerId: 'anthropic',
      rawSecret: 'sk-ant-api03-live-secret-key-12345',
      scope: 'llm_inference',
      spendCeilingUsdPerDay: 5.0,
      approvalGranted: true,
    });

    expect(grant.status).toBe('active');
    expect(grant.profileId).toBe('claude-engineer');
    expect(grant.providerEnvName).toBe('ANTHROPIC_API_KEY');
    expect(grant.ephemeralToken).toMatch(/^zav_grant_[0-9a-f]{48}$/);
    expect(isGrantActive(grant)).toBe(true);

    // Verify encrypted file exists on disk
    const vaultFilePath = path.join(vaultDir, 'claude-engineer', 'vault.enc');
    expect(fs.existsSync(vaultFilePath)).toBe(true);

    const rawFileContent = fs.readFileSync(vaultFilePath, 'utf8');
    expect(rawFileContent).not.toContain('sk-ant-api03-live-secret-key-12345');
    expect(rawFileContent).toContain('ciphertextHex');
    expect(rawFileContent).toContain('authTagHex');
    expect(rawFileContent).toContain('saltHex');

    // Verify internal token lookup can retrieve the decrypted secret
    const decryptedSecret = service.getDecryptedSecretForToken(grant.ephemeralToken);
    expect(decryptedSecret).toBe('sk-ant-api03-live-secret-key-12345');
  });

  it('blocks grant issuance when approval is denied or missing', async () => {
    const service = new AgentCredentialGrantService({
      vaultBaseDir: vaultDir,
      masterKey: 'test-master-key-32-chars-long-abcde',
    });

    await expect(
      service.issueGrant({
        profileId: 'untrusted-agent',
        providerId: 'openai',
        rawSecret: 'sk-proj-raw-secret',
        actorKind: 'peer-agent',
        approvalGranted: false,
      }),
    ).rejects.toThrow(/Permission denied: Credential grant requires owner approval/);
  });

  it('revokes an individual grant and purges ephemeral token and in-memory secret', async () => {
    const service = new AgentCredentialGrantService({
      vaultBaseDir: vaultDir,
      masterKey: 'test-master-key-32-chars-long-abcde',
    });

    const grant = await service.issueGrant({
      profileId: 'research-agent',
      providerId: 'openai',
      rawSecret: 'sk-secret-to-revoke',
      approvalGranted: true,
    });

    expect(service.getDecryptedSecretForToken(grant.ephemeralToken)).toBe('sk-secret-to-revoke');

    const revoked = service.revokeGrant(grant.id, 'User clicked killswitch');
    expect(revoked).toBe(true);

    const fetched = service.getGrant(grant.id);
    expect(fetched?.status).toBe('revoked');
    expect(fetched?.revocationReason).toBe('User clicked killswitch');

    // Token must no longer resolve secret
    expect(service.getDecryptedSecretForToken(grant.ephemeralToken)).toBeNull();
  });

  it('revokes all grants for a profile on profile killswitch', async () => {
    const service = new AgentCredentialGrantService({
      vaultBaseDir: vaultDir,
      masterKey: 'test-master-key-32-chars-long-abcde',
    });

    await service.issueGrant({
      profileId: 'multi-profile',
      providerId: 'openai',
      rawSecret: 'key-1',
      approvalGranted: true,
    });
    await service.issueGrant({
      profileId: 'multi-profile',
      providerId: 'anthropic',
      rawSecret: 'key-2',
      approvalGranted: true,
    });

    const revokedCount = service.revokeAllForProfile('multi-profile', 'Agent compromised');
    expect(revokedCount).toBe(2);

    const grants = service.listGrants('multi-profile');
    expect(grants.every((g) => g.status === 'revoked')).toBe(true);
  });

  it('enforces spend ceiling and expires grant when daily ceiling is exceeded', async () => {
    const service = new AgentCredentialGrantService({
      vaultBaseDir: vaultDir,
      masterKey: 'test-master-key-32-chars-long-abcde',
    });

    const grant = await service.issueGrant({
      profileId: 'budget-agent',
      providerId: 'openai',
      rawSecret: 'sk-budget-key',
      spendCeilingUsdPerDay: 2.5,
      approvalGranted: true,
    });

    // Record spend within budget
    const step1 = service.recordSpend(grant.id, 1.5);
    expect(step1.ceilingExceeded).toBe(false);
    expect(step1.grant.status).toBe('active');
    expect(step1.grant.spendUsedUsdToday).toBe(1.5);

    // Record spend that breaches the daily ceiling
    const step2 = service.recordSpend(grant.id, 1.2);
    expect(step2.ceilingExceeded).toBe(true);
    expect(step2.grant.status).toBe('expired');
    expect(step2.grant.revocationReason).toContain('Daily spend ceiling exceeded');

    // Ephemeral token immediately fails to resolve secret
    expect(service.getDecryptedSecretForToken(grant.ephemeralToken)).toBeNull();
  });

  it('restores persisted vault state across service re-instantiation', async () => {
    const masterKey = 'consistent-master-key-32-chars-123';
    const initialService = new AgentCredentialGrantService({
      vaultBaseDir: vaultDir,
      masterKey,
    });

    const grant = await initialService.issueGrant({
      profileId: 'persisted-agent',
      providerId: 'gemini',
      rawSecret: 'AIzaSy-live-gemini-key',
      approvalGranted: true,
    });

    // Create a fresh service instance with the same storage and master key
    const reloadedService = new AgentCredentialGrantService({
      vaultBaseDir: vaultDir,
      masterKey,
    });

    const reloadedGrant = reloadedService.getGrant(grant.id);
    expect(reloadedGrant).toBeDefined();
    expect(reloadedGrant?.status).toBe('active');
    expect(reloadedGrant?.providerEnvName).toBe('GEMINI_API_KEY');

    // Secret must be decryptable by reloaded service
    const decrypted = reloadedService.getDecryptedSecretForToken(grant.ephemeralToken);
    expect(decrypted).toBe('AIzaSy-live-gemini-key');
  });
});
