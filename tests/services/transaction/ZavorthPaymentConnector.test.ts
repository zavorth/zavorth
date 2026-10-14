import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { ZavorthPaperPaymentConnector } from '../../../src/domain/governance/infrastructure/transaction/connectors/ZavorthPaperPaymentConnector';
import { ZavorthTransactionApprovalLedgerService } from '../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionApprovalLedgerService';
import { ZavorthTransactionConnectorRegistryService } from '../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionConnectorRegistryService';
import { NeedsConnectorError } from '../../../src/contracts/transaction/ZavorthPaymentConnectorContract.js';
import { ZAVORTH_TRANSACTION_LIVE_EXECUTOR_GATE_OWNER_PHRASE } from '../../../src/contracts/ZavorthTransactionLiveExecutorGateContract.js';

describe('Phase 14 F14.3: Certified Typed PaymentConnector (Paper → Live)', () => {
  let tmpDir: string;
  let ledgerFile: string;
  let ledgerService: ZavorthTransactionApprovalLedgerService;

  beforeEach(() => {
    tmpDir = path.join(os.tmpdir(), `ztx-payment-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    fs.mkdirSync(tmpDir, { recursive: true });
    ledgerFile = path.join(tmpDir, 'test-ledger.jsonl');
    ledgerService = new ZavorthTransactionApprovalLedgerService({ ledgerFile });
  });

  afterEach(() => {
    if (fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('fails with honest NeedsConnectorError when no connector is registered', () => {
    const registry = new ZavorthTransactionConnectorRegistryService();
    expect(registry.hasPaymentConnector()).toBe(false);
    expect(() => registry.getPaymentConnector()).toThrow(NeedsConnectorError);
  });

  it('initializes intent and writes preview to physical ledger', async () => {
    const connector = new ZavorthPaperPaymentConnector({ ledgerService });
    const result = await connector.initIntent({
      intentId: 'intent-order-101',
      amount: 49.99,
      currency: 'USD',
      merchant: 'Hosting Corp',
      description: 'Monthly VPS subscription',
    });

    expect(result.status).toBe('initiated');
    expect(result.amount).toBe(49.99);
    expect(result.mode).toBe('paper');
    expect(result.receiptId).toContain('rcpt-intent-');

    const ledgerEntries = ledgerService.readLedger();
    expect(ledgerEntries.length).toBeGreaterThanOrEqual(1);
    expect(ledgerEntries[0].kind).toBe('preview-recorded');
  });

  it('generates preview evaluating safety policy and fees', async () => {
    const connector = new ZavorthPaperPaymentConnector({ ledgerService });
    await connector.initIntent({
      intentId: 'intent-preview-01',
      amount: 25.0,
      currency: 'USD',
      merchant: 'Tools Inc',
      description: 'API Credits',
    });

    const preview = await connector.preview('intent-preview-01');
    expect(preview.status).toBe('ready');
    expect(preview.totalAmount).toBe(25.0);
    expect(preview.fees).toBe(0.0);
    expect(preview.allowed).toBe(true);
  });

  it('executes paper transaction end-to-end with verified ledger receipt', async () => {
    const connector = new ZavorthPaperPaymentConnector({ ledgerService, mode: 'paper' });
    await connector.initIntent({
      intentId: 'intent-exec-paper',
      amount: 15.0,
      currency: 'USD',
      merchant: 'Cloud Services',
      description: 'Backup storage',
    });

    const execution = await connector.execute({
      intentId: 'intent-exec-paper',
    });

    expect(execution.status).toBe('paper_simulated');
    expect(execution.mode).toBe('paper');
    expect(execution.amount).toBe(15.0);
    expect(execution.ledgerEntryId).toBeTruthy();

    const ledgerEntries = ledgerService.readLedger();
    const approvedEntries = ledgerEntries.filter((e) => e.kind === 'approval-granted');
    expect(approvedEntries.length).toBe(1);
    expect(approvedEntries[0].id).toBe(execution.ledgerEntryId);
  });

  it('enforces live safeguards: rejects execution without allowLive or owner phrase', async () => {
    const connector = new ZavorthPaperPaymentConnector({ ledgerService, mode: 'live', maxLiveSymbolicAmount: 5.0 });
    await connector.initIntent({
      intentId: 'intent-live-unconfirmed',
      amount: 4.5,
      currency: 'USD',
      merchant: 'Live Provider',
      description: 'Live test',
    });

    // Case 1: Missing allowLive
    const rejectedNoLive = await connector.execute({
      intentId: 'intent-live-unconfirmed',
      allowLive: false,
    });
    expect(rejectedNoLive.status).toBe('rejected');
    expect(rejectedNoLive.error).toContain('allowLive flag is required');

    // Case 2: Wrong owner phrase
    const rejectedWrongPhrase = await connector.execute({
      intentId: 'intent-live-unconfirmed',
      allowLive: true,
      ownerPhrase: 'wrong phrase',
    });
    expect(rejectedWrongPhrase.status).toBe('rejected');
    expect(rejectedWrongPhrase.error).toContain('explicit owner confirmation phrase required');

    // Case 3: Exceeding symbolic limit ($5.00)
    await connector.initIntent({
      intentId: 'intent-live-too-large',
      amount: 100.0,
      currency: 'USD',
      merchant: 'High Value',
      description: 'Big purchase',
    });
    const rejectedLarge = await connector.execute({
      intentId: 'intent-live-too-large',
      allowLive: true,
      ownerPhrase: ZAVORTH_TRANSACTION_LIVE_EXECUTOR_GATE_OWNER_PHRASE,
    });
    expect(rejectedLarge.status).toBe('rejected');
    expect(rejectedLarge.error).toContain('exceeds symbolic maximum');
  });

  it('executes live transaction of symbolic value with explicit approval and reconciles with audited refund', async () => {
    const connector = new ZavorthPaperPaymentConnector({ ledgerService, mode: 'live', maxLiveSymbolicAmount: 5.0 });
    await connector.initIntent({
      intentId: 'intent-live-valid',
      amount: 2.5,
      currency: 'USD',
      merchant: 'Certified Micro Merchant',
      description: 'Micro live transaction test',
    });

    const execution = await connector.execute({
      intentId: 'intent-live-valid',
      allowLive: true,
      ownerPhrase: ZAVORTH_TRANSACTION_LIVE_EXECUTOR_GATE_OWNER_PHRASE,
    });

    expect(execution.status).toBe('executed');
    expect(execution.mode).toBe('live');
    expect(execution.amount).toBe(2.5);

    // Reconcile with immediate audited refund
    const recon = await connector.reconcile(execution.executionId, true);
    expect(recon.status).toBe('refunded');
    expect(recon.refunded).toBe(true);
    expect(recon.refundReceiptId).toContain('rfnd-');

    // Verify physical ledger contains approved execution and refund entry
    const entries = ledgerService.readLedger();
    const approvedEntries = entries.filter((e) => e.kind === 'approval-granted');
    expect(approvedEntries.length).toBe(2);
  });
});
