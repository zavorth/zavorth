import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import type { Page } from 'playwright-core';
import { SiteSignInService } from '../../../../src/domain/security/vault/SiteSignInService.js';
import { UserCredentialVaultService } from '../../../../src/domain/security/vault/UserCredentialVaultService.js';
import { VaultAuditReceiptService } from '../../../../src/domain/security/vault/VaultAuditReceiptService.js';
import type { PlaywrightActionTool, BrowserSessionState } from '../../../../src/domain/ecosystem/tool-runtime/tools/browser/PlaywrightActionTool.js';

describe('SiteSignInService', () => {
  let tempDir: string;
  let vaultPath: string;
  let receiptsDir: string;
  let vault: UserCredentialVaultService;
  let receiptService: VaultAuditReceiptService;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-signin-test-'));
    vaultPath = path.join(tempDir, 'vault.enc');
    receiptsDir = path.join(tempDir, 'receipts');

    receiptService = new VaultAuditReceiptService({ storageDir: receiptsDir });
    vault = new UserCredentialVaultService({
      storagePath: vaultPath,
      receiptService,
    });
    vault.unlock('master-key-xyz');
  });

  afterEach(() => {
    vault.lock();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  function createMockPage(elementsFound: string[] = []): { page: Page; filledValues: Record<string, string>; clickedSelectors: string[] } {
    const filledValues: Record<string, string> = {};
    const clickedSelectors: string[] = [];

    const page = {
      goto: jest.fn(async () => null),
      $: jest.fn(async (selector: string) => {
        if (elementsFound.includes(selector)) {
          return {
            isVisible: jest.fn(async () => true),
          };
        }
        return null;
      }),
      fill: jest.fn(async (selector: string, value: string) => {
        filledValues[selector] = value;
      }),
      click: jest.fn(async (selector: string) => {
        clickedSelectors.push(selector);
      }),
      press: jest.fn(async () => null),
      waitForTimeout: jest.fn(async () => null),
      url: jest.fn(() => 'https://auth.example.com/dashboard'),
      title: jest.fn(async () => 'Dashboard - Example'),
      screenshot: jest.fn(async () => Buffer.from('fake-screenshot-data')),
    } as unknown as Page;

    return { page, filledValues, clickedSelectors };
  }

  it('fails cleanly if vault is locked', async () => {
    vault.lock();
    const service = new SiteSignInService(vault, receiptService);

    const result = await service.signIn({
      domain: 'example.com',
      secretRefId: 'non-existent',
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain('Credential vault is locked');
  });

  it('fails if credential kind is not login', async () => {
    const apiKeyRef = vault.store({
      domain: 'api.example.com',
      kind: 'api_key',
      key: 'sk-12345',
    });

    const service = new SiteSignInService(vault, receiptService);
    const result = await service.signIn({
      domain: 'api.example.com',
      secretRefId: apiKeyRef.id,
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("requires kind 'login'");
  });

  it('performs automated sign-in directly into DOM without exposing password in output', async () => {
    const secretRef = vault.store({
      domain: 'example.com',
      kind: 'login',
      username: 'testuser@example.com',
      password: 'super-confidential-password-999',
    });

    const { page, filledValues, clickedSelectors } = createMockPage([
      'input[name="username"]',
      'input[name="password"]',
      'button[type="submit"]',
    ]);

    const mockPlaywrightTool = {
      getSession: jest.fn(async () => ({ page } as unknown as BrowserSessionState)),
    } as unknown as PlaywrightActionTool;

    const service = new SiteSignInService(vault, receiptService, mockPlaywrightTool);

    const result = await service.signIn({
      domain: 'example.com',
      secretRefId: secretRef.id,
    });

    expect(result.success).toBe(true);
    expect(result.domain).toBe('example.com');
    expect(result.secretRefId).toBe(secretRef.id);
    expect(result.currentUrl).toBe('https://auth.example.com/dashboard');
    expect(result.pageTitle).toBe('Dashboard - Example');
    expect(result.auditReceiptId).toMatch(/^vault-receipt-/);
    expect(result.has2FaTriggered).toBe(false);

    // Verify DOM inputs were filled correctly
    expect(filledValues['input[name="username"]']).toBe('testuser@example.com');
    expect(filledValues['input[name="password"]']).toBe('super-confidential-password-999');
    expect(clickedSelectors).toContain('button[type="submit"]');

    // Strict Secrecy Validation: result must never include raw password
    expect(JSON.stringify(result)).not.toContain('super-confidential-password-999');
  });

  it('detects 2FA TOTP input challenge, generates code, and injects into DOM', async () => {
    const secretRef = vault.store({
      domain: 'secure-portal.com',
      kind: 'login',
      username: 'security-officer',
      password: 'mypassword',
      totpSecret: 'JBSWY3DPEHPK3PXP',
    });

    const { page, filledValues, clickedSelectors } = createMockPage([
      'input[name="username"]',
      'input[name="password"]',
      'button[type="submit"]',
      'input[autocomplete="one-time-code"]',
    ]);

    const mockPlaywrightTool = {
      getSession: jest.fn(async () => ({ page } as unknown as BrowserSessionState)),
    } as unknown as PlaywrightActionTool;

    const service = new SiteSignInService(vault, receiptService, mockPlaywrightTool);

    const result = await service.signIn({
      domain: 'secure-portal.com',
      secretRefId: secretRef.id,
    });

    expect(result.success).toBe(true);
    expect(result.has2FaTriggered).toBe(true);

    // Verify TOTP code was generated and injected into 2FA input
    const injectedTotp = filledValues['input[autocomplete="one-time-code"]'];
    expect(injectedTotp).toMatch(/^\d{6}$/);

    // Audit receipt recorded action
    const receiptsRaw = fs.readFileSync(receiptService.getReceiptsPath(), 'utf8');
    const receipts = JSON.parse(receiptsRaw);
    const lastReceipt = receipts[receipts.length - 1];
    expect(lastReceipt.action).toBe('sign_in');
    expect(lastReceipt.status).toBe('success');
    expect(lastReceipt.summary).toContain('with TOTP 2FA');
  });
});
