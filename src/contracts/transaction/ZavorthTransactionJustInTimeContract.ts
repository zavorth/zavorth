import { CONTRACTS } from '../registry.js';
import type {
  ZavorthTransactionActionKind,
  ZavorthTransactionRiskLevel,
} from './ZavorthTransactionPlaneContract.js';
import type { ZavorthTransactionPreview } from './ZavorthTransactionPreviewContract.js';
import type { ZavorthTransactionIntentCondition, ZavorthTransactionIntentKind, ZavorthTransactionIntentTargetKind } from './ZavorthTransactionIntentContract.js';
import type { PaymentConnectorMode } from './ZavorthPaymentConnectorContract.js';

export const ZAVORTH_TRANSACTION_JUST_IN_TIME_CONTRACT_VERSION = CONTRACTS.ZAVORTH_TRANSACTION_JUST_IN_TIME;

/**
 * Just-in-time progressive escalation contract.
 *
 * The boss veto on activation rituals is encoded here: there is NO separate
 * "activate live" step. Connector readiness is verified at the point of use,
 * a single unified decision card carries the whole human decision, and the
 * consent → signed security lease → lazy connector promotion → settlement
 * happen as ONE atomic operation with a durable receipt in the existing
 * approval ledger.
 *
 * Intent inference is model-driven: the production model layer resolves any
 * natural language (36 locales, slang, short phrases) into the structured
 * fields below. The plane never keyword-matches free text.
 */
export type ZavorthTransactionJustInTimeRequestInput = {
  /** Natural-language order, in any language. Redacted before anything else. */
  readonly text: string;
  /** Model-inferred structured kind; free text never selects it. */
  readonly kind?: ZavorthTransactionIntentKind;
  /** Model-inferred structured action. */
  readonly actionKind?: ZavorthTransactionActionKind;
  /** Model-inferred structured target kind. */
  readonly targetKind?: ZavorthTransactionIntentTargetKind;
  /** Model-inferred target label (product, merchant, asset...). */
  readonly targetLabel?: string;
  /** Model-inferred destination for value movement (merchant, address, account). */
  readonly destination?: string;
  /** Model-inferred amount. */
  readonly amount?: number;
  /** Model-inferred currency. */
  readonly currency?: string;
  /** Model-inferred execution conditions (e.g. manual confirmation). */
  readonly conditions?: readonly ZavorthTransactionIntentCondition[];
  readonly surface?: string;
  readonly sessionId?: string;
  readonly actorId?: string;
  /** Preferred connector id; resolved lazily when absent. */
  readonly connectorId?: string;
  readonly credentialRef?: string | null;
};

/** Connector readiness, verified at the point of use — never pre-activated. */
export type ZavorthTransactionConnectorReadiness = {
  readonly connectorId: string;
  readonly connectorName: string;
  readonly mode: PaymentConnectorMode;
  readonly supportsLive: boolean;
  readonly credentialReady: boolean;
  /** True when this connector has never settled a real execution before. */
  readonly firstRealExecution: boolean;
  readonly ready: boolean;
  readonly blockers: string[];
  readonly notes: string[];
};

/** Clear, human-readable summary embedded in the unified decision card. */
export type ZavorthTransactionDecisionSummary = {
  readonly actionKind: ZavorthTransactionActionKind;
  readonly targetLabel: string;
  readonly destination: string | null;
  readonly amount: number | null;
  readonly currency: string | null;
  readonly riskLevel: ZavorthTransactionRiskLevel;
  readonly irreversible: boolean;
  readonly connectorId: string;
  readonly connectorName: string;
  readonly connectorMode: PaymentConnectorMode;
  readonly firstRealExecution: boolean;
  readonly reasons: string[];
};

export type ZavorthTransactionJustInTimeRequestStatus =
  | 'decision-card-issued'
  | 'needs-clarification'
  | 'blocked';

export type ZavorthTransactionJustInTimeRequestResult = {
  readonly version: typeof ZAVORTH_TRANSACTION_JUST_IN_TIME_CONTRACT_VERSION;
  readonly decisionId: string;
  readonly createdAt: string;
  /** Decision window deadline (fail-closed; derived from the approval harness TTL). */
  readonly expiresAt: string;
  readonly status: ZavorthTransactionJustInTimeRequestStatus;
  readonly summary: ZavorthTransactionDecisionSummary;
  readonly readiness: ZavorthTransactionConnectorReadiness;
  readonly preview: ZavorthTransactionPreview;
  readonly approvalId: string | null;
  readonly blockers: string[];
  readonly nextSteps: string[];
  readonly safety: {
    readonly noPreActivationStep: true;
    readonly readinessVerifiedAtPointOfUse: true;
    readonly unifiedDecisionCard: true;
    readonly firstExecutionSignaled: boolean;
    readonly externalSideEffects: false;
    readonly liveActionApplied: false;
    readonly liveExecutionAuthorized: false;
    readonly executableNow: false;
  };
};

export type ZavorthTransactionConsentChoice = 'allow' | 'deny';

/** Model-driven consent resolution for natural confirmations in any language. */
export type ZavorthTransactionConsentResolution = {
  readonly resolved: boolean;
  readonly choice: ZavorthTransactionConsentChoice;
  readonly confidence: number;
  readonly reason?: string;
};

/**
 * Port implemented by the model layer (embedding/LLM — the same family as
 * NaturalCapabilityDiscoveryService). The plane defines the contract; there is
 * deliberately NO regex/exact-phrase fallback here: ambiguous text stays
 * pending and asks for clarification.
 */
export interface ZavorthTransactionConsentResolverPort {
  resolveConsent(input: {
    readonly text: string;
    readonly locale?: string;
    readonly decisionSummary: ZavorthTransactionDecisionSummary;
  }): ZavorthTransactionConsentResolution | Promise<ZavorthTransactionConsentResolution>;
}

export type ZavorthTransactionJustInTimeResolveInput = {
  readonly decisionId: string;
  /** One-click structured choice from the card controls. */
  readonly choice?: ZavorthTransactionConsentChoice;
  /** Natural-language confirmation ("sim", "pode mandar", "aprova" — any language). */
  readonly confirmationText?: string;
  readonly locale?: string;
  readonly actorId?: string;
  readonly channel?: string;
};

export type ZavorthTransactionJustInTimeResolveStatus =
  | 'executed'
  | 'denied'
  | 'pending-clarification'
  | 'failed'
  | 'blocked';

export type ZavorthTransactionJustInTimeResolveResult = {
  readonly version: typeof ZAVORTH_TRANSACTION_JUST_IN_TIME_CONTRACT_VERSION;
  readonly decisionId: string;
  readonly resolvedAt: string;
  readonly status: ZavorthTransactionJustInTimeResolveStatus;
  readonly choice: ZavorthTransactionConsentChoice | null;
  /** Approval-harness decision receipt id (TTL fail-closed window). */
  readonly approvalReceiptId: string | null;
  /** Signed approval-ledger entry id — the durable security lease signature. */
  readonly securityLeaseEntryId: string | null;
  /** Connector settlement execution id. */
  readonly executionId: string | null;
  /** Connector settlement receipt (durable, already recorded in the ledger). */
  readonly settlementReceipt: string | null;
  readonly settlementStatus: string | null;
  readonly firstRealExecution: boolean;
  readonly blockers: string[];
  readonly nextSteps: string[];
  readonly safety: {
    readonly consentVerified: boolean;
    readonly securityLeaseSigned: boolean;
    readonly connectorPromotedAtPointOfUse: boolean;
    readonly transactionSettled: boolean;
    readonly durableReceipt: boolean;
    readonly atomicOperation: true;
  };
};

export type ZavorthTransactionJustInTimeContractSnapshot = {
  readonly version: typeof ZAVORTH_TRANSACTION_JUST_IN_TIME_CONTRACT_VERSION;
  readonly summary: string;
  readonly requestStatuses: ZavorthTransactionJustInTimeRequestStatus[];
  readonly resolveStatuses: ZavorthTransactionJustInTimeResolveStatus[];
  readonly invariants: string[];
};

export function buildZavorthTransactionJustInTimeContractSnapshot(): ZavorthTransactionJustInTimeContractSnapshot {
  return {
    version: ZAVORTH_TRANSACTION_JUST_IN_TIME_CONTRACT_VERSION,
    summary:
      'Just-in-time transaction execution: lazy live promotion at the point of use with one unified decision card and atomic consent-to-settlement execution.',
    requestStatuses: ['decision-card-issued', 'needs-clarification', 'blocked'],
    resolveStatuses: ['executed', 'denied', 'pending-clarification', 'failed', 'blocked'],
    invariants: [
      'There is no separate connector activation step: readiness is verified inside the concrete action request.',
      'A single unified decision card carries the whole human decision (action summary, risks, first-execution signaling, 1-click or natural confirmation).',
      'Natural confirmations in any language are resolved by the model layer; ambiguous input fails closed to clarification, never to execution.',
      'Consent, the signed security lease, lazy paper-to-live promotion and settlement happen in one atomic operation.',
      'Every settled or denied decision produces a durable signed receipt in the existing approval ledger.',
      'The first real execution of a connector is signaled transparently on the decision card before it happens.',
      'Live settlement requires the signed consent artifact from the unified card decision; owner phrases and activation rituals are forbidden.',
      'Raw secrets are redacted before any request, card or ledger entry is built.',
    ],
  };
}
