import { CONTRACTS } from '../../../../contracts/registry.js';
import type { ZavorthApprovalActionCardsUxSnapshot } from './ZavorthApprovalActionCardsUxContract.js';
import type { ZavorthVisualReceiptUxSnapshot } from './ZavorthVisualReceiptUxContract.js';

export const ZAVORTH_APPROVAL_RECEIPT_TRUST_UX_CONTRACT_VERSION = CONTRACTS.ZAVORTH_APPROVAL_RECEIPT_TRUST_UX;

export type ZavorthApprovalReceiptTrustUxSnapshot = {
  contractVersion: typeof ZAVORTH_APPROVAL_RECEIPT_TRUST_UX_CONTRACT_VERSION;
  schemaVersion: 1;
  surface: 'approval-receipt-trust-ux';
  generatedAt: string;
  status: 'ready' | 'attention' | 'blocked';
  summary: {
    pendingApprovals: number;
    receiptCards: number;
    highRiskApprovals: number;
    rollbackAvailable: number;
    rawSecretsSerialized: false;
  };
  simpleMode: {
    headline: string;
    primaryText: string;
    decisionHint: string;
  };
  advancedMode: {
    visibleByDefault: false;
    policyBrokerRequired: true;
    trustPlaneActive: true;
    exactScopeRequired: true;
    receiptRequired: true;
    rollbackEvidenceRequiredForMutations: true;
  };
  decisionFlow: {
    previewFirst: true;
    approveOnceEndpoint: '/api/v1/approvals/:id/approve';
    denyEndpoint: '/api/v1/approvals/:id/deny';
    receiptEndpoint: '/api/v1/receipts';
    approvalDoesNotExecuteTargetAction: true;
    targetActionRequiresRuntimeGate: true;
  };
  cards: ZavorthApprovalActionCardsUxSnapshot['cards'];
  receipts: ZavorthVisualReceiptUxSnapshot['cards'];
  safety: {
    zavorthControlCanExecuteTargetAction: false;
    zavorthControlCanResolveApprovalOnlyThroughGateway: true;
    approvalScopedToExactAction: true;
    rawSecretsSerialized: false;
    isPrivilegedSurface: false;
  };
  nextAction: string;
};
