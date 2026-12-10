/**
 * Web3SettlementAdapter real EVM broadcast against a loopback JSON-RPC server.
 *
 * Pins the primitives (Keccak-256 vectors, address derivation for key=1) and
 * the adapter contract: live mode broadcasts a signed EIP-1559 transaction
 * and confirms via receipt; without key/RPC configuration the result is
 * honestly paper, and explicit live without configuration fails closed.
 */

import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { Web3SettlementAdapter } from '../../../src/domain/governance/infrastructure/transaction/connectors/Web3SettlementAdapter.js';
import { deriveEvmAddress, keccak256, transactionHash } from '../../../src/domain/governance/infrastructure/transaction/connectors/web3Evm.js';

const PRIVATE_KEY_1 = '0x0000000000000000000000000000000000000000000000000000000000000001';
const RECIPIENT = '0x2222222222222222222222222222222222222222';

let server: http.Server;
let rpcUrl = '';
const captured: { method: string; params: unknown }[] = [];

const ENV_KEYS = ['WEB3_PRIVATE_KEY', 'WEB3_RPC_URL'] as const;
const savedEnv = new Map<string, string | undefined>();

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { method: string; params: unknown; id: number };
      captured.push({ method: parsed.method, params: parsed.params });
      let result: unknown;
      switch (parsed.method) {
        case 'eth_chainId':
          result = '0x2105';
          break;
        case 'eth_getTransactionCount':
          result = '0x2';
          break;
        case 'eth_feeHistory':
          result = { baseFeePerGas: ['0x3b9aca00', '0x3b9aca00'], reward: [['0x77359400']] };
          break;
        case 'eth_estimateGas':
          result = '0xa410';
          break;
        case 'eth_sendRawTransaction': {
          const raw = (parsed.params as string[])[0]!;
          result = transactionHash(Buffer.from(raw.slice(2), 'hex'));
          break;
        }
        case 'eth_getTransactionReceipt':
          result = { status: '0x1', gasUsed: '0xa410', effectiveGasPrice: '0x77359400' };
          break;
        default:
          result = null;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: parsed.id, result }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  rpcUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  captured.length = 0;
  for (const key of ENV_KEYS) {
    savedEnv.set(key, process.env[key]);
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = savedEnv.get(key);
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

describe('web3Evm primitives', () => {
  it('matches known Keccak-256 vectors', () => {
    expect(keccak256(Buffer.alloc(0)).toString('hex')).toBe(
      'c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470',
    );
    expect(keccak256(Buffer.from('abc')).toString('hex')).toBe(
      '4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45',
    );
  });

  it('derives the known address for private key 1', () => {
    expect(deriveEvmAddress(Buffer.from(PRIVATE_KEY_1.slice(2), 'hex'))).toBe(
      '0x7e5f4552091a69125d5dfcb7b8c2659029395bdf',
    );
  });
});

describe('Web3SettlementAdapter live broadcast', () => {
  it('signs and broadcasts a real EIP-1559 USDC transfer and confirms via receipt', async () => {
    const adapter = new Web3SettlementAdapter();
    const result = await adapter.signAndBroadcast({
      network: 'base',
      token: 'USDC',
      amount: 10.5,
      recipient: RECIPIENT,
      privateKey: PRIVATE_KEY_1,
      rpcUrl,
      settlementMode: 'live',
    });

    expect(result.status).toBe('confirmed');
    expect(result.settlementMode).toBe('live');

    const rawCall = captured.find((c) => c.method === 'eth_sendRawTransaction');
    expect(rawCall).toBeDefined();
    const rawTx = (rawCall!.params as string[])[0]!;
    expect(rawTx.startsWith('0x02')).toBe(true);
    expect(result.txHash).toBe(transactionHash(Buffer.from(rawTx.slice(2), 'hex')));

    const estimateCall = captured.find((c) => c.method === 'eth_estimateGas');
    const estimateParams = (estimateCall!.params as Array<Record<string, string>>)[0]!;
    expect(estimateParams.to).toBe('0x833589fcd6edb6e08f4c7c32d4f71b54bda02913');
    expect(estimateParams.data).toContain('a9059cbb');
    expect(estimateParams.data).toContain('00'.repeat(12) + '2222222222222222222222222222222222222222');
    expect(estimateParams.data.endsWith('a037a0')).toBe(true); // 10.5 USDC at 6 decimals = 10500000 = 0xA037A0

    expect(captured.some((c) => c.method === 'eth_getTransactionReceipt')).toBe(true);
  });

  it('fails closed when live is explicit but RPC is not configured', async () => {
    const adapter = new Web3SettlementAdapter();
    await expect(
      adapter.signAndBroadcast({
        network: 'base',
        token: 'USDC',
        amount: 1,
        recipient: RECIPIENT,
        privateKey: PRIVATE_KEY_1,
        settlementMode: 'live',
      }),
    ).rejects.toThrow(/RPC endpoint/);
  });

  it('fails closed when no signing key is configured at all', async () => {
    const adapter = new Web3SettlementAdapter();
    expect(() =>
      adapter.deriveSigningKey({ network: 'base', recipient: RECIPIENT }),
    ).toThrow(/signing key required/);
  });

  it('returns honest paper mode without key/RPC instead of fake live', async () => {
    const adapter = new Web3SettlementAdapter();
    const result = await adapter.signAndBroadcast({
      network: 'base',
      token: 'USDC',
      amount: 1,
      recipient: RECIPIENT,
    });
    expect(result.settlementMode).toBe('paper');
    expect(result.status).toBe('paper');
    expect(captured).toHaveLength(0);
  });

  it('refuses Solana broadcast explicitly', async () => {
    const adapter = new Web3SettlementAdapter();
    await expect(
      adapter.signAndBroadcast({
        network: 'solana',
        token: 'SOL',
        amount: 1,
        recipient: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
        privateKey: PRIVATE_KEY_1,
        rpcUrl,
        settlementMode: 'live',
      }),
    ).rejects.toThrow(/SOLANA_NOT_IMPLEMENTED/);
  });
});
