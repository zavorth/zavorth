import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { AgentCredentialGrantService } from '../../../src/application/external-agents/AgentCredentialGrantService.js';
import { CredentialBrokerServer } from '../../../src/shared/infrastructure/external-agents/CredentialBrokerServer.js';
import { SpendLedgerStore } from '../../../src/shared/infrastructure/external-agents/SpendLedgerStore.js';

describe('CredentialBrokerServer (PLANO-5 L5 / U6)', () => {
  let tempDir: string;
  let vaultDir: string;
  let grantService: AgentCredentialGrantService;
  let spendLedgerStore: SpendLedgerStore;
  let mockUpstreamServer: http.Server;
  let mockUpstreamPort: number;
  let lastUpstreamRequestHeaders: http.IncomingHttpHeaders = {};
  let lastUpstreamRequestBody = '';

  beforeAll(async () => {
    // Start mock upstream provider server
    await new Promise<void>((resolve) => {
      mockUpstreamServer = http.createServer((req, res) => {
        lastUpstreamRequestHeaders = req.headers;
        const chunks: Buffer[] = [];
        req.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        req.on('end', () => {
          lastUpstreamRequestBody = Buffer.concat(chunks).toString('utf8');

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              id: 'chatcmpl-mock-123',
              model: 'gpt-4o-mini',
              choices: [
                {
                  message: { role: 'assistant', content: 'Mock response from upstream' },
                },
              ],
              usage: {
                prompt_tokens: 1000,
                completion_tokens: 500,
                total_tokens: 1500,
              },
            }),
          );
        });
      });

      mockUpstreamServer.listen(0, '127.0.0.1', () => {
        const addr = mockUpstreamServer.address();
        if (typeof addr === 'object' && addr !== null) {
          mockUpstreamPort = addr.port;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      mockUpstreamServer.close(() => resolve());
    });
  });

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-broker-test-'));
    vaultDir = path.join(tempDir, 'vaults');
    grantService = new AgentCredentialGrantService({
      vaultBaseDir: vaultDir,
      masterKey: 'test-broker-master-key-32-chars-',
    });
    spendLedgerStore = new SpendLedgerStore();
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Best effort cleanup
    }
  });

  it('proxies request to upstream, injects real secret, extracts usage, and updates spend ledger', async () => {
    const grant = await grantService.issueGrant({
      profileId: 'agent-coder',
      providerId: 'openai',
      rawSecret: 'sk-live-real-secret-key-xyz',
      spendCeilingUsdPerDay: 10.0,
      approvalGranted: true,
    });

    const broker = new CredentialBrokerServer({
      grantService,
      spendLedgerStore,
      upstreamBaseUrls: {
        openai: `http://127.0.0.1:${mockUpstreamPort}`,
      },
    });

    const brokerAddress = await broker.start();

    try {
      // Client calls broker with ephemeral token
      const response = await fetch(`${brokerAddress.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${grant.ephemeralToken}`,
        },
        body: JSON.stringify({ prompt: 'Hello agent' }),
      });

      expect(response.status).toBe(200);
      const data = (await response.json()) as { choices: Array<{ message: { content: string } }> };
      expect(data.choices[0].message.content).toBe('Mock response from upstream');

      // Verify mock upstream received the REAL secret, not the ephemeral token
      expect(lastUpstreamRequestHeaders.authorization).toBe('Bearer sk-live-real-secret-key-xyz');
      expect(lastUpstreamRequestBody).toContain('Hello agent');

      // Verify broker usage observation was recorded
      const observations = broker.getObservations(grant.id);
      expect(observations.length).toBe(1);
      expect(observations[0].inputTokens).toBe(1000);
      expect(observations[0].outputTokens).toBe(500);
      expect(observations[0].costUsd).toBeGreaterThan(0);

      // Verify spend was debited on the grant
      const updatedGrant = grantService.getGrant(grant.id);
      expect(updatedGrant?.spendUsedUsdToday).toBe(observations[0].costUsd);

      // Verify spend was recorded in SpendLedger
      const spendRecords = spendLedgerStore.getRecords('agent-coder');
      expect(spendRecords.length).toBe(1);
      expect(spendRecords[0].amountUsd).toBe(observations[0].costUsd);
      expect(spendRecords[0].provider).toBe('openai');
    } finally {
      await broker.stop();
    }
  });

  it('rejects request with 401 when token is missing or invalid', async () => {
    const broker = new CredentialBrokerServer({
      grantService,
      spendLedgerStore,
    });

    const brokerAddress = await broker.start();

    try {
      const resMissing = await fetch(`${brokerAddress.baseUrl}/v1/models`);
      expect(resMissing.status).toBe(401);

      const resInvalid = await fetch(`${brokerAddress.baseUrl}/v1/models`, {
        headers: { Authorization: 'Bearer zav_grant_invalid_token' },
      });
      expect(resInvalid.status).toBe(403);
    } finally {
      await broker.stop();
    }
  });

  it('rejects request with 403 when grant has been revoked', async () => {
    const grant = await grantService.issueGrant({
      profileId: 'agent-rogue',
      providerId: 'openai',
      rawSecret: 'sk-rogue-secret',
      approvalGranted: true,
    });

    const broker = new CredentialBrokerServer({
      grantService,
      spendLedgerStore,
    });

    const brokerAddress = await broker.start();

    try {
      // Revoke grant
      grantService.revokeGrant(grant.id, 'Revoked by security policy');

      const response = await fetch(`${brokerAddress.baseUrl}/chat/completions`, {
        headers: { Authorization: `Bearer ${grant.ephemeralToken}` },
      });
      expect(response.status).toBe(403);
      const json = (await response.json()) as { error: { message: string } };
      expect(json.error.message).toContain('inactive, expired, or revoked');
    } finally {
      await broker.stop();
    }
  });

  it('enforces spend ceiling and immediately returns 402 Payment Required', async () => {
    const grant = await grantService.issueGrant({
      profileId: 'agent-cheap',
      providerId: 'openai',
      rawSecret: 'sk-cheap-secret',
      spendCeilingUsdPerDay: 0.001, // Low ceiling
      approvalGranted: true,
    });

    // Artificially max out the spend
    grantService.recordSpend(grant.id, 0.002);

    const broker = new CredentialBrokerServer({
      grantService,
      spendLedgerStore,
    });

    const brokerAddress = await broker.start();

    try {
      const response = await fetch(`${brokerAddress.baseUrl}/chat/completions`, {
        headers: { Authorization: `Bearer ${grant.ephemeralToken}` },
      });

      expect(response.status).toBe(402);
      const json = (await response.json()) as { error: { message: string; type: string } };
      expect(json.error.type).toBe('spend_ceiling_exceeded');
      expect(json.error.message).toContain('Daily spend ceiling exceeded');
    } finally {
      await broker.stop();
    }
  });
});
