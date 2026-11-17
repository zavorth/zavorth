/**
 * Approval Workflow Service — Interface
 *
 * Manages approval chains, request processing, and integration with UnifiedApprovalHarness.
 * Supports sequential and parallel approval flows with idempotency guarantees.
 */

import type {
  OrganizationId,
  ApprovalChain,
  ApprovalChainEntry,
  CreateApprovalChainInput,
  CreateApprovalChainEntryInput,
  ApprovalRequest,
  ApprovalStep,
  OrganizationResult,
} from './OrganizationContracts.js';

export interface ApprovalWorkflowServiceOptions {
  readonly storageRoot?: string;
  readonly approvalHarness?: {
    readonly requestApproval: (input: {
      requestId: string;
      requesterId: string;
      action: string;
      description: string;
      metadata?: Record<string, unknown>;
    }) => Promise<{ approvalId: string; status: 'pending' | 'approved' | 'denied' }>;
    readonly waitForDecision: (approvalId: string, timeoutMs: number) => Promise<'approved' | 'denied' | 'timeout'>;
    readonly cancelApproval: (approvalId: string) => Promise<void>;
  };
}

/**
 * Core interface for approval workflow management.
 * Supports sequential chains, idempotency, and integration with UnifiedApprovalHarness.
 */
export interface IApprovalWorkflowService {
  /**
   * Creates a new approval chain.
   */
  createApprovalChain(input: CreateApprovalChainInput, orgId?: OrganizationId): Promise<OrganizationResult<ApprovalChain>>;

  /**
   * Gets an approval chain by ID within its organization.
   */
  getApprovalChain(orgId: string, chainId: string): Promise<OrganizationResult<ApprovalChain | null>>;

  /**
   * Lists all approval chains in an organization.
   */
  listApprovalChains(orgId: string): Promise<OrganizationResult<readonly ApprovalChain[]>>;

  /**
   * Updates an approval chain.
   */
  updateApprovalChain(orgId: string, chainId: string, input: Partial<CreateApprovalChainInput>): Promise<OrganizationResult<ApprovalChain>>;

  /**
   * Deletes an approval chain.
   * Fails if chain is referenced by active Sparks.
   */
  deleteApprovalChain(orgId: string, chainId: string): Promise<OrganizationResult<void>>;

  /**
   * Adds an entry to an approval chain.
   */
  addChainEntry(chainId: string, entry: CreateApprovalChainEntryInput): Promise<OrganizationResult<ApprovalChainEntry>>;

  /**
   * Removes an entry from an approval chain.
   */
  removeChainEntry(chainId: string, sparkId: string): Promise<OrganizationResult<void>>;

  /**
   * Reorders entries in an approval chain.
   */
  reorderChainEntries(chainId: string, orderedSparkIds: readonly string[]): Promise<OrganizationResult<readonly ApprovalChainEntry[]>>;

  /**
   * Validates that an approval chain has no cycles.
   */
  validateChainNoCycles(chainId: string): Promise<{ valid: boolean; cycle?: readonly string[] }>;

  /**
   * Checks if a Spark's action requires approval.
   * Returns the applicable chain and whether approval is required.
   */
  requiresApproval(sparkId: string, action: string): Promise<{
    required: boolean;
    chainId?: string;
    chainName?: string;
    reason?: string;
  }>;

  /**
   * Submits an approval request for a Spark action.
   * Creates the request, initiates the approval chain via UnifiedApprovalHarness.
   * Idempotent: same idempotencyKey returns existing request.
   */
  requestApproval(input: {
    sparkId: string;
    action: string;
    description: string;
    idempotencyKey: string;
    metadata?: Record<string, unknown>;
  }): Promise<OrganizationResult<ApprovalRequest>>;

  /**
   * Gets the status of an approval request.
   */
  getApprovalRequest(requestId: string): Promise<OrganizationResult<ApprovalRequest | null>>;

  /**
   * Gets pending approval requests for a specific approver.
   */
  getPendingApprovalsForApprover(approverSparkId: string): Promise<OrganizationResult<readonly ApprovalRequest[]>>;

  /**
   * Gets all pending approval requests for an organization.
   */
  getPendingApprovals(orgId: string): Promise<OrganizationResult<readonly ApprovalRequest[]>>;

  /**
   * Approves a pending request.
   * Advances the chain or completes the request.
   */
  approveRequest(input: {
    requestId: string;
    approverSparkId: string;
    reason?: string;
  }): Promise<OrganizationResult<ApprovalRequest>>;

  /**
   * Denies a pending request.
   * Terminates the chain.
   */
  denyRequest(input: {
    requestId: string;
    approverSparkId: string;
    reason: string;
  }): Promise<OrganizationResult<ApprovalRequest>>;

  /**
   * Cancels a pending request (by requester).
   */
  cancelRequest(requestId: string, requesterSparkId: string): Promise<OrganizationResult<void>>;

  /**
   * Resolves the full approval chain for a Spark.
   * Returns the chain entries in order with their status.
   */
  resolveApprovalChain(sparkId: string): Promise<OrganizationResult<{
    chainId: string;
    chainName: string;
    entries: readonly {
      sparkId: string;
      roleId?: string;
      required: boolean;
      status: 'pending' | 'approved' | 'denied' | 'skipped';
    }[];
  }>>;

  /**
   * Gets all approval requests for a specific Spark.
   */
  getSparkApprovalHistory(sparkId: string, limit?: number): Promise<OrganizationResult<readonly ApprovalRequest[]>>;

  /**
   * Gets approval statistics for an organization.
   */
  getApprovalStats(orgId: string, from: string, to: string): Promise<OrganizationResult<{
    totalRequests: number;
    approved: number;
    denied: number;
    expired: number;
    avgDecisionTimeMs: number;
    approvalRate: number;
  }>>;
}

/**
 * Factory type for creating ApprovalWorkflowService instances.
 * Implementation will be provided when application service is created.
 */
export interface ApprovalWorkflowServiceFactory {
  create(options?: ApprovalWorkflowServiceOptions): Promise<IApprovalWorkflowService>;
}

// Factory function - implementation will be provided when application service is created
// export async function createApprovalWorkflowService(
//   options?: ApprovalWorkflowServiceOptions
// ): Promise<IApprovalWorkflowService> {
//   const { ApprovalWorkflowService } = await import('../../application/services/ApprovalWorkflowService.js');
//   return new ApprovalWorkflowService(options);
// }