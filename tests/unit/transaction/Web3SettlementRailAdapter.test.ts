import fs from 'node:fs';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import os from 'node:os';
import {
  Web3SettlementRailAdapter,
} from '../../../src/domain/governance/infrastructure/transaction/adapters/Web3SettlementRailAdapter.js';
import {
  Web3SettlementAdapter,
} from '../../../src/domain/governance/infrastructure/transaction/connectors/Web3SettlementAdapter.js';
import {
  UserCredentialVaultService,
} from '../../../src/domain/security/vault/UserCredentialVaultService.js';
import {
  AgentContextTaintTracker,
} from '../../../src/domain/security/sentinel/AgentContextTaintTracker.js';

describe('Web3SettlementRailAdapter (Phase 3.2.D)', () => {
  let tmpDir: string;
  let vaultPath: string;
  let vaultService: UserCredentialVaultService;
  let taintTracker: AgentContextTaintTracker;
  let web3Adapter: Web3SettlementAdapter;
  let railAdapter: Web3SettlementRailAdapter;

  const VALID_EVM_ADDRESS = '0x534641662F7640428f52601Ec3c7Ea158b0e671d';
  const VALID_SOLANA_ADDRESS = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
  const ANOTHER_EVM_ADDRESS = '0x1234567890123456789012345678901234567890';
  const INVALID_ADDRESS = '0xNotAValidHexAddress';

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'web3-rail-test-'));
    vaultPath = path.join(tmpDir, 'test-vault.enc');

    vaultService = new UserCredentialVaultService({
      storagePath: vaultPath,
      masterKey: 'MasterKeySecret123!@#',
    });

    taintTracker = new AgentContextTaintTracker();
    web3Adapter = new Web3SettlementAdapter();

    railAdapter = new Web3SettlementRailAdapter({
      web3Adapter,
      vaultService,
      taintTracker,
      defaultNetwork: 'base',
      defaultToken: 'USDC',
      destinationAllowList: [VALID_EVM_ADDRESS, VALID_SOLANA_ADDRESS],
    });
  });

  afterEach(() => {
    if (fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  describe('Rehearsal Dry-run & RPC Simulation', () => {
    it('successfully rehearses transaction with gas calculation in Gwei', async () => {
      const rehearseResult = await railAdapter.rehearse({
        actionKind: 'payment-submit',
        amount: 50,
        currency: 'USDC',
        recipient: VALID_EVM_ADDRESS,
        metadata: { network: 'base' },
      });

      expect(rehearseResult.viable).toBe(true);
      expect(rehearseResult.balanceSufficient).toBe(true);
      expect(rehearseResult.networkHealthy).toBe(true);
      expect(rehearseResult.feeCurrency).toBe('USDC');
      expect(rehearseResult.estimatedFee).toBeGreaterThan(0);
      expect(rehearseResult.quoteId).toMatch(/^quote-web3-/);
      expect(rehearseResult.warnings?.[0]).toContain('Gwei');
    });

    it('rejects rehearsal on invalid address format', async () => {
      const rehearseResult = await railAdapter.rehearse({
        actionKind: 'payment-submit',
        amount: 25,
        currency: 'USDC',
        recipient: INVALID_ADDRESS,
        metadata: { network: 'base' },
      });

      expect(rehearseResult.viable).toBe(false);
      expect(rehearseResult.error).toContain('is invalid for Web3 network');
    });

    it('rejects rehearsal when recipient is not on wallet allow-list', async () => {
      const rehearseResult = await railAdapter.rehearse({
        actionKind: 'payment-submit',
        amount: 100,
        currency: 'USDC',
        recipient: ANOTHER_EVM_ADDRESS, // Valid EVM format, but not in allowList
        metadata: { network: 'base' },
      });

      expect(rehearseResult.viable).toBe(false);
      expect(rehearseResult.error).toContain('not authorized on Web3 wallet allow-list');
    });

    it('simulates Solana network transactions with base58 validation', async () => {
      const rehearseResult = await railAdapter.rehearse({
        actionKind: 'asset-transfer',
        amount: 2,
        currency: 'SOL',
        recipient: VALID_SOLANA_ADDRESS,
        metadata: { network: 'solana' },
      });

      expect(rehearseResult.viable).toBe(true);
      expect(rehearseResult.feeCurrency).toBe('SOL');
      expect(rehearseResult.estimatedSettlementMs).toBeLessThanOrEqual(1000);
    });

    it('fails-closed when session context is TAINTED', async () => {
      taintTracker.markTainted({
        source: 'untrusted-channel',
        origin: 'prompt-injection',
        reason: 'Malicious payload in conversation',
      });

      const rehearseResult = await railAdapter.rehearse({
        actionKind: 'payment-submit',
        amount: 50,
        currency: 'USDC',
        recipient: VALID_EVM_ADDRESS,
      });

      expect(rehearseResult.viable).toBe(false);
      expect(rehearseResult.error).toContain('Session context is TAINTED');
    });
  });

  describe('Execution & Vault Derived Local Signing', () => {
    it('executes transfer producing clean deterministic 0x hash without :paper_simulated stub', async () => {
      const result = await railAdapter.executeAction({
        actionKind: 'payment-submit',
        amount: 100,
        currency: 'USDC',
        recipient: VALID_EVM_ADDRESS,
        metadata: { network: 'base' },
      });

      expect(result.success).toBe(true);
      expect(result.railType).toBe('crypto');
      expect(result.transactionId).toMatch(/^0x[a-f0-9]{64}$/);
      expect(result.transactionId).not.toContain(':paper_simulated');
      expect(result.receiptHash).toMatch(/^[a-f0-9]{64}$/);
      expect(result.realFee).toBeGreaterThan(0);
      expect(result.feeCurrency).toBe('USDC');
    });

    it('rejects execution when recipient address is not on allow-list', async () => {
      const result = await railAdapter.executeAction({
        actionKind: 'payment-submit',
        amount: 100,
        currency: 'USDC',
        recipient: ANOTHER_EVM_ADDRESS,
        metadata: { network: 'base' },
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not on Web3 wallet allow-list');
      expect(result.receiptHash).toBe('');
    });

    it('aborts execution when session context is TAINTED', async () => {
      taintTracker.markTainted({
        source: 'untrusted-channel',
        origin: 'suspicious-instruction',
        reason: 'Tainted context detected',
      });

      const result = await railAdapter.executeAction({
        actionKind: 'payment-submit',
        amount: 50,
        currency: 'USDC',
        recipient: VALID_EVM_ADDRESS,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Session context is TAINTED');
    });

    it('derives signing key securely from vault credentials without raw secret leakage', async () => {
      // Store a dedicated credential in the vault
      vaultService.store({
        id: 'web3-base-signer',
        domain: 'web3',
        kind: 'api_key',
        key: '0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      });

      const captured: { method: string; params: unknown }[] = [];
      const rpcServer = http.createServer((req, res) => {
        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('end', () => {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { method: string; params: unknown; id: number };
          captured.push({ method: parsed.method, params: parsed.params });
          const results: Record<string, unknown> = {
            eth_chainId: '0x2105',
            eth_getTransactionCount: '0x0',
            eth_feeHistory: { baseFeePerGas: ['0x3b9aca00', '0x3b9aca00'], reward: [['0x77359400']] },
            eth_estimateGas: '0xa410',
            eth_sendRawTransaction: '0x' + 'ab'.repeat(32),
            eth_getTransactionReceipt: { status: '0x1', gasUsed: '0xa410', effectiveGasPrice: '0x77359400' },
          };
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ jsonrpc: '2.0', id: parsed.id, result: results[parsed.method] ?? null }));
        });
      });
      await new Promise<void>((resolve) => rpcServer.listen(0, '127.0.0.1', resolve));
      const rpcUrl = `http://127.0.0.1:${(rpcServer.address() as AddressInfo).port}`;

      try {
        const broadcastResult = await web3Adapter.signAndBroadcast({
          network: 'base',
          token: 'USDC',
          amount: 75,
          recipient: VALID_EVM_ADDRESS,
          vaultService,
          vaultCredentialId: 'web3-base-signer',
          rpcUrl,
        });

        expect(broadcastResult.status).toBe('confirmed');
        expect(broadcastResult.settlementMode).toBe('live');
        expect(broadcastResult.txHash).toBe('0x' + 'ab'.repeat(32));
        expect(broadcastResult.txHash).not.toContain(':paper_simulated');
        expect(broadcastResult.signatureReceipt).toMatch(/^[a-f0-9]{64}$/);
        expect(captured.some((c) => c.method === 'eth_sendRawTransaction')).toBe(true);
        const rawTx = (captured.find((c) => c.method === 'eth_sendRawTransaction')!.params as string[])[0]!;
        expect(rawTx.startsWith('0x02')).toBe(true);
      } finally {
        await new Promise<void>((resolve) => rpcServer.close(() => resolve()));
      }
    });

    it('verifies transferStablecoin has removed the :paper_simulated stub', async () => {
      delete process.env.WEB3_PRIVATE_KEY;
      delete process.env.WEB3_RPC_URL;
      const res = await web3Adapter.transferStablecoin('base', 'USDC', 10, VALID_EVM_ADDRESS);
      expect(res.txHash).toMatch(/^0x[a-f0-9]{64}$/);
      expect(res.txHash).not.toContain(':paper_simulated');
      // No signing key or RPC configured: honestly paper, never fake-live.
      expect(res.status).toBe('paper');
      expect(res.settlementMode).toBe('paper');
    });
  });

  describe('Probe Balance', () => {
    it('returns valid treasury balance details for the crypto rail', async () => {
      delete process.env.WEB3_PRIVATE_KEY;
      delete process.env.WEB3_RPC_URL;
      const probe = await railAdapter.probeBalance();
      // No wallet key or RPC configured in tests: honest unavailable probe.
      expect(probe.balance).toBe(0);
      expect(probe.currency).toBe('USDC');
      expect(probe.isStale).toBe(true);
      expect(probe.details?.mode).toBe('web3_rpc_balance_probe');
      expect(String(probe.details?.error ?? '')).toContain('NOT_CONFIGURED');
    });
  });
});
