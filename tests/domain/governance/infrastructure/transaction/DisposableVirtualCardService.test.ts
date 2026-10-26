import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import {
  DisposableVirtualCardService,
  LimitOverflowError,
  DomainEgressViolationError,
} from '../../../../../src/domain/governance/infrastructure/transaction/DisposableVirtualCardService';
import { AgentContextTaintTracker, TaintViolationError } from '../../../../../src/domain/security/sentinel/AgentContextTaintTracker.js';
import { LocalEgressProxy } from '../../../../../src/domain/security/sentinel/LocalEgressProxy.js';
import { ZavorthTransactionApprovalLedgerService } from '../../../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionApprovalLedgerService';

describe('Phase 14 F14.4: Disposable Single-Use Virtual Card under Sentinel', () => {
  let tmpDir: string;
  let ledgerFile: string;
  let ledgerService: ZavorthTransactionApprovalLedgerService;

  beforeEach(() => {
    tmpDir = path.join(os.tmpdir(), `ztx-vc-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    fs.mkdirSync(tmpDir, { recursive: true });
    ledgerFile = path.join(tmpDir, 'test-vc-ledger.jsonl');
    ledgerService = new ZavorthTransactionApprovalLedgerService({ ledgerFile });
  });

  afterEach(() => {
    if (fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('issues single-use virtual card within grant caps and masked details', () => {
    const taintTracker = new AgentContextTaintTracker();
    const service = new DisposableVirtualCardService({ taintTracker, ledgerService });

    const grant = service.issueCard({
      personaId: 'shopper-bot',
      merchantDomain: 'store.openai.com',
      maxAmount: 20.0,
      currency: 'USD',
      ttlSeconds: 600,
    });

    expect(grant.grantId).toBeTruthy();
    expect(grant.merchantDomain).toBe('store.openai.com');
    expect(grant.maxAmount).toBe(20.0);
    expect(grant.singleUse).toBe(true);
    expect(grant.used).toBe(false);
    expect(grant.cardDetails.cardNumberMasked).toBe('************4242');
    expect(grant.cardDetails.surrogateCardToken).toContain('surrogate:card:');
  });

  it('executes checkout and burns single-use card with physical ledger receipt', () => {
    const taintTracker = new AgentContextTaintTracker();
    const service = new DisposableVirtualCardService({ taintTracker, ledgerService });

    const grant = service.issueCard({
      personaId: 'shopper-bot',
      merchantDomain: 'api.anthropic.com',
      maxAmount: 15.0,
      currency: 'USD',
    });

    const checkout = service.checkout({
      grantId: grant.grantId,
      amount: 12.5,
      currency: 'USD',
      merchantDomain: 'api.anthropic.com',
    });

    expect(checkout.status).toBe('approved');
    expect(checkout.burned).toBe(true);
    expect(checkout.receiptId).toContain('rcpt-vc-');

    // Physical ledger check
    const entries = ledgerService.readLedger();
    const approvals = entries.filter((e) => e.kind === 'approval-granted');
    expect(approvals.length).toBe(1);

    // Negative test: attempt to reuse burned card is rejected
    const reuseAttempt = service.checkout({
      grantId: grant.grantId,
      amount: 2.0,
      currency: 'USD',
      merchantDomain: 'api.anthropic.com',
    });
    expect(reuseAttempt.status).toBe('rejected');
    expect(reuseAttempt.error).toContain('already been used and burned');
  });

  it('aborts checkout when requested amount exceeds grant cap with violation receipt', () => {
    const taintTracker = new AgentContextTaintTracker();
    const service = new DisposableVirtualCardService({ taintTracker, ledgerService });

    const grant = service.issueCard({
      personaId: 'shopper-bot',
      merchantDomain: 'saas.provider.com',
      maxAmount: 10.0,
      currency: 'USD',
    });

    expect(() => {
      service.checkout({
        grantId: grant.grantId,
        amount: 25.0,
        currency: 'USD',
        merchantDomain: 'saas.provider.com',
      });
    }).toThrow(LimitOverflowError);

    // Verify rejection entry recorded in ledger
    const entries = ledgerService.readLedger();
    const rejections = entries.filter((e) => e.kind === 'approval-rejected');
    expect(rejections.length).toBe(1);
    expect(rejections[0].reason).toContain('exceeds virtual card cap');
  });

  it('blocks issuance when merchant domain violates persona egress proxy whitelist', () => {
    const taintTracker = new AgentContextTaintTracker();
    const egressProxy = new LocalEgressProxy({ personaId: 'restricted-persona', allowedDomains: ['safe.domain.com'] });

    const service = new DisposableVirtualCardService({ taintTracker, egressProxy, ledgerService });

    expect(() => {
      service.issueCard({
        personaId: 'restricted-persona',
        merchantDomain: 'malicious.domain.com',
        maxAmount: 10.0,
      });
    }).toThrow(DomainEgressViolationError);

    const entries = ledgerService.readLedger();
    const rejections = entries.filter((e) => e.kind === 'approval-rejected');
    expect(rejections.length).toBe(1);
    expect(rejections[0].reason).toContain('violates persona egress whitelist');
  });

  it('aborts issuance and checkout in TAINTED context with Sentinel violation receipt', () => {
    const taintTracker = new AgentContextTaintTracker();
    const service = new DisposableVirtualCardService({ taintTracker, ledgerService });

    // Mark context as tainted from external untrusted source
    taintTracker.markTainted({
      source: 'untrusted-email',
      reason: 'Contains unverified remote URL',
    });

    expect(() => {
      service.issueCard({
        personaId: 'compromised-persona',
        merchantDomain: 'legit.com',
        maxAmount: 10.0,
      });
    }).toThrow(TaintViolationError);

    const entries = ledgerService.readLedger();
    const rejections = entries.filter((e) => e.kind === 'approval-rejected');
    expect(rejections.length).toBe(1);
    expect(rejections[0].reason).toContain('TAINTED');
  });
});
