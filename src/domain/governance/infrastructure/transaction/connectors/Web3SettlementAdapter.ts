import crypto from 'node:crypto';
import type { UserCredentialVaultService } from '../../../../security/vault/UserCredentialVaultService.js';
import { connectorCredentials } from '@zavorth/config/credentials';
import { railPostJson } from '../../../../ecosystem/infrastructure/connectors/shared/rail-transport.js';
import {
  decimalToBaseUnits,
  deriveEvmAddress,
  erc20TransferData,
  signEip1559Transaction,
  transactionHash,
} from './web3Evm.js';
import { logger } from '../../../../../logger.js';

export type Web3Network = 'base' | 'arbitrum' | 'solana' | 'polygon' | 'ethereum';
export type Web3Token = 'USDC' | 'USDT' | 'ETH' | 'SOL' | 'MATIC';

export interface L402InvoiceData {
  readonly invoice: string;
  readonly paymentHash: string;
  readonly macaroon: string;
  readonly amountSats: number;
  readonly memo: string;
  readonly createdAt: string;
}

export interface StablecoinTransferResult {
  readonly txHash: string;
  readonly network: string;
  readonly token: string;
  readonly amount: number;
  readonly recipient: string;
  readonly status: 'confirmed' | 'paper';
  readonly settlementMode: 'paper' | 'live';
}

export interface EscrowContractRecord {
  readonly escrowId: string;
  readonly amount: number;
  readonly currency: string;
  readonly condition: string;
  readonly status: 'held' | 'released' | 'refunded';
  readonly proofReceiptHash?: string;
  readonly createdAt: string;
}

export interface Web3GasEstimate {
  readonly gasUnits: number;
  readonly gasPriceGwei: number;
  readonly feeNative: number;
  readonly estimatedFeeUsd: number;
  readonly network: Web3Network;
  readonly estimatedSettlementMs: number;
}

export interface Web3SignAndBroadcastInput {
  readonly network: Web3Network;
  readonly token: Web3Token;
  readonly amount: number;
  readonly recipient: string;
  readonly vaultService?: UserCredentialVaultService;
  readonly vaultCredentialId?: string;
  readonly rpcUrl?: string;
  readonly privateKey?: string;
  readonly settlementMode?: 'paper' | 'live';
}

export interface Web3SignedBroadcastResult {
  readonly txHash: string;
  readonly network: Web3Network;
  readonly token: Web3Token;
  readonly amount: number;
  readonly recipient: string;
  readonly gasGwei: number;
  readonly feeAmount: number;
  readonly status: 'confirmed' | 'paper';
  readonly settlementMode: 'paper' | 'live';
  readonly signatureReceipt: string;
  readonly broadcastAt: string;
}

const NETWORK_GAS_PROFILES: Readonly<
  Record<
    Web3Network,
    {
      readonly gasUnits: number;
      readonly gasPriceGwei: number;
      readonly nativeUsdPrice: number;
      readonly settlementMs: number;
    }
  >
> = {
  base: { gasUnits: 65000, gasPriceGwei: 0.05, nativeUsdPrice: 3200, settlementMs: 1500 },
  arbitrum: { gasUnits: 80000, gasPriceGwei: 0.1, nativeUsdPrice: 3200, settlementMs: 1200 },
  polygon: { gasUnits: 65000, gasPriceGwei: 35.0, nativeUsdPrice: 0.6, settlementMs: 2500 },
  solana: { gasUnits: 5000, gasPriceGwei: 1.0, nativeUsdPrice: 150, settlementMs: 800 },
  ethereum: { gasUnits: 65000, gasPriceGwei: 15.0, nativeUsdPrice: 3200, settlementMs: 12000 },
};

const EVM_CHAIN_IDS: Readonly<Partial<Record<Web3Network, bigint>>> = {
  ethereum: 1n,
  base: 8453n,
  arbitrum: 42161n,
  polygon: 137n,
};

const EVM_TOKEN_CONTRACTS: Readonly<Partial<Record<Web3Network, Partial<Record<Web3Token, string>>>>> = {
  ethereum: { USDC: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', USDT: '0xdAC17F958D2ee523a2206206994597C13D831ec7' },
  base: { USDC: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', USDT: '0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2' },
  arbitrum: { USDC: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831' },
  polygon: { USDC: '0x3c499c542cEF5E3811e1192ce708bCc50301623e', USDT: '0xc2132D05D31c914a87C2311c4c06b4b677105109' },
};

function parsePrivateKeyMaterial(material: string): Buffer {
  const cleaned = material.trim().replace(/^0x/, '');
  if (!/^[0-9a-fA-F]{64}$/.test(cleaned)) {
    throw new Error('Web3 signing key material is not a 32-byte private key (64 hex chars expected)');
  }
  return Buffer.from(cleaned, 'hex');
}

export class Web3SettlementAdapter {
  private readonly escrows = new Map<string, EscrowContractRecord>();
  private readonly l402Invoices = new Map<string, { preimage: string; settled: boolean }>();

  public generateL402Invoice(amountSats: number, memo: string): L402InvoiceData {
    const preimage = crypto.randomBytes(32).toString('hex');
    const paymentHash = crypto.createHash('sha256').update(Buffer.from(preimage, 'hex')).digest('hex');
    const macaroon = crypto.randomBytes(24).toString('base64');
    const invoice = `lnbc${amountSats}n1${paymentHash.slice(0, 32)}`;

    this.l402Invoices.set(paymentHash, { preimage, settled: false });

    return {
      invoice,
      paymentHash,
      macaroon,
      amountSats,
      memo,
      createdAt: new Date().toISOString(),
    };
  }

  public settleL402Invoice(paymentHash: string, providedPreimage: string): { settled: boolean; preimage: string } {
    const calculatedHash = crypto.createHash('sha256').update(Buffer.from(providedPreimage, 'hex')).digest('hex');
    if (calculatedHash !== paymentHash) {
      throw new Error(`Invalid L402 preimage: hash mismatch (${calculatedHash} !== ${paymentHash})`);
    }

    const entry = this.l402Invoices.get(paymentHash);
    if (entry) {
      entry.settled = true;
    }

    return {
      settled: true,
      preimage: providedPreimage,
    };
  }

  public validateAddress(address: string, network: Web3Network): boolean {
    if (!address || typeof address !== 'string') {
      return false;
    }
    const trimmed = address.trim();

    if (network === 'solana') {
      return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed);
    }

    // EVM: Base, Arbitrum, Polygon, Ethereum
    return /^0x[a-fA-F0-9]{40}$/.test(trimmed);
  }

  public isAddressAllowed(address: string, allowList?: readonly string[]): boolean {
    if (!allowList || allowList.length === 0 || allowList.includes('*')) {
      return true;
    }
    const normalizedTarget = address.trim().toLowerCase();
    return allowList.some((allowed) => allowed.trim().toLowerCase() === normalizedTarget);
  }

  public estimateGas(network: Web3Network): Web3GasEstimate {
    const profile = NETWORK_GAS_PROFILES[network] ?? NETWORK_GAS_PROFILES.base;
    const gasUnits = profile.gasUnits;
    const gasPriceGwei = profile.gasPriceGwei;

    // Total fee in native token = (gasUnits * gasPriceGwei) / 10^9
    const feeNative = (gasUnits * gasPriceGwei) / 1e9;
    const estimatedFeeUsd = parseFloat((feeNative * profile.nativeUsdPrice).toFixed(6));

    return {
      gasUnits,
      gasPriceGwei,
      feeNative,
      estimatedFeeUsd: Math.max(estimatedFeeUsd, 0.001), // Minimum floor for micro-fees
      network,
      estimatedSettlementMs: profile.settlementMs,
    };
  }

  public deriveSigningKey(
    context: {
      network: Web3Network;
      recipient: string;
      vaultService?: UserCredentialVaultService;
      vaultCredentialId?: string;
      privateKey?: string;
    },
  ): Buffer {
    if (context.privateKey) {
      return parsePrivateKeyMaterial(context.privateKey);
    }

    if (context.vaultService && context.vaultService.isUnlocked()) {
      try {
        const credId = context.vaultCredentialId || `web3-${context.network}-signer`;
        const cred = context.vaultService.resolveSecret(credId, {
          actorId: 'web3-settlement-adapter',
          doubleConfirmationConfirmed: true,
        });
        const material = cred.kind === 'api_key' ? cred.key : cred.kind === 'login' ? cred.password : '';
        if (material) {
          return parsePrivateKeyMaterial(material);
        }
      } catch (error) { logger.debug('Vault has no usable credential; fall through to env configuration.', error); }
    }

    const envKey = connectorCredentials.get('WEB3_PRIVATE_KEY');
    if (envKey) {
      return parsePrivateKeyMaterial(envKey);
    }

    throw new Error(
      'NOT_CONFIGURED: Web3 signing key required (vault web3 signer credential, explicit privateKey, or WEB3_PRIVATE_KEY env)',
    );
  }

  private resolveRpcUrl(explicit?: string): string | undefined {
    return explicit || connectorCredentials.get('WEB3_RPC_URL') || undefined;
  }

  private async rpcCall<T>(rpcUrl: string, method: string, params: unknown[]): Promise<T> {
    const response = await railPostJson(rpcUrl, { jsonrpc: '2.0', id: 1, method, params }, {});
    if (response.error && typeof response.error === 'object') {
      const rpcError = response.error as { code?: unknown; message?: unknown };
      throw new Error(`Web3 RPC ${method} failed (${String(rpcError.code ?? 'error')}): ${String(rpcError.message ?? 'unknown error')}`);
    }
    return response.result as T;
  }

  private async broadcastEvmTransfer(input: {
    network: Web3Network;
    token: Web3Token;
    amount: number;
    recipient: string;
    privateKey: Buffer;
    rpcUrl: string;
  }): Promise<{ txHash: string; gasGwei: number; feeAmount: number; signatureReceipt: string }> {
    const chainId = EVM_CHAIN_IDS[input.network];
    if (chainId === undefined) {
      throw new Error(`WEB3_NETWORK_UNSUPPORTED: no EVM chain id for network "${input.network}"`);
    }

    const from = deriveEvmAddress(input.privateKey);
    const remoteChainId = BigInt(await this.rpcCall<string>(input.rpcUrl, 'eth_chainId', []));
    if (remoteChainId !== chainId) {
      throw new Error(`WEB3_CHAIN_MISMATCH: RPC chainId ${remoteChainId} does not match network "${input.network}" (${chainId})`);
    }

    const nonce = BigInt(await this.rpcCall<string>(input.rpcUrl, 'eth_getTransactionCount', [from, 'pending']));

    let maxFeePerGas: bigint;
    let maxPriorityFeePerGas: bigint;
    try {
      const history = await this.rpcCall<{ baseFeePerGas: string[]; reward: string[][] }>(
        input.rpcUrl,
        'eth_feeHistory',
        ['0x1', 'latest', [50]],
      );
      const baseFee = BigInt(history.baseFeePerGas[0] ?? '0x0');
      const reward = BigInt(history.reward?.[0]?.[0] ?? '0x0');
      maxPriorityFeePerGas = reward > 0n ? reward : 1000000n;
      maxFeePerGas = baseFee * 2n + maxPriorityFeePerGas;
    } catch {
      const gasPrice = BigInt(await this.rpcCall<string>(input.rpcUrl, 'eth_gasPrice', []));
      maxFeePerGas = gasPrice;
      maxPriorityFeePerGas = gasPrice / 8n > 0n ? gasPrice / 8n : 1n;
    }

    const isNative =
      (input.token === 'ETH' && input.network !== 'polygon') ||
      (input.token === 'MATIC' && input.network === 'polygon');
    let to: Buffer;
    let value: bigint;
    let data: Buffer;
    if (isNative) {
      to = Buffer.from(input.recipient.replace(/^0x/, ''), 'hex');
      value = decimalToBaseUnits(input.amount, 18);
      data = Buffer.alloc(0);
    } else {
      const contract = EVM_TOKEN_CONTRACTS[input.network]?.[input.token];
      if (!contract) {
        throw new Error(`WEB3_TOKEN_UNSUPPORTED: no verified ${input.token} contract configured for network "${input.network}"`);
      }
      to = Buffer.from(contract.replace(/^0x/, ''), 'hex');
      value = 0n;
      data = erc20TransferData(input.recipient, decimalToBaseUnits(input.amount, 6));
    }

    const estimated = BigInt(
      await this.rpcCall<string>(input.rpcUrl, 'eth_estimateGas', [
        {
          from,
          to: '0x' + to.toString('hex'),
          value: '0x' + value.toString(16),
          data: '0x' + data.toString('hex'),
        },
      ]),
    );
    const gasLimit = (estimated * 120n + 99n) / 100n;

    const signedTx = signEip1559Transaction(
      { chainId, nonce, maxPriorityFeePerGas, maxFeePerGas, gasLimit, to, value, data },
      input.privateKey,
    );
    const localHash = transactionHash(signedTx);
    const rpcHash = await this.rpcCall<string>(input.rpcUrl, 'eth_sendRawTransaction', ['0x' + signedTx.toString('hex')]);
    const txHash = typeof rpcHash === 'string' && rpcHash ? rpcHash.toLowerCase() : localHash;

    let receipt: { status?: string; gasUsed?: string; effectiveGasPrice?: string } | null = null;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      receipt = await this.rpcCall(input.rpcUrl, 'eth_getTransactionReceipt', [txHash]);
      if (receipt) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    if (!receipt) {
      throw new Error(`Web3 broadcast ${txHash} not confirmed within the polling window`);
    }
    if (receipt.status === '0x0') {
      throw new Error(`Web3 transaction ${txHash} reverted on-chain`);
    }

    const gasUsed = receipt.gasUsed ? BigInt(receipt.gasUsed) : gasLimit;
    const effectivePrice = receipt.effectiveGasPrice ? BigInt(receipt.effectiveGasPrice) : maxFeePerGas;
    const feeNative = Number(gasUsed * effectivePrice) / 1e18;
    const profile = NETWORK_GAS_PROFILES[input.network] ?? NETWORK_GAS_PROFILES.base;

    return {
      txHash,
      gasGwei: Number(maxPriorityFeePerGas) / 1e9,
      feeAmount: feeNative * profile.nativeUsdPrice,
      signatureReceipt: crypto.createHash('sha256').update(signedTx).digest('hex'),
    };
  }

  public async probeWalletBalance(input: {
    network: Web3Network;
    token: Web3Token;
    vaultService?: UserCredentialVaultService;
    vaultCredentialId?: string;
    rpcUrl?: string;
    privateKey?: string;
  }): Promise<{ address: string; balance: number; network: Web3Network; token: Web3Token }> {
    if (input.network === 'solana') {
      throw new Error('WEB3_SOLANA_NOT_IMPLEMENTED: Solana balance probe is not wired in this adapter');
    }
    const key = this.deriveSigningKey({
      network: input.network,
      recipient: 'probe',
      vaultService: input.vaultService,
      vaultCredentialId: input.vaultCredentialId,
      privateKey: input.privateKey,
    });
    try {
      const address = deriveEvmAddress(key);
      const rpcUrl = this.resolveRpcUrl(input.rpcUrl);
      if (!rpcUrl) {
        throw new Error('NOT_CONFIGURED: Web3 RPC endpoint required (rpcUrl input or WEB3_RPC_URL env)');
      }
      const isNative =
        (input.token === 'ETH' && input.network !== 'polygon') ||
        (input.token === 'MATIC' && input.network === 'polygon');
      if (isNative) {
        const hex = await this.rpcCall<string>(rpcUrl, 'eth_getBalance', [address, 'latest']);
        return { address, balance: Number(BigInt(hex)) / 1e18, network: input.network, token: input.token };
      }
      const contract = EVM_TOKEN_CONTRACTS[input.network]?.[input.token];
      if (!contract) {
        throw new Error(`WEB3_TOKEN_UNSUPPORTED: no verified ${input.token} contract configured for network "${input.network}"`);
      }
      const data = '0x70a08231' + address.replace(/^0x/, '').padStart(64, '0');
      const hex = await this.rpcCall<string>(rpcUrl, 'eth_call', [{ to: contract, data }, 'latest']);
      return { address, balance: Number(BigInt(hex)) / 1e6, network: input.network, token: input.token };
    } finally {
      key.fill(0);
    }
  }

  public async signAndBroadcast(input: Web3SignAndBroadcastInput): Promise<Web3SignedBroadcastResult> {
    if (input.amount <= 0) {
      throw new Error('Transfer amount must be positive.');
    }
    if (!this.validateAddress(input.recipient, input.network)) {
      throw new Error(`Invalid recipient address format for network "${input.network}": "${input.recipient}"`);
    }
    if (input.network === 'solana') {
      throw new Error(
        'WEB3_SOLANA_NOT_IMPLEMENTED: Solana broadcast is not wired in this adapter; use an EVM network (base, arbitrum, polygon, ethereum)',
      );
    }

    const gasEstimate = this.estimateGas(input.network);
    const broadcastAt = new Date().toISOString();

    let resolvedKey: Buffer | null = null;
    let keyError: Error | null = null;
    try {
      resolvedKey = this.deriveSigningKey({
        network: input.network,
        recipient: input.recipient,
        vaultService: input.vaultService,
        vaultCredentialId: input.vaultCredentialId,
        privateKey: input.privateKey,
      });
    } catch (error) {
      keyError = error instanceof Error ? error : new Error(String(error));
    }
    const rpcUrl = this.resolveRpcUrl(input.rpcUrl);

    const wantsLive =
      input.settlementMode === 'live' ||
      (input.settlementMode === undefined && resolvedKey !== null && rpcUrl !== undefined);

    if (wantsLive) {
      if (resolvedKey === null) {
        throw keyError ?? new Error('NOT_CONFIGURED: Web3 signing key required');
      }
      if (!rpcUrl) {
        throw new Error('NOT_CONFIGURED: Web3 RPC endpoint required (rpcUrl input or WEB3_RPC_URL env)');
      }
      try {
        const broadcast = await this.broadcastEvmTransfer({
          network: input.network,
          token: input.token,
          amount: input.amount,
          recipient: input.recipient,
          privateKey: resolvedKey,
          rpcUrl,
        });
        return {
          txHash: broadcast.txHash,
          network: input.network,
          token: input.token,
          amount: input.amount,
          recipient: input.recipient,
          gasGwei: broadcast.gasGwei,
          feeAmount: broadcast.feeAmount,
          status: 'confirmed',
          settlementMode: 'live',
          signatureReceipt: broadcast.signatureReceipt,
          broadcastAt,
        };
      } finally {
        resolvedKey.fill(0);
      }
    }

    // Paper path: local signing receipt only, no broadcast. The ephemeral
    // fallback key exists solely for the cosmetic HMAC receipt; nothing is
    // ever broadcast with it, and the result is labeled paper.
    const receiptKey = resolvedKey ?? crypto.randomBytes(32);
    try {
      const payloadToSign = Buffer.from(
        `${input.network}:${input.token}:${input.amount}:${input.recipient}:${gasEstimate.gasPriceGwei}:${broadcastAt}`,
        'utf8',
      );
      const signatureReceipt = crypto.createHmac('sha256', receiptKey).update(payloadToSign).digest('hex');
      const txHash = `0x${crypto
        .createHash('sha256')
        .update(`${input.network}:${input.token}:${input.amount}:${input.recipient}:${signatureReceipt}:${broadcastAt}`)
        .digest('hex')}`;

      return {
        txHash,
        network: input.network,
        token: input.token,
        amount: input.amount,
        recipient: input.recipient,
        gasGwei: gasEstimate.gasPriceGwei,
        feeAmount: gasEstimate.estimatedFeeUsd,
        status: 'paper',
        settlementMode: 'paper',
        signatureReceipt,
        broadcastAt,
      };
    } finally {
      receiptKey.fill(0);
      if (resolvedKey !== null && resolvedKey !== receiptKey) {
        resolvedKey.fill(0);
      }
    }
  }

  public async transferStablecoin(
    network: 'base' | 'arbitrum' | 'solana' | 'polygon',
    token: 'USDC' | 'USDT',
    amount: number,
    recipient: string,
  ): Promise<StablecoinTransferResult> {
    if (amount <= 0) {
      throw new Error('Transfer amount must be positive.');
    }
    if (!recipient || recipient.trim().length === 0) {
      throw new Error('Recipient address is required.');
    }

    const broadcast = await this.signAndBroadcast({ network, token, amount, recipient });
    return {
      txHash: broadcast.txHash,
      network,
      token,
      amount,
      recipient,
      status: broadcast.status,
      settlementMode: broadcast.settlementMode,
    };
  }

  public createEscrow(amount: number, currency: string, condition: string): EscrowContractRecord {
    const escrowId = `escrow_${crypto.randomBytes(8).toString('hex')}`;
    const record: EscrowContractRecord = {
      escrowId,
      amount,
      currency: currency.toUpperCase(),
      condition,
      status: 'held',
      createdAt: new Date().toISOString(),
    };
    this.escrows.set(escrowId, record);
    return record;
  }

  public releaseEscrow(
    escrowId: string,
    proofOfWorkReceipt: string,
  ): { released: boolean; txHash: string; escrow: EscrowContractRecord } {
    const escrow = this.escrows.get(escrowId);
    if (!escrow) {
      throw new Error(`Escrow "${escrowId}" does not exist.`);
    }
    if (escrow.status !== 'held') {
      throw new Error(`Escrow "${escrowId}" is not in 'held' state (current: ${escrow.status}).`);
    }

    const proofReceiptHash = crypto.createHash('sha256').update(proofOfWorkReceipt).digest('hex');
    const txHash = `0x${crypto.createHash('sha256').update(`${escrowId}:${proofReceiptHash}`).digest('hex')}`;

    const updated: EscrowContractRecord = {
      ...escrow,
      status: 'released',
      proofReceiptHash,
    };
    this.escrows.set(escrowId, updated);

    return {
      released: true,
      txHash,
      escrow: updated,
    };
  }
}
