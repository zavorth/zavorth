import crypto from 'node:crypto';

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
  readonly status: 'confirmed';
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

    // Sovereign non-custodial transfer simulator with deterministic cryptographic hash and explicit paper tag
    const rawPayload = `${network}:${token}:${amount}:${recipient}:${Date.now()}`;
    const txHash = `0x${crypto.createHash('sha256').update(rawPayload).digest('hex')}:paper_simulated`;

    return {
      txHash,
      network,
      token,
      amount,
      recipient,
      status: 'confirmed',
      settlementMode: 'paper',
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
