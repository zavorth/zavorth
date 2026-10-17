import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { EncryptedCardRedactionInterceptor } from '../../../src/domain/governance/infrastructure/transaction/proxy/EncryptedCardRedactionInterceptor.js';
import { EncryptedCardProxyService } from '../../../src/domain/governance/infrastructure/transaction/proxy/EncryptedCardProxyService.js';
import { UserCredentialVaultService } from '../../../src/domain/security/vault/UserCredentialVaultService.js';

describe('EncryptedCardRedaction & EncryptedCardProxyService', () => {
  describe('EncryptedCardRedactionInterceptor', () => {
    it('masks raw and formatted PAN numbers leaving only last 4 digits', () => {
      expect(EncryptedCardRedactionInterceptor.maskPan('4532123456789012')).toBe('************9012');
      expect(EncryptedCardRedactionInterceptor.maskPan('1234')).toBe('****');

      const text = 'Charging credit card 4532123456789012 for order #999';
      const redacted = EncryptedCardRedactionInterceptor.redactString(text);
      expect(redacted).toContain('************9012');
      expect(redacted).not.toContain('4532123456789012');
    });

    it('redacts formatted PANs with hyphens and spaces', () => {
      const textHyphens = 'Card 4532-1234-5678-9012 was charged';
      const redactedHyphens = EncryptedCardRedactionInterceptor.redactString(textHyphens);
      expect(redactedHyphens).toContain('************9012');
      expect(redactedHyphens).not.toContain('4532-1234');

      const textSpaces = 'Card 4532 1234 5678 9012 was charged';
      const redactedSpaces = EncryptedCardRedactionInterceptor.redactString(textSpaces);
      expect(redactedSpaces).toContain('************9012');
      expect(redactedSpaces).not.toContain('4532 1234');
    });

    it('redacts CVV / CVC and expiration date key-values in strings', () => {
      const sensitiveText = 'Submitting payment with cvv: 888 and exp_year: 2028';
      const redacted = EncryptedCardRedactionInterceptor.redactString(sensitiveText);

      expect(redacted).toContain('[REDACTED_CVV]');
      expect(redacted).not.toContain('888');
      expect(redacted).toContain('[REDACTED_EXPIRY]');
      expect(redacted).not.toContain('2028');
    });

    it('redacts console log arrays', () => {
      const logs = [
        '[BrowserAutomation] Navigating to https://checkout.example.com',
        '[BrowserAutomation] Filling input #cc-number with 4532123456789012',
        '[BrowserAutomation] Filling input #cvv with cvv: 321',
      ];

      const cleaned = EncryptedCardRedactionInterceptor.redactConsoleLogs(logs);

      expect(cleaned[0]).toBe(logs[0]);
      expect(cleaned[1]).toContain('************9012');
      expect(cleaned[1]).not.toContain('4532123456789012');
      expect(cleaned[2]).toContain('[REDACTED_CVV]');
      expect(cleaned[2]).not.toContain('321');
    });

    it('redacts network dumps including sensitive headers and request/response bodies', () => {
      const networkDump = {
        url: 'https://api.stripe.com/v1/tokens?pan=4532123456789012',
        method: 'POST',
        requestHeaders: {
          Authorization: 'Bearer sk_live_secret12345',
          Cookie: 'session=xyz',
          'Content-Type': 'application/json',
        },
        requestBody: JSON.stringify({
          card: {
            pan: '4532123456789012',
            cvv: '999',
          },
        }),
        responseHeaders: {
          'Set-Cookie': 'secret_cookie=abc',
        },
        responseBody: '{"status":"ok","pan":"4532123456789012"}',
      };

      const redacted = EncryptedCardRedactionInterceptor.redactNetworkDump(networkDump);

      expect(redacted.url).toContain('************9012');
      expect(redacted.requestHeaders?.Authorization).toBe('[REDACTED_HEADER]');
      expect(redacted.requestHeaders?.Cookie).toBe('[REDACTED_HEADER]');
      expect(redacted.requestHeaders?.['Content-Type']).toBe('application/json');
      expect(redacted.requestBody).not.toContain('4532123456789012');
      expect(redacted.requestBody).not.toContain('999');
      expect(redacted.responseHeaders?.['Set-Cookie']).toBe('[REDACTED_HEADER]');
      expect(redacted.responseBody).not.toContain('4532123456789012');
    });

    it('redacts automation debug artifacts (form fields, captions, and metadata)', () => {
      const artifact = {
        scenarioName: 'e-commerce-checkout',
        debugCaptions: ['Error on submitting PAN 4532123456789012 with cvv: 123'],
        formFieldValues: {
          cardNumber: '4532123456789012',
          cvv: '123',
          cardholder: 'Ada Lovelace',
        },
        metadata: {
          capturedPan: '4532123456789012',
          safeField: 'checkout-v2',
        },
      };

      const cleaned = EncryptedCardRedactionInterceptor.redactAutomationArtifact(artifact);

      expect(cleaned.debugCaptions?.[0]).toContain('************9012');
      expect(cleaned.debugCaptions?.[0]).toContain('[REDACTED_CVV]');
      expect(cleaned.formFieldValues?.cardNumber).toBe('************9012');
      expect(cleaned.formFieldValues?.cvv).toBe('[REDACTED]');
      expect(cleaned.formFieldValues?.cardholder).toBe('Ada Lovelace');
      expect((cleaned.metadata as Record<string, unknown>)?.capturedPan).toContain('************9012');
      expect((cleaned.metadata as Record<string, unknown>)?.safeField).toBe('checkout-v2');
    });
  });

  describe('EncryptedCardProxyService with UserCredentialVaultService AES-256-GCM', () => {
    let tempVaultDir: string;
    let vaultPath: string;
    let vaultService: UserCredentialVaultService;
    let proxyService: EncryptedCardProxyService;
    const masterKey = 'test-master-key-secure-12345678';

    beforeEach(() => {
      tempVaultDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-vault-test-'));
      vaultPath = path.join(tempVaultDir, 'vault.enc');
      vaultService = new UserCredentialVaultService({
        storagePath: vaultPath,
        masterKey,
      });
      proxyService = new EncryptedCardProxyService(vaultService);
    });

    afterEach(() => {
      try {
        fs.rmSync(tempVaultDir, { recursive: true, force: true });
      } catch {
        // cleanup ignore
      }
    });

    it('stores a card credential into AES-256-GCM vault with requiresDoubleConfirmation', () => {
      const secretRef = proxyService.storeCardCredential({
        domain: 'aws.amazon.com',
        cardNumber: '4532123456789012',
        expMonth: '10',
        expYear: '2028',
        cvv: '456',
        cardholderName: 'Zavorth Operator',
      });

      expect(secretRef.id).toBeDefined();
      expect(secretRef.domain).toBe('aws.amazon.com');
      expect(secretRef.requiresDoubleConfirmation).toBe(true);

      // Verify file on disk is encrypted AES-256-GCM
      const diskContent = fs.readFileSync(vaultPath, 'utf8');
      const payload = JSON.parse(diskContent) as { salt: string; iv: string; tag: string; ciphertext: string };
      expect(payload.salt).toBeDefined();
      expect(payload.iv).toBeDefined();
      expect(payload.tag).toBeDefined();
      expect(payload.ciphertext).toBeDefined();
      // Ensure plaintext card number is NEVER written to disk
      expect(diskContent).not.toContain('4532123456789012');
    });

    it('denies resolution without operator double confirmation', async () => {
      const secretRef = proxyService.storeCardCredential({
        domain: 'gcp.google.com',
        cardNumber: '4111222233334444',
        expMonth: '12',
        expYear: '2029',
        cvv: '789',
      });

      const execResult = await proxyService.executeWithRedactedProxy({
        secretRefId: secretRef.id,
        domain: 'gcp.google.com',
        doubleConfirmationConfirmed: false, // operator did not confirm
        runAutomation: async () => 'should not run',
      });

      expect(execResult.success).toBe(false);
      expect(execResult.error).toContain('AccessDenied');
      expect(execResult.error).toContain('requires explicit operator double-confirmation');
    });

    it('executes automation safely and redacts all console and network logs', async () => {
      const secretRef = proxyService.storeCardCredential({
        domain: 'digitalocean.com',
        cardNumber: '4532123456789012',
        expMonth: '05',
        expYear: '2027',
        cvv: '123',
      });

      const execResult = await proxyService.executeWithRedactedProxy({
        secretRefId: secretRef.id,
        domain: 'digitalocean.com',
        doubleConfirmationConfirmed: true,
        consoleLogs: [
          'Browser launched',
          'Filled card 4532123456789012 into checkout field',
          'CVV field filled with cvv: 123',
        ],
        networkDumps: [
          {
            url: 'https://cloud.digitalocean.com/billing?pan=4532123456789012',
            requestBody: '{"cvv": "123"}',
          },
        ],
        runAutomation: async (card) => {
          expect(card.cardNumber).toBe('4532123456789012');
          expect(card.cvv).toBe('123');
          return { orderId: 'ord-888', billedAmount: 75 };
        },
      });

      expect(execResult.success).toBe(true);
      expect(execResult.maskedCardNumber).toBe('************9012');
      expect(execResult.result).toEqual({ orderId: 'ord-888', billedAmount: 75 });
      expect(execResult.auditHash).toMatch(/^[a-f0-9]{64}$/);

      // Verify that all artifacts returned are scrubbed of raw PAN and CVV
      const logs = execResult.redactedArtifacts.consoleLogs!;
      expect(logs[1]).toContain('************9012');
      expect(logs[1]).not.toContain('4532123456789012');
      expect(logs[2]).toContain('[REDACTED_CVV]');
      expect(logs[2]).not.toContain('123');

      const dumps = execResult.redactedArtifacts.networkDumps!;
      expect(dumps[0].url).toContain('************9012');
      expect(dumps[0].requestBody).toContain('[REDACTED_CVV]');
      expect(dumps[0].requestBody).not.toContain('123');
    });

    it('redacts error messages if checkout automation fails with card details in exception', async () => {
      const secretRef = proxyService.storeCardCredential({
        domain: 'linode.com',
        cardNumber: '4532123456789012',
        expMonth: '01',
        expYear: '2026',
        cvv: '999',
      });

      const execResult = await proxyService.executeWithRedactedProxy({
        secretRefId: secretRef.id,
        domain: 'linode.com',
        doubleConfirmationConfirmed: true,
        runAutomation: async (_card) => {
          throw new Error('Payment gateway rejected card 4532123456789012 with cvv: 999');
        },
      });

      expect(execResult.success).toBe(false);
      expect(execResult.error).toContain('************9012');
      expect(execResult.error).not.toContain('4532123456789012');
      expect(execResult.error).toContain('[REDACTED_CVV]');
      expect(execResult.error).not.toContain('999');
    });
  });
});
