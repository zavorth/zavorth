import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { SiteSignInTool } from '../../../../src/domain/ecosystem/tools/SiteSignInTool.js';
import {
  SiteSignInService,
  type SiteSignInOptions,
  type SiteSignInResult,
} from '../../../../src/domain/security/vault/SiteSignInService.js';
import { UserCredentialVaultService } from '../../../../src/domain/security/vault/UserCredentialVaultService.js';

describe('SiteSignInTool', () => {
  let tempDir: string;
  let vaultPath: string;
  let vault: UserCredentialVaultService;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-tool-signin-'));
    vaultPath = path.join(tempDir, 'vault.enc');
    vault = new UserCredentialVaultService({ storagePath: vaultPath });
    vault.unlock('test-master-key');
  });

  afterEach(() => {
    vault.lock();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  function createMockSignInService() {
    const signIn = jest.fn(async (_options: SiteSignInOptions): Promise<SiteSignInResult> => ({
      success: true,
      domain: 'app.cloud.io',
      secretRefId: 'cred-999',
      auditReceiptId: 'vault-receipt-12345',
      currentUrl: 'https://app.cloud.io/home',
      pageTitle: 'App Dashboard',
      has2FaTriggered: false,
      screenshotBase64: 'fake-png-base64',
    }));
    const service = { signIn } as unknown as SiteSignInService;
    return { service, signIn };
  }

  it('validates required parameters', async () => {
    const tool = new SiteSignInTool();

    const res1 = await tool.execute({ domain: '', secretRefId: '123' });
    expect(res1.success).toBe(false);
    expect(res1.error).toContain('Target domain is required');

    const res2 = await tool.execute({ domain: 'example.com', secretRefId: '' });
    expect(res2.success).toBe(false);
    expect(res2.error).toContain('Opaque secretRefId is required');
  });

  it('delegates to SiteSignInService and formats tool output', async () => {
    const mockSignInService = {
      signIn: jest.fn(async () => ({
        success: true,
        domain: 'app.cloud.io',
        secretRefId: 'cred-999',
        auditReceiptId: 'vault-receipt-12345',
        currentUrl: 'https://app.cloud.io/home',
        pageTitle: 'App Dashboard',
        has2FaTriggered: true,
        screenshotBase64: 'fake-png-base64',
      })),
    } as unknown as SiteSignInService;

    const tool = new SiteSignInTool(mockSignInService);

    const result = await tool.execute({
      domain: 'app.cloud.io',
      secretRefId: 'cred-999',
    });

    expect(result.success).toBe(true);
    expect(result.message).toContain("Successfully signed in to domain 'app.cloud.io'");
    const data = result.data as { domain: string; secretRefId: string; has2FaTriggered: boolean; base64: string };
    expect(data.domain).toBe('app.cloud.io');
    expect(data.secretRefId).toBe('cred-999');
    expect(data.has2FaTriggered).toBe(true);
    expect(data.base64).toBe('fake-png-base64');
  });

  it('sources the actor from the trusted execution context and ignores a spoofed args-level actorId', async () => {
    const { service, signIn } = createMockSignInService();
    const tool = new SiteSignInTool(service);

    const result = await tool.execute(
      {
        domain: 'app.cloud.io',
        secretRefId: 'cred-999',
        actorId: 'agent-spoof', // args-level actorId is no longer an identity source
      },
      { actorId: 'agent-real' },
    );

    expect(result.success).toBe(true);
    expect(signIn).toHaveBeenCalledTimes(1);
    const options = signIn.mock.calls[0][0];
    expect(options.actorId).toBe('agent-real');
  });

  it('falls back to the constructor-level actor when no execution-context actor is present', async () => {
    const { service, signIn } = createMockSignInService();
    const tool = new SiteSignInTool(service, 'agent-scoped');

    await tool.execute(
      {
        domain: 'app.cloud.io',
        secretRefId: 'cred-999',
        actorId: 'agent-spoof',
      },
      { actorId: null },
    );

    const options = signIn.mock.calls[0][0];
    expect(options.actorId).toBe('agent-scoped');
  });

  it('passes no actorId on the operator path (no context actor, no constructor actor)', async () => {
    const { service, signIn } = createMockSignInService();
    const tool = new SiteSignInTool(service);

    await tool.execute({ domain: 'app.cloud.io', secretRefId: 'cred-999', actorId: 'agent-spoof' });

    const options = signIn.mock.calls[0][0];
    expect(options.actorId).toBeUndefined();
  });
});
