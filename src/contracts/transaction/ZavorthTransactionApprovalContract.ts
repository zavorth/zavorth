import { CONTRACTS } from '../registry.js';
import type {
  ZavorthTransactionConnectorKind,
  ZavorthTransactionPreview,
  ZavorthTransactionPreviewStatus,
} from './ZavorthTransactionPreviewContract.js';
import type {
  ZavorthTransactionActionKind,
  ZavorthTransactionApprovalStatus,
  ZavorthTransactionDecisionStatus,
  ZavorthTransactionRiskLevel,
} from './ZavorthTransactionPlaneContract.js';

export const ZAVORTH_TRANSACTION_APPROVAL_CONTRACT_VERSION = CONTRACTS.ZAVORTH_TRANSACTION_APPROVAL;

export type ZavorthTransactionApprovalDecision = 'approved' | 'rejected';

export type ZavorthTransactionApprovalLedgerEntryKind =
  | 'preview-recorded'
  | 'approval-granted'
  | 'approval-rejected'
  | 'approval-blocked'
  | 'execution-settled';

export type ZavorthTransactionApprovalActor = 'owner' | 'operator' | 'system';

export type ZavorthTransactionApprovalSignatureSource =
  | 'env'
  | 'local-file'
  | 'injected-test-key';

export type ZavorthTransactionApprovalQuoteSnapshot = {
  amount?: number;
  currency?: string;
  quoteStatus: string;
  feeStatus: string;
};

export type ZavorthTransactionApprovalLedgerEntry = {
  version: typeof ZAVORTH_TRANSACTION_APPROVAL_CONTRACT_VERSION;
  id: string;
  createdAt: string;
  kind: ZavorthTransactionApprovalLedgerEntryKind;
  previewId: string;
  approvalId?: string;
  actor: ZavorthTransactionApprovalActor;
  decision?: ZavorthTransactionApprovalDecision;
  approvalStatus: ZavorthTransactionApprovalStatus;
  reason: string;
  previewStatus: ZavorthTransactionPreviewStatus;
  actionKind: ZavorthTransactionActionKind;
  targetLabel: string;
  targetKind: string;
  riskLevel: ZavorthTransactionRiskLevel;
  connectorKind: ZavorthTransactionConnectorKind;
  quote: ZavorthTransactionApprovalQuoteSnapshot;
  policyStatus: ZavorthTransactionDecisionStatus;
  policyBlockers: string[];
  liveActionApplied: false;
  executableNow: false;
  liveExecutionAuthorized: false;
  previousEntryDigest?: string;
  payloadDigest: string;
  signature: string;
  signatureSource: ZavorthTransactionApprovalSignatureSource;
  receipts: string[];
};

/**
 * Durable execution receipt for the just-in-time atomic settle operation.
 * Same signed, digest-chained JSONL ledger as decision entries — this is the
 * receipt trail for consent → security lease → lazy promotion → settlement,
 * and it powers first-real-execution signaling on the unified decision card.
 */
export type ZavorthTransactionExecutionLedgerEntry = {
  version: typeof ZAVORTH_TRANSACTION_APPROVAL_CONTRACT_VERSION;
  id: string;
  createdAt: string;
  kind: 'execution-settled';
  previewId: string;
  approvalId?: string;
  actor: ZavorthTransactionApprovalActor;
  reason: string;
  actionKind: ZavorthTransactionActionKind;
  targetLabel: string;
  riskLevel: ZavorthTransactionRiskLevel;
  connectorId: string;
  connectorMode: 'paper' | 'live';
  executionId: string;
  /** Signed approval-ledger entry id that acted as the security lease. */
  securityLeaseEntryId: string;
  /** Approval-harness decision receipt id (consent proof). */
  approvalReceiptId: string;
  settlementStatus: 'executed' | 'paper_simulated' | 'failed';
  settlementReceipt: string;
  amount: number | null;
  currency: string | null;
  firstRealExecution: boolean;
  liveActionApplied: boolean;
  previousEntryDigest?: string;
  payloadDigest: string;
  signature: string;
  signatureSource: ZavorthTransactionApprovalSignatureSource;
  receipts: string[];
};

export type ZavorthTransactionApprovalDecisionInput = {
  preview: ZavorthTransactionPreview;
  decision: ZavorthTransactionApprovalDecision;
  actor?: ZavorthTransactionApprovalActor;
  reason?: string;
};

export type ZavorthTransactionApprovalLedgerSummary = {
  version: typeof ZAVORTH_TRANSACTION_APPROVAL_CONTRACT_VERSION;
  ledgerFile: string;
  entries: number;
  previewsRecorded: number;
  approvalsGranted: number;
  approvalsRejected: number;
  approvalsBlocked: number;
  executionsSettled: number;
  liveActionsApplied: number;
  executableEntries: number;
  latestEntryId: string | null;
  latestEntryDigest: string | null;
};

export type ZavorthTransactionApprovalContractSnapshot = {
  version: typeof ZAVORTH_TRANSACTION_APPROVAL_CONTRACT_VERSION;
  summary: string;
  ledgerEntryKinds: ZavorthTransactionApprovalLedgerEntryKind[];
  decisions: ZavorthTransactionApprovalDecision[];
  invariants: string[];
};

export function buildZavorthTransactionApprovalContractSnapshot(): ZavorthTransactionApprovalContractSnapshot {
  return {
    version: ZAVORTH_TRANSACTION_APPROVAL_CONTRACT_VERSION,
    summary: 'Signed approval ledger contract for Zavorth Transaction Plane Approval gate.',
    ledgerEntryKinds: ['preview-recorded', 'approval-granted', 'approval-rejected', 'approval-blocked', 'execution-settled'],
    decisions: ['approved', 'rejected'],
    invariants: [
      'Approval ledger entries are append-only JSONL records.',
      'Approving a preview in Approval gate does not execute a transaction.',
      'Approved previews still report liveExecutionAuthorized=false until a later connector execution phase.',
      'Execution-settled entries are signed durable receipts produced only by the atomic just-in-time settle operation.',
      'Blocked or clarification-needed previews cannot become approval-granted.',
      'Every entry includes payload digest, signature and previous-entry digest for auditability.',
      'Raw secrets must never appear in approval ledger entries.',
    ],
  };
}
