import { createHash, randomUUID } from 'node:crypto';
import { AgentContextTaintTracker, globalAgentContextTaintTracker, TaintViolationError } from '../../security/sentinel/AgentContextTaintTracker.js';
import { LocalEgressProxy } from '../../security/sentinel/LocalEgressProxy.js';
import { ZavorthTransactionApprovalLedgerService } from '../../domain/governance/infrastructure/transaction/ZavorthTransactionApprovalLedgerService.js';

export type VirtualCardGrant = {
  grantId: string;
  personaId: string;
  merchantDomain: string;
  maxAmount: number;
  currency: string;
  ttlSeconds: number;
  createdAt: string;
  expiresAt: string;
  singleUse: true;
  used: boolean;
  status: 'active' | 'spent' | 'expired' | 'revoked';
  cardDetails: {
    cardNumberMasked: string;
    surrogateCardToken: string;
    expiry: string;
  };
};

export type IssueVirtualCardInput = {
  personaId: string;
  merchantDomain: string;
  maxAmount: number;
  currency?: string;
  ttlSeconds?: number;
};

export type VirtualCardCheckoutInput = {
  grantId: string;
  amount: number;
  currency: string;
  merchantDomain: string;
  description?: string;
};

export type VirtualCardCheckoutResult = {
  transactionId: string;
  grantId: string;
  status: 'approved' | 'rejected';
  amount: number;
  currency: string;
  merchantDomain: string;
  ledgerEntryId: string;
  receiptId: string;
  burned: boolean;
  error?: string;
};

export class LimitOverflowError extends Error {
  public readonly code = 'limit-overflow' as const;
  public constructor(message: string) {
    super(message);
    this.name = 'LimitOverflowError';
  }
}

export class DomainEgressViolationError extends Error {
  public readonly code = 'domain-egress-violation' as const;
  public constructor(message: string) {
    super(message);
    this.name = 'DomainEgressViolationError';
  }
}

export type DisposableVirtualCardServiceOptions = {
  taintTracker?: AgentContextTaintTracker;
  egressProxy?: LocalEgressProxy;
  ledgerService?: ZavorthTransactionApprovalLedgerService;
  now?: () => Date;
};

export class DisposableVirtualCardService {
  private readonly taintTracker: AgentContextTaintTracker;
  private readonly egressProxy?: LocalEgressProxy;
  private readonly ledgerService: ZavorthTransactionApprovalLedgerService;
  private readonly now: () => Date;

  private readonly grants = new Map<string, VirtualCardGrant>();

  public constructor(options: DisposableVirtualCardServiceOptions = {}) {
    this.taintTracker = options.taintTracker ?? globalAgentContextTaintTracker;
    this.egressProxy = options.egressProxy;
    this.ledgerService = options.ledgerService ?? new ZavorthTransactionApprovalLedgerService();
    this.now = options.now ?? (() => new Date());
  }

  public issueCard(input: IssueVirtualCardInput): VirtualCardGrant {
    if (this.taintTracker.isTainted()) {
      const evidence = this.taintTracker.getEvidence()[0] ?? {
        source: 'untrusted-channel' as const,
        origin: 'external',
        reason: 'Session context is TAINTED - virtual card issuance blocked by Sentinel',
        timestamp: new Date().toISOString(),
      };
      const preview = this.ledgerService.buildPreviewFromText({
        text: `Virtual card issuance blocked for persona ${input.personaId} due to TAINTED session`,
        kind: 'pay-bill',
        actionKind: 'payment-submit',
        targetKind: 'bill',
      });
      this.ledgerService.decide({
        preview,
        actor: 'system',
        decision: 'rejected',
        reason: 'Session context is TAINTED - virtual card issuance blocked by Sentinel',
      });
      throw new TaintViolationError('default', 'issue_virtual_card', evidence);
    }

    if (this.egressProxy) {
      const allowed = this.egressProxy.isHostPermitted(input.merchantDomain);
      if (!allowed) {
        const preview = this.ledgerService.buildPreviewFromText({
          text: `Virtual card issuance blocked: ${input.merchantDomain} is not whitelisted for persona ${input.personaId}`,
          kind: 'pay-bill',
          actionKind: 'payment-submit',
          targetKind: 'bill',
        });
        this.ledgerService.decide({
          preview,
          actor: 'system',
          decision: 'rejected',
          reason: `Domain ${input.merchantDomain} violates persona egress whitelist`,
        });
        throw new DomainEgressViolationError(`Domain ${input.merchantDomain} not allowed for persona ${input.personaId}`);
      }
    }

    const now = this.now();
    const ttlSeconds = input.ttlSeconds ?? 300;
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000).toISOString();
    const grantId = `vc-grant-${randomUUID()}`;
    const surrogateCardToken = `surrogate:card:${createHash('sha256').update(`${grantId}:${now.toISOString()}`).digest('hex').slice(0, 16)}`;

    const grant: VirtualCardGrant = {
      grantId,
      personaId: input.personaId,
      merchantDomain: input.merchantDomain,
      maxAmount: input.maxAmount,
      currency: input.currency ?? 'USD',
      ttlSeconds,
      createdAt: now.toISOString(),
      expiresAt,
      singleUse: true,
      used: false,
      status: 'active',
      cardDetails: {
        cardNumberMasked: '************4242',
        surrogateCardToken,
        expiry: '12/28',
      },
    };

    this.grants.set(grantId, grant);

    const preview = this.ledgerService.buildPreviewFromText({
      text: `Issued single-use virtual card ${grantId} capped at ${grant.maxAmount} ${grant.currency} for ${grant.merchantDomain}`,
      kind: 'pay-bill',
      actionKind: 'payment-submit',
      targetKind: 'bill',
    });
    this.ledgerService.recordPreview(preview, 'system');

    return grant;
  }

  public checkout(input: VirtualCardCheckoutInput): VirtualCardCheckoutResult {
    const grant = this.grants.get(input.grantId);
    const now = this.now();

    if (!grant) {
      return {
        transactionId: `tx-failed-${randomUUID()}`,
        grantId: input.grantId,
        status: 'rejected',
        amount: input.amount,
        currency: input.currency,
        merchantDomain: input.merchantDomain,
        ledgerEntryId: 'none',
        receiptId: '',
        burned: false,
        error: `Virtual card grant ${input.grantId} not found`,
      };
    }

    if (this.taintTracker.isTainted()) {
      const evidence = this.taintTracker.getEvidence()[0] ?? {
        source: 'untrusted-channel' as const,
        origin: 'external',
        reason: 'Session context is TAINTED - checkout aborted',
        timestamp: new Date().toISOString(),
      };
      const preview = this.ledgerService.buildPreviewFromText({
        text: `Virtual card checkout blocked: TAINTED session for grant ${input.grantId}`,
        kind: 'pay-bill',
        actionKind: 'payment-submit',
        targetKind: 'bill',
      });
      this.ledgerService.decide({
        preview,
        actor: 'system',
        decision: 'rejected',
        reason: 'Session is TAINTED - checkout aborted',
      });
      throw new TaintViolationError('default', 'virtual_card_checkout', evidence);
    }

    if (grant.used || grant.status === 'spent') {
      const preview = this.ledgerService.buildPreviewFromText({
        text: `Reuse attempt blocked: single-use virtual card ${input.grantId} already spent`,
        kind: 'pay-bill',
        actionKind: 'payment-submit',
        targetKind: 'bill',
      });
      this.ledgerService.decide({
        preview,
        actor: 'system',
        decision: 'rejected',
        reason: 'Card already spent - single-use grant violation',
      });
      return {
        transactionId: `tx-reuse-${randomUUID()}`,
        grantId: input.grantId,
        status: 'rejected',
        amount: input.amount,
        currency: input.currency,
        merchantDomain: input.merchantDomain,
        ledgerEntryId: 'none',
        receiptId: '',
        burned: true,
        error: 'Single-use virtual card has already been used and burned',
      };
    }

    if (new Date(grant.expiresAt).getTime() < now.getTime()) {
      grant.status = 'expired';
      return {
        transactionId: `tx-expired-${randomUUID()}`,
        grantId: input.grantId,
        status: 'rejected',
        amount: input.amount,
        currency: input.currency,
        merchantDomain: input.merchantDomain,
        ledgerEntryId: 'none',
        receiptId: '',
        burned: false,
        error: 'Virtual card grant has expired',
      };
    }

    if (input.merchantDomain !== grant.merchantDomain) {
      return {
        transactionId: `tx-domain-mismatch-${randomUUID()}`,
        grantId: input.grantId,
        status: 'rejected',
        amount: input.amount,
        currency: input.currency,
        merchantDomain: input.merchantDomain,
        ledgerEntryId: 'none',
        receiptId: '',
        burned: false,
        error: `Merchant domain ${input.merchantDomain} does not match granted merchant ${grant.merchantDomain}`,
      };
    }

    if (input.amount > grant.maxAmount) {
      const preview = this.ledgerService.buildPreviewFromText({
        text: `Limit overflow: requested ${input.amount} ${input.currency} exceeds cap ${grant.maxAmount} on grant ${input.grantId}`,
        kind: 'pay-bill',
        actionKind: 'payment-submit',
        targetKind: 'bill',
      });
      this.ledgerService.decide({
        preview,
        actor: 'system',
        decision: 'rejected',
        reason: `Amount ${input.amount} exceeds virtual card cap ${grant.maxAmount}`,
      });
      throw new LimitOverflowError(`Requested amount ${input.amount} exceeds grant limit of ${grant.maxAmount}`);
    }

    // Burn single-use card immediately
    grant.used = true;
    grant.status = 'spent';

    const transactionId = `tx-${createHash('sha256').update(`${grant.grantId}:${input.amount}:${now.toISOString()}`).digest('hex').slice(0, 16)}`;
    const preview = this.ledgerService.buildPreviewFromText({
      text: `Virtual card checkout for ${input.amount} ${input.currency} at ${input.merchantDomain}`,
      kind: 'pay-bill',
      actionKind: 'payment-submit',
      targetKind: 'bill',
    });
    const approvalEntry = this.ledgerService.decide({
      preview,
      actor: 'owner',
      decision: 'approved',
      reason: 'Single-use virtual card checkout executed within grant limits',
    });

    const receiptId = `rcpt-vc-${transactionId}`;

    return {
      transactionId,
      grantId: grant.grantId,
      status: 'approved',
      amount: input.amount,
      currency: input.currency,
      merchantDomain: input.merchantDomain,
      ledgerEntryId: approvalEntry.id,
      receiptId,
      burned: true,
    };
  }

  public getGrant(grantId: string): VirtualCardGrant | null {
    return this.grants.get(grantId) ?? null;
  }

  public getReadinessStatus(): { ready: boolean; mode: 'active' | 'quiet-readiness' } {
    return {
      ready: true,
      mode: 'active',
    };
  }
}

