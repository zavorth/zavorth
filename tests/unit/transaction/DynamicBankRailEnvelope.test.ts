import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

import {
  BankIntegrationManifestSchema,
  type BankIntegrationManifest,
} from '../../../src/domain/governance/infrastructure/transaction/dynamic/BankIntegrationManifestSchema.js';
import { DynamicBankRailEnvelope } from '../../../src/domain/governance/infrastructure/transaction/dynamic/DynamicBankRailEnvelope.js';
import { DynamicBankCatalogRegistry } from '../../../src/domain/governance/infrastructure/transaction/dynamic/DynamicBankCatalogRegistry.js';
import { ZavorthTransactionConnectorRegistryService } from '../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionConnectorRegistryService.js';
import { AgentContextTaintTracker } from '../../../src/domain/security/sentinel/AgentContextTaintTracker.js';
import type { ValueTransactionIntent } from '../../../src/contracts/transaction/ZavorthTransactionPlaneContract.js';

describe('DynamicBankRailEnvelope (Real HTTP & Rigorous Security Remediation)', () => {
  let taintTracker: AgentContextTaintTracker;
  let server: http.Server;
  let serverPort: number;
  let receivedRequests: Array<{ method?: string; url?: string; headers: http.IncomingHttpHeaders; body: string }>;
  const originalEnv = { ...process.env };

  beforeEach(async () => {
    taintTracker = new AgentContextTaintTracker();
    receivedRequests = [];

    // Spin up a real, ephemeral Node.js HTTP server on port 0
    server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        receivedRequests.push({
          method: req.method,
          url: req.url,
          headers: req.headers,
          body,
        });

        // 1. Mock OAuth 2.0 token endpoint
        if (req.url === '/oauth/v2/token' && req.method === 'POST') {
          const params = new URLSearchParams(body);
          if (
            params.get('grant_type') === 'client_credentials' &&
            params.get('client_id') === 'test-client-id-123' &&
            params.get('client_secret') === 'test-client-secret-456'
          ) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                access_token: 'live-generated-token-jwt-9988',
                token_type: 'Bearer',
                expires_in: 3600,
              }),
            );
            return;
          }
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'invalid_client' }));
          return;
        }

        // 2. Mock payment endpoint
        if (req.url === '/v1/pix/pay' && req.method === 'POST') {
          if (
            req.headers.authorization === 'Bearer live-generated-token-jwt-9988' ||
            req.headers['x-api-key'] === 'valid-api-key-5544'
          ) {
            try {
              const parsed = JSON.parse(body);
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(
                JSON.stringify({
                  endToEndId: `E99900011${Date.now()}12345678901`,
                  status: 'CONFIRMED',
                  fee: 0.35,
                  amount: parsed.amount,
                }),
              );
              return;
            } catch (err: unknown) {
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'Malformed JSON payload' }));
              return;
            }
          }
          res.writeHead(403, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'unauthorized_token' }));
          return;
        }

        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'not_found' }));
      });
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        serverPort = addr.port;
        resolve();
      });
    });
  });

  afterEach(async () => {
    process.env = { ...originalEnv };
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  describe('Real HTTP Server & OAuth 2.0 Flow', () => {
    it('executes real OAuth2 token exchange and dispatches payment over real HTTP socket', async () => {
      // Configure environment for test credentials
      process.env.TEST_MTLS_CERT = '-----BEGIN CERTIFICATE-----\nMIIB...fake...pem\n-----END CERTIFICATE-----';
      process.env.TEST_MTLS_KEY = '-----BEGIN PRIVATE KEY-----\nMIIE...fake...pem\n-----END PRIVATE KEY-----';
      process.env.TEST_CLIENT_ID = 'test-client-id-123';
      process.env.TEST_CLIENT_SECRET = 'test-client-secret-456';

      const manifest: BankIntegrationManifest = {
        id: 'real-bank-oauth',
        displayName: 'Real OAuth2 Bank',
        country: 'BR',
        baseUrl: `http://127.0.0.1:${serverPort}`,
        auth: {
          kind: 'mtls_oauth2',
          tokenEndpoint: `http://127.0.0.1:${serverPort}/oauth/v2/token`,
          certVaultRef: 'TEST_MTLS_CERT',
          keyVaultRef: 'TEST_MTLS_KEY',
          clientIdVaultRef: 'TEST_CLIENT_ID',
          clientSecretVaultRef: 'TEST_CLIENT_SECRET',
          scopes: ['pix.write'],
        },
        supportedRails: ['pix'],
        endpoints: {
          rehearse: {
            path: '/v1/pix/simulate',
            method: 'POST',
            responseExtractors: { transactionIdPath: 'id' },
          },
          execute: {
            path: '/v1/pix/pay',
            method: 'POST',
            bodyTemplate: '{"amount":{{amount}},"chave":"{{recipient}}","descricao":"{{description}}"}',
            responseExtractors: {
              transactionIdPath: 'endToEndId',
              feePath: 'fee',
              statusPath: 'status',
            },
          },
        },
        limits: {
          maxPerTransaction: 5000,
          currency: 'BRL',
        },
        timeoutMs: 5000,
      };

      const envelope = new DynamicBankRailEnvelope({
        manifest,
        taintTracker,
      });

      const actionResult = await envelope.executeAction({
        actionKind: 'payment-submit',
        amount: 250.00,
        currency: 'BRL',
        recipient: '52998224725',
        description: 'Payment over real HTTP socket',
      });

      expect(actionResult.success).toBe(true);
      expect(actionResult.transactionId).toMatch(/^E99900011/);
      expect(actionResult.realFee).toBe(0.35);
      expect(actionResult.receiptHash).toHaveLength(64);

      // Verify that the server physically received the 2 real HTTP requests
      expect(receivedRequests).toHaveLength(2);

      // Request 1: OAuth2 token exchange
      expect(receivedRequests[0].url).toBe('/oauth/v2/token');
      expect(receivedRequests[0].method).toBe('POST');
      expect(receivedRequests[0].body).toContain('grant_type=client_credentials');
      expect(receivedRequests[0].body).toContain('client_id=test-client-id-123');

      // Request 2: Payment execution with dynamic bearer token
      expect(receivedRequests[1].url).toBe('/v1/pix/pay');
      expect(receivedRequests[1].method).toBe('POST');
      expect(receivedRequests[1].headers.authorization).toBe('Bearer live-generated-token-jwt-9988');

      const parsedPaymentBody = JSON.parse(receivedRequests[1].body);
      expect(parsedPaymentBody.amount).toBe(250);
      expect(parsedPaymentBody.chave).toBe('52998224725');
      expect(parsedPaymentBody.descricao).toBe('Payment over real HTTP socket');
    });
  });

  describe('Strict Anti-Injection JSON Interpolation', () => {
    it('escapes quotes, backslashes and newlines cleanly without corrupting JSON', async () => {
      process.env.TEST_API_KEY = 'valid-api-key-5544';

      const manifest: BankIntegrationManifest = {
        id: 'real-bank-api-key',
        displayName: 'Real API Key Bank',
        country: 'BR',
        baseUrl: `http://127.0.0.1:${serverPort}`,
        auth: {
          kind: 'api_key',
          headerName: 'x-api-key',
          keyVaultRef: 'TEST_API_KEY',
        },
        supportedRails: ['pix'],
        endpoints: {
          rehearse: {
            path: '/v1/pix/simulate',
            method: 'POST',
            responseExtractors: { transactionIdPath: 'id' },
          },
          execute: {
            path: '/v1/pix/pay',
            method: 'POST',
            bodyTemplate: '{"amount":{{amount}},"chave":"{{recipient}}","descricao":"{{description}}"}',
            responseExtractors: {
              transactionIdPath: 'endToEndId',
            },
          },
        },
        limits: {
          maxPerTransaction: 5000,
          currency: 'BRL',
        },
        timeoutMs: 5000,
      };

      const envelope = new DynamicBankRailEnvelope({
        manifest,
        taintTracker,
      });

      // Malicious payload with injected quotes and control characters
      const dirtyDescription = 'Conta "especial", \n linha 2 \r\t e "aspas extras"';

      const actionResult = await envelope.executeAction({
        actionKind: 'payment-submit',
        amount: 80.00,
        currency: 'BRL',
        recipient: '52998224725',
        description: dirtyDescription,
      });

      expect(actionResult.success).toBe(true);

      // Verify that server received valid, parseable JSON containing exact characters
      const paymentReq = receivedRequests.find((r) => r.url === '/v1/pix/pay');
      expect(paymentReq).toBeDefined();

      const parsedBody = JSON.parse(paymentReq!.body);
      expect(parsedBody.descricao).toBe(dirtyDescription);
      expect(parsedBody.amount).toBe(80);
    });
  });

  describe('Fail-Closed On Missing Credentials (Zero Dummies)', () => {
    it('rejects execution immediately when API key is missing in vault and env', async () => {
      delete process.env.NON_EXISTENT_KEY;

      const manifest: BankIntegrationManifest = {
        id: 'missing-key-bank',
        displayName: 'Missing Key Bank',
        country: 'BR',
        baseUrl: `http://127.0.0.1:${serverPort}`,
        auth: {
          kind: 'api_key',
          headerName: 'x-api-key',
          keyVaultRef: 'NON_EXISTENT_KEY',
        },
        supportedRails: ['pix'],
        endpoints: {
          rehearse: {
            path: '/simulate',
            method: 'POST',
            responseExtractors: { transactionIdPath: 'id' },
          },
          execute: {
            path: '/pay',
            method: 'POST',
            responseExtractors: { transactionIdPath: 'id' },
          },
        },
        limits: {
          maxPerTransaction: 1000,
          currency: 'BRL',
        },
        timeoutMs: 2000,
      };

      const envelope = new DynamicBankRailEnvelope({
        manifest,
        taintTracker,
      });

      const actionResult = await envelope.executeAction({
        actionKind: 'payment-submit',
        amount: 50.00,
        currency: 'BRL',
        recipient: '52998224725',
      });

      expect(actionResult.success).toBe(false);
      expect(actionResult.error).toContain("Credential not found: API key missing for vault ref 'NON_EXISTENT_KEY'");
      expect(receivedRequests).toHaveLength(0); // Zero network call attempted
    });

    it('rejects execution immediately when mTLS certificates are missing', async () => {
      delete process.env.MISSING_CERT;
      delete process.env.MISSING_KEY;

      const manifest: BankIntegrationManifest = {
        id: 'missing-mtls-bank',
        displayName: 'Missing mTLS Bank',
        country: 'BR',
        baseUrl: `http://127.0.0.1:${serverPort}`,
        auth: {
          kind: 'mtls_oauth2',
          tokenEndpoint: `http://127.0.0.1:${serverPort}/oauth/v2/token`,
          certVaultRef: 'MISSING_CERT',
          keyVaultRef: 'MISSING_KEY',
          clientIdVaultRef: 'CLIENT_ID',
          clientSecretVaultRef: 'CLIENT_SECRET',
        },
        supportedRails: ['pix'],
        endpoints: {
          rehearse: {
            path: '/simulate',
            method: 'POST',
            responseExtractors: { transactionIdPath: 'id' },
          },
          execute: {
            path: '/pay',
            method: 'POST',
            responseExtractors: { transactionIdPath: 'id' },
          },
        },
        limits: {
          maxPerTransaction: 1000,
          currency: 'BRL',
        },
        timeoutMs: 2000,
      };

      const envelope = new DynamicBankRailEnvelope({
        manifest,
        taintTracker,
      });

      const actionResult = await envelope.executeAction({
        actionKind: 'payment-submit',
        amount: 50.00,
        currency: 'BRL',
        recipient: '52998224725',
      });

      expect(actionResult.success).toBe(false);
      expect(actionResult.error).toContain("Credential not found: mTLS certificate or key missing for 'MISSING_CERT' / 'MISSING_KEY'");
      expect(receivedRequests).toHaveLength(0);
    });
  });

  describe('Runtime Wire-Up via ZavorthTransactionConnectorRegistryService', () => {
    it('automatically registers and mounts canonical bank manifests into the value rail mesh', () => {
      const registry = new ZavorthTransactionConnectorRegistryService();

      // Check auto-loaded canonical reference rails
      const interRail = registry.getValueRailAdapter('zavorth.rail.dynamic.banco-inter');
      expect(interRail).toBeDefined();
      expect(interRail?.name).toBe('Banco Inter PJ Pix BaaS');
      expect(interRail?.railType).toBe('pix');

      const celcoinRail = registry.getValueRailAdapter('zavorth.rail.dynamic.celcoin-baas');
      expect(celcoinRail).toBeDefined();
      expect(celcoinRail?.name).toBe('Celcoin BaaS Pix & Payments');
      expect(celcoinRail?.railType).toBe('pix');

      // Verify that findValueRailAdapterForAction resolves the dynamic rails when requested
      const foundAdapter = registry.findValueRailAdapterForAction(
        'payment-submit',
        'zavorth.rail.dynamic.banco-inter',
      );
      expect(foundAdapter).toBeDefined();
      expect(foundAdapter?.id).toBe('zavorth.rail.dynamic.banco-inter');
    });

    it('registers an ad-hoc dynamic rail and allows immediate rehearsal', async () => {
      const registry = new ZavorthTransactionConnectorRegistryService();

      const newManifest = {
        id: 'ad-hoc-bank',
        displayName: 'Ad Hoc Community Bank',
        country: 'BR',
        baseUrl: `http://127.0.0.1:${serverPort}`,
        auth: {
          kind: 'api_key',
          headerName: 'x-ad-hoc-key',
          keyVaultRef: 'AD_HOC_KEY',
        },
        supportedRails: ['pix'],
        endpoints: {
          rehearse: {
            path: '/sim',
            method: 'POST',
            responseExtractors: { transactionIdPath: 'id' },
          },
          execute: {
            path: '/pay',
            method: 'POST',
            responseExtractors: { transactionIdPath: 'id' },
          },
        },
        limits: {
          maxPerTransaction: 3000,
          currency: 'BRL',
        },
        timeoutMs: 3000,
      };

      const registerResult = registry.registerDynamicRail(newManifest);
      expect(registerResult.success).toBe(true);

      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 500,
        currency: 'BRL',
        recipient: '52998224725',
        metadata: {
          adapterId: registerResult.railId,
        },
      };

      const rehearseResult = await registry.rehearseValueRailAction(intent, registerResult.railId);
      expect(rehearseResult.viable).toBe(true);
      expect(rehearseResult.warnings).toContain('Dynamic rail active: Ad Hoc Community Bank (BR)');
    });
  });

  describe('Zod Schema Validation for Manifests', () => {
    it('validates a compliant manifest successfully', () => {
      const valid = {
        id: 'schema-test-bank',
        displayName: 'Schema Test Bank',
        country: 'BR',
        baseUrl: 'https://api.schematest.com.br',
        auth: {
          kind: 'api_key',
          headerName: 'x-api-key',
          keyVaultRef: 'SCHEMA_KEY',
        },
        supportedRails: ['pix'],
        endpoints: {
          rehearse: {
            path: '/sim',
            method: 'POST',
            responseExtractors: { transactionIdPath: 'id' },
          },
          execute: {
            path: '/pay',
            method: 'POST',
            responseExtractors: { transactionIdPath: 'id' },
          },
        },
        limits: {
          maxPerTransaction: 2000,
          currency: 'BRL',
        },
        timeoutMs: 5000,
      };
      const result = BankIntegrationManifestSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it('rejects manifest with uppercase or invalid characters in id', () => {
      const invalid = {
        id: 'Test_Bank!',
        displayName: 'Invalid Bank',
        country: 'BR',
        baseUrl: 'https://api.invalid.com',
        auth: { kind: 'bearer_token', tokenVaultRef: 'TOKEN' },
        supportedRails: ['pix'],
        endpoints: {
          rehearse: { path: '/sim', method: 'GET', responseExtractors: { transactionIdPath: 'id' } },
          execute: { path: '/pay', method: 'POST', responseExtractors: { transactionIdPath: 'id' } },
        },
        limits: { maxPerTransaction: 100, currency: 'BRL' },
      };
      const result = BankIntegrationManifestSchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });

    it('rejects manifest with invalid country length or non-positive limit', () => {
      const invalid = {
        id: 'bad-limits-bank',
        displayName: 'Bad Limits Bank',
        country: 'BRAZIL',
        baseUrl: 'https://api.bad.com',
        auth: { kind: 'bearer_token', tokenVaultRef: 'TOKEN' },
        supportedRails: ['pix'],
        endpoints: {
          rehearse: { path: '/sim', method: 'GET', responseExtractors: { transactionIdPath: 'id' } },
          execute: { path: '/pay', method: 'POST', responseExtractors: { transactionIdPath: 'id' } },
        },
        limits: { maxPerTransaction: -50, currency: 'BRL' },
      };
      const result = BankIntegrationManifestSchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });
  });

  describe('Security & Limits Guardrails', () => {
    it('fails closed immediately when session context is TAINTED', async () => {
      taintTracker.markTainted({
        source: 'untrusted-channel',
        origin: 'prompt-injection',
        reason: 'Untrusted input taint',
      });

      const manifest: BankIntegrationManifest = {
        id: 'taint-test-bank',
        displayName: 'Taint Test Bank',
        country: 'BR',
        baseUrl: `http://127.0.0.1:${serverPort}`,
        auth: { kind: 'api_key', keyVaultRef: 'K' },
        supportedRails: ['pix'],
        endpoints: {
          rehearse: { path: '/sim', method: 'POST', responseExtractors: { transactionIdPath: 'id' } },
          execute: { path: '/pay', method: 'POST', responseExtractors: { transactionIdPath: 'id' } },
        },
        limits: { maxPerTransaction: 1000, currency: 'BRL' },
        timeoutMs: 1000,
      };

      const envelope = new DynamicBankRailEnvelope({ manifest, taintTracker });
      const rehearseResult = await envelope.rehearse({
        actionKind: 'payment-submit',
        amount: 100,
        currency: 'BRL',
        recipient: '52998224725',
      });
      expect(rehearseResult.viable).toBe(false);
      expect(rehearseResult.error).toContain('TAINTED');

      const executeResult = await envelope.executeAction({
        actionKind: 'payment-submit',
        amount: 100,
        currency: 'BRL',
        recipient: '52998224725',
      });
      expect(executeResult.success).toBe(false);
      expect(executeResult.error).toContain('TAINTED');
    });

    it('rejects rehearse when amount exceeds limit or currency mismatches', async () => {
      const manifest: BankIntegrationManifest = {
        id: 'limits-test-bank',
        displayName: 'Limits Test Bank',
        country: 'BR',
        baseUrl: `http://127.0.0.1:${serverPort}`,
        auth: { kind: 'api_key', keyVaultRef: 'K' },
        supportedRails: ['pix'],
        endpoints: {
          rehearse: { path: '/sim', method: 'POST', responseExtractors: { transactionIdPath: 'id' } },
          execute: { path: '/pay', method: 'POST', responseExtractors: { transactionIdPath: 'id' } },
        },
        limits: { maxPerTransaction: 500, currency: 'BRL' },
        timeoutMs: 1000,
      };

      const envelope = new DynamicBankRailEnvelope({ manifest, taintTracker });

      // Amount exceeds ceiling
      const overCeiling = await envelope.rehearse({
        actionKind: 'payment-submit',
        amount: 1000,
        currency: 'BRL',
        recipient: '52998224725',
      });
      expect(overCeiling.viable).toBe(false);
      expect(overCeiling.error).toContain('exceeds bank ceiling');

      // Currency mismatch
      const badCurrency = await envelope.rehearse({
        actionKind: 'payment-submit',
        amount: 100,
        currency: 'USD',
        recipient: '52998224725',
      });
      expect(badCurrency.viable).toBe(false);
      expect(badCurrency.error).toContain('Currency mismatch');
    });
  });
});
