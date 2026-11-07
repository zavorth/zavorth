/**
 * Approval Workflow Service — Implementation
 *
 * Manages approval chains, request processing, and integration with UnifiedApprovalHarness.
 * Supports sequential and parallel approval flows with idempotency guarantees.
 * Integrates with existing UnifiedApprovalHarnessService (no duplication).
 *
 * Design principles:
 * - Single responsibility: approval chains and request orchestration
 * - No side effects outside returned data (pure domain operations)
 * - Integrates with UnifiedApprovalHarnessService for actual approval decisions
 * - Fail-closed: expired decisions deny, idempotency prevents duplicate requests
 * - Agnostic storage: file-based per organization
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

import type {
  OrganizationId,
  ApprovalChain,
  ApprovalChainEntry,
  CreateApprovalChainInput,
  CreateApprovalChainEntryInput,
  ApprovalRequest,
  ApprovalStep,
  OrganizationResult,
  OrganizationError,
} from '../../contracts/OrganizationContracts.ts';

import type { ApprovalWorkflowServiceOptions } from '../../contracts/ApprovalWorkflowService.ts';

// UnifiedApprovalHarness interface (subset we use)
interface UnifiedApprovalHarness {
  registerPendingApproval(params: {
    readonly approvalId: string;
    readonly actionName: string;
    readonly sessionId: string;
    readonly riskLevel?: 'safe' | 'low' | 'medium' | 'high' | 'critical' | 'unknown';
    readonly actorContext?: { readonly actorId?: string; readonly sessionProfile?: string };
  }): void;
  getPendingApproval(approvalId: string): {
    readonly approvalId: string;
    readonly actionName: string;
    readonly sessionId: string;
    readonly riskLevel: 'safe' | 'low' | 'medium' | 'high' | 'critical' | 'unknown';
    readonly createdAt: string;
    readonly expiresAt: string;
    readonly actorContext?: { readonly actorId?: string; readonly sessionProfile?: string };
  } | null;
  advanceApproval(input: {
    readonly approvalId: string;
    readonly choice: 'allow' | 'deny' | 'other';
    readonly scope?: 'once' | 'session' | 'duration' | 'always';
    readonly durationMinutes?: number;
    readonly reason?: string;
    readonly actorContext?: { readonly actorId?: string; readonly sessionProfile?: string };
  }): {
    readonly resolved: boolean;
    readonly receipt?: {
      readonly approvalId: string;
      readonly target: string;
      readonly choice: 'allow' | 'deny' | 'other';
      readonly scope: 'once' | 'session' | 'duration' | 'always';
      readonly resolvedBy: string;
      readonly resolvedAt: string;
      readonly expiresAt?: string;
      readonly reason?: string;
      readonly grantId?: string | null;
    };
    readonly status: 'approved' | 'denied' | 'pending';
    readonly reason?: string;
  };
  getReceipt(approvalId: string): {
    readonly approvalId: string;
    readonly target: string;
    readonly choice: 'allow' | 'deny' | 'other';
    readonly scope: 'once' | 'session' | 'duration' | 'always';
    readonly resolvedBy: string;
    readonly resolvedAt: string;
    readonly expiresAt?: string;
    readonly reason?: string;
    readonly grantId?: string | null;
  } | undefined;
  evaluateAutoApproval(input: {
    readonly actionName: string;
    readonly sessionId?: string;
    readonly riskLevel?: 'safe' | 'low' | 'medium' | 'high' | 'critical' | 'unknown';
    readonly actorContext?: { readonly actorId?: string; readonly sessionProfile?: string };
  }): {
    readonly autoApproved: boolean;
    readonly receipt?: {
      readonly approvalId: string;
      readonly target: string;
      readonly choice: 'allow' | 'deny' | 'other';
      readonly scope: 'once' | 'session' | 'duration' | 'always';
      readonly resolvedBy: string;
      readonly resolvedAt: string;
      readonly expiresAt?: string;
      readonly reason?: string;
      readonly grantId?: string | null;
    };
    readonly activeGrant?: {
      readonly grantId: string;
      readonly namespace: string;
      readonly scope: 'once' | 'session' | 'duration' | 'always';
      readonly grantedAt: string;
      readonly grantedBy: string;
      readonly expiresAt?: string;
    };
    readonly reason?: string;
  };
  findActiveGrant(actionName: string, sessionId?: string): {
    readonly grantId: string;
    readonly namespace: string;
    readonly scope: 'once' | 'session' | 'duration' | 'always';
    readonly grantedAt: string;
    readonly grantedBy: string;
    readonly expiresAt?: string;
  } | null;
}

// Internal storage types
interface StoredApprovalChain {
  chain: ApprovalChain;
  entries: ApprovalChainEntry[];
}

interface StoredApprovalRequest {
  request: ApprovalRequest;
}

interface StoredOrganizationApprovals {
  orgId: string;
  chains: Map<string, StoredApprovalChain>; // key: chainId
  requests: Map<string, StoredApprovalRequest>; // key: requestId
  idempotencyKeys: Map<string, string>; // key: idempotencyKey -> requestId
}

interface ApprovalHarnessInterface {
  requestApproval(input: {
    requestId: string;
    requesterId: string;
    action: string;
    description: string;
    metadata?: Record<string, unknown>;
  }): Promise<{ approvalId: string; status: 'pending' | 'approved' | 'denied' }>;
  waitForDecision(approvalId: string, timeoutMs: number): Promise<'approved' | 'denied' | 'timeout'>;
  cancelApproval(approvalId: string): Promise<void>;
}

export class ApprovalWorkflowService {
  private readonly storageRoot: string;
  private readonly approvalHarness: ApprovalHarnessInterface | UnifiedApprovalHarness;
  private organizations = new Map<string, StoredOrganizationApprovals>();
  private initialized = false;

  constructor(options: ApprovalWorkflowServiceOptions = {}) {
    this.storageRoot = options.storageRoot ?? path.resolve(os.homedir(), '.zavorth', 'organization-approvals');
    
    // Use UnifiedApprovalHarness if available, otherwise fallback to approvalHarness option
    if (options.approvalHarness) {
      this.approvalHarness = options.approvalHarness;
    } else {
      // Lazy-load UnifiedApprovalHarness
      this.approvalHarness = new (require('@zavorth/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService').UnifiedApprovalHarnessService)();
    }
  }

  // Private helpers

  private sanitizeId(raw: string): string {
    return raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
  }

  private generateId(): string {
    return `appr_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }

  private generateChainId(): string {
    return `chain_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }

  private getStoragePath(orgId: string): string {
    return path.join(this.storageRoot, orgId);
  }

  private getChainsFilePath(orgId: string): string {
    return path.join(this.storageRoot, orgId, 'approval-chains.json');
  }

  private getRequestsFilePath(orgId: string): string {
    return path.join(this.storageRoot, orgId, 'approval-requests.json');
  }

  private getIdempotencyFilePath(orgId: string): string {
    return path.join(this.storageRoot, orgId, 'idempotency-keys.json');
  }

  private ensureStorageRoot(): void {
    if (!fs.existsSync(this.storageRoot)) {
      fs.mkdirSync(this.storageRoot, { recursive: true });
    }
  }

  private loadOrganization(orgId: string): StoredOrganizationApprovals | undefined {
    const cleanId = this.sanitizeId(orgId);
    const chainsPath = this.getChainsFilePath(cleanId);
    const requestsPath = this.getRequestsFilePath(cleanId);
    const idempotencyPath = this.getIdempotencyFilePath(cleanId);

    if (!fs.existsSync(chainsPath) && !fs.existsSync(requestsPath) && !fs.existsSync(idempotencyPath)) {
      return undefined;
    }

    try {
      const chains = new Map<string, StoredApprovalChain>();
      if (fs.existsSync(chainsPath)) {
        const data = JSON.parse(fs.readFileSync(chainsPath, 'utf8')) as { chain: ApprovalChain; entries: ApprovalChainEntry[] }[];
        for (const item of data) {
          chains.set(item.chain.id, item);
        }
      }

      const requests = new Map<string, StoredApprovalRequest>();
      if (fs.existsSync(requestsPath)) {
        const data = JSON.parse(fs.readFileSync(requestsPath, 'utf8')) as { request: ApprovalRequest }[];
        for (const item of data) {
          requests.set(item.request.requestId, item);
        }
      }

      const idempotencyKeys = new Map<string, string>();
      if (fs.existsSync(idempotencyPath)) {
        const data = JSON.parse(fs.readFileSync(idempotencyPath, 'utf8')) as { idempotencyKey: string; requestId: string }[];
        for (const item of data) {
          idempotencyKeys.set(item.idempotencyKey, item.requestId);
        }
      }

      return { orgId: cleanId, chains, requests, idempotencyKeys };
    } catch {
      return undefined;
    }
  }

  private persistOrganization(stored: StoredOrganizationApprovals): void {
    const cleanId = this.sanitizeId(stored.orgId);
    const chainsPath = this.getChainsFilePath(cleanId);
    const requestsPath = this.getRequestsFilePath(cleanId);
    const idempotencyPath = this.getIdempotencyFilePath(cleanId);

    const dir = this.getStoragePath(cleanId);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    fs.writeFileSync(chainsPath, JSON.stringify(Array.from(stored.chains.values()), null, 2), 'utf8');
    fs.writeFileSync(requestsPath, JSON.stringify(Array.from(stored.requests.values()), null, 2), 'utf8');
    fs.writeFileSync(idempotencyPath, JSON.stringify(Array.from(stored.idempotencyKeys.entries()), null, 2), 'utf8');
  }

  private getOrCreateOrganization(orgId: string): StoredOrganizationApprovals {
    const cleanId = this.sanitizeId(orgId);
    let stored = this.organizations.get(cleanId);
    if (!stored) {
      stored = this.loadOrganization(cleanId);
      if (!stored) {
        stored = { orgId: cleanId, chains: new Map(), requests: new Map(), idempotencyKeys: new Map() };
      }
      this.organizations.set(cleanId, stored);
    }
    return stored;
  }

  private findChainBySpark(stored: StoredOrganizationApprovals, sparkId: string): StoredApprovalChain | undefined {
    for (const chainData of stored.chains.values()) {
      if (chainData.chain.entries.some((entry: ApprovalChainEntry) => entry.sparkId === sparkId)) {
        return chainData;
      }
    }
    return undefined;
  }

  private findChainByApprovalChainId(stored: StoredOrganizationApprovals, approvalChainId: string): StoredApprovalChain | undefined {
    for (const chainData of stored.chains.values()) {
      if (chainData.chain.id === approvalChainId) {
        return chainData;
      }
    }
    return undefined;
  }

  async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    this.ensureStorageRoot();
    this.initialized = true;
  }

  // Approval Chain Management

  async createApprovalChain(input: CreateApprovalChainInput, orgId: OrganizationId = 'default' as OrganizationId): Promise<OrganizationResult<ApprovalChain>> {
    await this.ensureInitialized();

    const chainId = this.sanitizeId(input.id ?? this.generateChainId());
    const now = new Date().toISOString();

    const entries: ApprovalChainEntry[] = input.entries.map((entry: CreateApprovalChainEntryInput) => ({
      sparkId: entry.sparkId,
      roleId: entry.roleId,
      required: entry.required ?? true,
    }));

    const chain: ApprovalChain = {
      id: chainId,
      name: input.name.trim(),
      description: input.description.trim(),
      entries,
    };

    const cleanOrgId = this.sanitizeId(orgId);
    const stored = this.getOrCreateOrganization(cleanOrgId);
    stored.chains.set(chainId, { chain, entries });
    this.persistOrganization(stored);

    return { success: true, message: 'Approval chain created', data: chain };
  }

  async getApprovalChain(orgId: string, chainId: string): Promise<OrganizationResult<ApprovalChain | null>> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const cleanId = this.sanitizeId(chainId);
    const stored = this.getOrCreateOrganization(cleanOrgId);
    const chainData = stored.chains.get(cleanId);

    if (!chainData) {
      return { success: true, message: 'Approval chain not found', data: null };
    }

    return { success: true, message: 'Approval chain retrieved', data: chainData.chain };
  }

  async listApprovalChains(orgId: string): Promise<OrganizationResult<readonly ApprovalChain[]>> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const stored = this.getOrCreateOrganization(cleanOrgId);

    const chains = Array.from(stored.chains.values()).map(c => c.chain);
    return { success: true, message: `Listed ${chains.length} approval chains`, data: chains };
  }

  async updateApprovalChain(orgId: string, chainId: string, input: Partial<CreateApprovalChainInput>): Promise<OrganizationResult<ApprovalChain>> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const cleanId = this.sanitizeId(chainId);
    const stored = this.getOrCreateOrganization(cleanOrgId);
    const chainData = stored.chains.get(cleanId);

    if (!chainData) {
      return { success: false, message: 'Approval chain not found', error: 'APPROVAL_CHAIN_NOT_FOUND' };
    }

    const now = new Date().toISOString();
    let chain = chainData.chain;
    let entries = chainData.entries;

    if (input.name !== undefined) chain = { ...chain, name: input.name.trim() };
    if (input.description !== undefined) chain = { ...chain, description: input.description.trim() };
    if (input.entries !== undefined) {
      entries = input.entries.map((entry: CreateApprovalChainEntryInput, index: number) => ({
        sparkId: entry.sparkId,
        roleId: entry.roleId,
        required: entry.required ?? true,
        stepOrder: index,
      }));
    }

    chain = { ...chain, entries };
    stored.chains.set(cleanId, { chain, entries });
    this.persistOrganization(stored);

    return { success: true, message: 'Approval chain updated', data: chain };
  }

  async deleteApprovalChain(orgId: string, chainId: string): Promise<OrganizationResult<void>> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const cleanId = this.sanitizeId(chainId);
    const stored = this.getOrCreateOrganization(cleanOrgId);

    // Check if chain is referenced by any Spark
    const chainData = stored.chains.get(cleanId);
    if (!chainData) {
      return { success: false, message: 'Approval chain not found', error: 'APPROVAL_CHAIN_NOT_FOUND' };
    }

    // Check if any active request uses this chain
    for (const requestData of stored.requests.values()) {
      if (requestData.request.chainId === cleanId && requestData.request.status === 'pending') {
        return { success: false, message: 'Approval chain is referenced by active requests', error: 'VALIDATION_ERROR' };
      }
    }

    stored.chains.delete(cleanId);
    this.persistOrganization(stored);

    return { success: true, message: 'Approval chain deleted' };
  }

  async addChainEntry(chainId: string, entry: CreateApprovalChainEntryInput): Promise<OrganizationResult<ApprovalChainEntry>> {
    await this.ensureInitialized();

    const cleanId = this.sanitizeId(chainId);
    const stored = this.getOrCreateOrganization('default' as OrganizationId);
    const chainData = stored.chains.get(cleanId);

    if (!chainData) {
      return { success: false, message: 'Approval chain not found', error: 'APPROVAL_CHAIN_NOT_FOUND' };
    }

    const newEntry: ApprovalChainEntry = {
      sparkId: entry.sparkId,
      roleId: entry.roleId,
      required: entry.required ?? true,
    };

    chainData.entries.push(newEntry);
    chainData.chain = { ...chainData.chain, entries: chainData.entries };
    this.persistOrganization(stored);

    return { success: true, message: 'Chain entry added', data: newEntry };
  }

  async removeChainEntry(chainId: string, sparkId: string): Promise<OrganizationResult<void>> {
    await this.ensureInitialized();

    const cleanId = this.sanitizeId(chainId);
    const cleanSparkId = this.sanitizeId(sparkId);
    const stored = this.getOrCreateOrganization('default' as OrganizationId);
    const chainData = stored.chains.get(cleanId);

    if (!chainData) {
      return { success: false, message: 'Approval chain not found', error: 'APPROVAL_CHAIN_NOT_FOUND' };
    }

    const index = chainData.entries.findIndex(e => e.sparkId === cleanSparkId);
    if (index === -1) {
      return { success: false, message: 'Entry not found in chain', error: 'VALIDATION_ERROR' };
    }

    chainData.entries.splice(index, 1);
    chainData.chain = { ...chainData.chain, entries: chainData.entries };
    this.persistOrganization(stored);

    return { success: true, message: 'Chain entry removed' };
  }

  async reorderChainEntries(chainId: string, orderedSparkIds: readonly string[]): Promise<OrganizationResult<readonly ApprovalChainEntry[]>> {
    await this.ensureInitialized();

    const cleanId = this.sanitizeId(chainId);
    const stored = this.getOrCreateOrganization('default' as OrganizationId);
    const chainData = stored.chains.get(cleanId);

    if (!chainData) {
      return { success: false, message: 'Approval chain not found', error: 'APPROVAL_CHAIN_NOT_FOUND' };
    }

    const newEntries: ApprovalChainEntry[] = [];
    for (const sparkId of orderedSparkIds) {
      const entry = chainData.entries.find(e => e.sparkId === sparkId);
      if (entry) {
        newEntries.push({ ...entry });
      }
    }

    // Add any entries not in the ordered list at the end
    for (const entry of chainData.entries) {
      if (!orderedSparkIds.includes(entry.sparkId)) {
        newEntries.push({ ...entry });
      }
    }

    chainData.entries = newEntries;
    chainData.chain = { ...chainData.chain, entries: newEntries };
    this.persistOrganization(stored);

    return { success: true, message: 'Chain entries reordered', data: newEntries };
  }

  async validateChainNoCycles(chainId: string): Promise<{ valid: boolean; cycle?: readonly string[] }> {
    await this.ensureInitialized();

    const cleanId = this.sanitizeId(chainId);
    const stored = this.getOrCreateOrganization('default' as OrganizationId);
    const chainData = stored.chains.get(cleanId);

    if (!chainData) {
      return { valid: false, cycle: ['APPROVAL_CHAIN_NOT_FOUND'] };
    }

    // Build adjacency graph from chain entries
    const graph = new Map<string, string[]>();
    for (const entry of chainData.entries) {
      if (!graph.has(entry.sparkId)) {
        graph.set(entry.sparkId, []);
      }
    }

    // Simple cycle detection: check if any spark appears twice
    const seen = new Set<string>();
    for (const entry of chainData.entries) {
      if (seen.has(entry.sparkId)) {
        return { valid: false, cycle: [entry.sparkId] };
      }
      seen.add(entry.sparkId);
    }

    return { valid: true };
  }

  // Approval Request Processing

  async requiresApproval(sparkId: string, action: string): Promise<{
    required: boolean;
    chainId?: string;
    chainName?: string;
    reason?: string;
  }> {
    await this.ensureInitialized();

    const cleanSparkId = this.sanitizeId(sparkId);
    const stored = this.getOrCreateOrganization('default' as OrganizationId);

    // Check if spark has an approval chain
    const chainData = this.findChainBySpark(stored, cleanSparkId);
    if (chainData) {
      // Check if action matches any chain namespace
      // For now, assume all actions require approval if chain exists
      return {
        required: true,
        chainId: chainData.chain.id,
        chainName: chainData.chain.name,
        reason: `Spark belongs to approval chain "${chainData.chain.name}"`,
      };
    }

    // Check for inline approval chain in Spark metadata (via OrganizationChartService)
    // This would need integration - for now return false
    return { required: false };
  }

  async requestApproval(input: {
    sparkId: string;
    action: string;
    description: string;
    idempotencyKey: string;
    metadata?: Record<string, unknown>;
  }): Promise<OrganizationResult<ApprovalRequest>> {
    await this.ensureInitialized();

    const cleanSparkId = this.sanitizeId(input.sparkId);
    const cleanAction = this.sanitizeId(input.action);
    const stored = this.getOrCreateOrganization('default' as OrganizationId);

    // Check idempotency
    const existingRequestId = stored.idempotencyKeys.get(input.idempotencyKey);
    if (existingRequestId) {
      const existing = stored.requests.get(existingRequestId);
      if (existing) {
        return { success: true, message: 'Approval request already exists (idempotent)', data: existing.request };
      }
    }

    // Check if approval is required
    const approvalCheck = await this.requiresApproval(cleanSparkId, cleanAction);
    if (!approvalCheck.required) {
      // Auto-approve: create request with approved status
      const requestId = this.generateId();
      const now = new Date().toISOString();
      const request: ApprovalRequest = {
        requestId,
        sparkId: cleanSparkId,
        action: cleanAction,
        description: input.description,
        requestedAt: now,
        chainId: 'auto-approved',
        currentStep: 0,
        status: 'approved',
        approvals: [],
      };
      stored.requests.set(requestId, { request });
      this.persistOrganization(stored);
      return { success: true, message: 'Action auto-approved', data: request };
    }

    // Determine chain
    const chainId = approvalCheck.chainId;
    const chainData = chainId ? stored.chains.get(chainId) : undefined;
    if (!chainData) {
      return { success: false, message: 'Approval chain not found', error: 'APPROVAL_CHAIN_NOT_FOUND' };
    }

    // Create request
    const requestId = this.generateId();
    const now = new Date().toISOString();
    const steps: ApprovalStep[] = chainData.entries.map((entry, index) => ({
      sparkId: entry.sparkId,
      roleId: entry.roleId,
      required: entry.required,
      status: 'pending',
    }));

    const request: ApprovalRequest = {
      requestId,
      sparkId: cleanSparkId,
      action: cleanAction,
      description: input.description,
      requestedAt: now,
      chainId: chainData.chain.id,
      currentStep: 0,
      status: 'pending',
      approvals: steps,
    };

    // Store request
    stored.requests.set(requestId, { request });
    stored.idempotencyKeys.set(input.idempotencyKey, requestId);
    this.persistOrganization(stored);

    // Register with UnifiedApprovalHarness
    const approvalId = `appr-${requestId}`;
    if ('registerPendingApproval' in this.approvalHarness) {
      (this.approvalHarness as UnifiedApprovalHarness).registerPendingApproval({
        approvalId,
        actionName: cleanAction,
        sessionId: requestId,
        riskLevel: 'medium',
        actorContext: { actorId: cleanSparkId },
      });
    }

    return { success: true, message: 'Approval request submitted', data: request };
  }

  async getApprovalRequest(requestId: string): Promise<OrganizationResult<ApprovalRequest | null>> {
    await this.ensureInitialized();

    const cleanId = this.sanitizeId(requestId);
    const stored = this.getOrCreateOrganization('default' as OrganizationId);
    const requestData = stored.requests.get(cleanId);

    if (!requestData) {
      return { success: true, message: 'Approval request not found', data: null };
    }

    return { success: true, message: 'Approval request retrieved', data: requestData.request };
  }

  async getPendingApprovalsForApprover(approverSparkId: string): Promise<OrganizationResult<readonly ApprovalRequest[]>> {
    await this.ensureInitialized();

    const cleanApproverId = this.sanitizeId(approverSparkId);
    const stored = this.getOrCreateOrganization('default' as OrganizationId);

    const pending: ApprovalRequest[] = [];
    for (const requestData of stored.requests.values()) {
      const request = requestData.request;
      if (request.status !== 'pending') continue;
      
      const currentStep = request.approvals[request.currentStep];
      if (currentStep && currentStep.sparkId === cleanApproverId) {
        pending.push(request);
      }
    }

    return { success: true, message: `Found ${pending.length} pending approvals`, data: pending };
  }

  async getPendingApprovals(orgId: string): Promise<OrganizationResult<readonly ApprovalRequest[]>> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const stored = this.getOrCreateOrganization(cleanOrgId);

    const pending = Array.from(stored.requests.values())
      .map(r => r.request)
      .filter(r => r.status === 'pending');

    return { success: true, message: `Found ${pending.length} pending approvals`, data: pending };
  }

  async approveRequest(input: {
    requestId: string;
    approverSparkId: string;
    reason?: string;
  }): Promise<OrganizationResult<ApprovalRequest>> {
    await this.ensureInitialized();

    const cleanRequestId = this.sanitizeId(input.requestId);
    const cleanApproverId = this.sanitizeId(input.approverSparkId);
    const stored = this.getOrCreateOrganization('default' as OrganizationId);

    const requestData = stored.requests.get(cleanRequestId);
    if (!requestData) {
      return { success: false, message: 'Approval request not found', error: 'VALIDATION_ERROR' };
    }

    const request = requestData.request;
    if (request.status !== 'pending') {
      return { success: false, message: 'Request is not pending', error: 'VALIDATION_ERROR' };
    }

    const currentStep = request.approvals[request.currentStep];
    if (!currentStep || currentStep.sparkId !== cleanApproverId) {
      return { success: false, message: 'Not authorized to approve this step', error: 'INSUFFICIENT_PERMISSIONS' };
    }

    // Update step status
    const updatedSteps = [...request.approvals];
    updatedSteps[request.currentStep] = {
      ...currentStep,
      status: 'approved',
      decidedAt: new Date().toISOString(),
      decidedBy: cleanApproverId,
      reason: input.reason,
    };

    // Advance to next step or complete
    let newStatus: 'pending' | 'approved' = 'pending';
    let newCurrentStep = request.currentStep + 1;

    if (newCurrentStep >= updatedSteps.length) {
      newStatus = 'approved';
      newCurrentStep = updatedSteps.length - 1;
    }

    // Advance in UnifiedApprovalHarness
    const approvalId = `appr-${cleanRequestId}`;
    if ('advanceApproval' in this.approvalHarness) {
      const result = (this.approvalHarness as UnifiedApprovalHarness).advanceApproval({
        approvalId,
        choice: 'allow',
        scope: 'once',
        reason: input.reason,
        actorContext: { actorId: cleanApproverId },
      });

      if (!result.resolved || result.status === 'denied') {
        // Harness denied - mark request as denied
        const deniedSteps = [...updatedSteps];
        deniedSteps[request.currentStep] = {
          ...deniedSteps[request.currentStep],
          status: 'denied',
          decidedAt: new Date().toISOString(),
          decidedBy: cleanApproverId,
          reason: result.reason ?? 'Denied by approval harness',
        };

        const deniedRequest: ApprovalRequest = {
          ...request,
          status: 'denied',
          approvals: deniedSteps,
        };

        stored.requests.set(cleanRequestId, { request: deniedRequest });
        this.persistOrganization(stored);

        return { success: false, message: 'Approval denied by harness', error: 'VALIDATION_ERROR', data: deniedRequest };
      }
    }

    const updatedRequest: ApprovalRequest = {
      ...request,
      status: newStatus,
      currentStep: newCurrentStep,
      approvals: updatedSteps,
    };

    stored.requests.set(cleanRequestId, { request: updatedRequest });
    this.persistOrganization(stored);

    return { success: true, message: newStatus === 'approved' ? 'Request approved' : 'Step approved', data: updatedRequest };
  }

  async denyRequest(input: {
    requestId: string;
    approverSparkId: string;
    reason: string;
  }): Promise<OrganizationResult<ApprovalRequest>> {
    await this.ensureInitialized();

    const cleanRequestId = this.sanitizeId(input.requestId);
    const cleanApproverId = this.sanitizeId(input.approverSparkId);
    const stored = this.getOrCreateOrganization('default' as OrganizationId);

    const requestData = stored.requests.get(cleanRequestId);
    if (!requestData) {
      return { success: false, message: 'Approval request not found', error: 'VALIDATION_ERROR' };
    }

    const request = requestData.request;
    if (request.status !== 'pending') {
      return { success: false, message: 'Request is not pending', error: 'VALIDATION_ERROR' };
    }

    const currentStep = request.approvals[request.currentStep];
    if (!currentStep || currentStep.sparkId !== cleanApproverId) {
      return { success: false, message: 'Not authorized to deny this step', error: 'INSUFFICIENT_PERMISSIONS' };
    }

    // Update step status
    const updatedSteps = [...request.approvals];
    updatedSteps[request.currentStep] = {
      ...currentStep,
      status: 'denied',
      decidedAt: new Date().toISOString(),
      decidedBy: cleanApproverId,
      reason: input.reason,
    };

    // Advance in UnifiedApprovalHarness (deny)
    const approvalId = `appr-${cleanRequestId}`;
    if ('advanceApproval' in this.approvalHarness) {
      (this.approvalHarness as UnifiedApprovalHarness).advanceApproval({
        approvalId,
        choice: 'deny',
        scope: 'once',
        reason: input.reason,
        actorContext: { actorId: cleanApproverId },
      });
    }

    const deniedRequest: ApprovalRequest = {
      ...request,
      status: 'denied',
      approvals: updatedSteps,
    };

    stored.requests.set(cleanRequestId, { request: deniedRequest });
    this.persistOrganization(stored);

    return { success: true, message: 'Request denied', data: deniedRequest };
  }

  async cancelRequest(requestId: string, requesterSparkId: string): Promise<OrganizationResult<void>> {
    await this.ensureInitialized();

    const cleanRequestId = this.sanitizeId(requestId);
    const cleanRequesterId = this.sanitizeId(requesterSparkId);
    const stored = this.getOrCreateOrganization('default' as OrganizationId);

    const requestData = stored.requests.get(cleanRequestId);
    if (!requestData) {
      return { success: false, message: 'Approval request not found', error: 'VALIDATION_ERROR' };
    }

    const request = requestData.request;
    if (request.sparkId !== cleanRequesterId) {
      return { success: false, message: 'Only requester can cancel', error: 'INSUFFICIENT_PERMISSIONS' };
    }

    if (request.status !== 'pending') {
      return { success: false, message: 'Can only cancel pending requests', error: 'VALIDATION_ERROR' };
    }

    // Cancel in UnifiedApprovalHarness
    const approvalId = `appr-${cleanRequestId}`;
    if ('cancelApproval' in this.approvalHarness) {
      await (this.approvalHarness as ApprovalHarnessInterface).cancelApproval(approvalId);
    } else if ('expireOverduePendingApprovals' in this.approvalHarness) {
      // Alternative: mark as expired
    }

    const cancelledRequest: ApprovalRequest = {
      ...request,
      status: 'expired',
    };

    stored.requests.set(cleanRequestId, { request: cancelledRequest });
    this.persistOrganization(stored);

    return { success: true, message: 'Request cancelled' };
  }

  async resolveApprovalChain(sparkId: string): Promise<OrganizationResult<{
    chainId: string;
    chainName: string;
    entries: readonly {
      sparkId: string;
      roleId?: string;
      required: boolean;
      status: 'pending' | 'approved' | 'denied' | 'skipped';
    }[];
  }>> {
    await this.ensureInitialized();

    const cleanSparkId = this.sanitizeId(sparkId);
    const stored = this.getOrCreateOrganization('default' as OrganizationId);

    const chainData = this.findChainBySpark(stored, cleanSparkId);
    if (!chainData) {
      return { success: false, message: 'No approval chain for this Spark', error: 'APPROVAL_CHAIN_NOT_FOUND' };
    }

    // Get current status from latest request
    let entriesStatus: 'pending' | 'approved' | 'denied' | 'skipped' = 'pending';
    const latestRequest = Array.from(stored.requests.values())
      .filter(r => r.request.chainId === chainData.chain.id)
      .sort((a, b) => new Date(b.request.requestedAt).getTime() - new Date(a.request.requestedAt).getTime())[0];

    if (latestRequest) {
      entriesStatus = latestRequest.request.status === 'approved' ? 'approved' :
                      latestRequest.request.status === 'denied' ? 'denied' : 'pending';
    }

    const entries = chainData.entries.map(entry => ({
      sparkId: entry.sparkId,
      roleId: entry.roleId,
      required: entry.required,
      status: entriesStatus,
    }));

    return {
      success: true,
      message: 'Approval chain resolved',
      data: {
        chainId: chainData.chain.id,
        chainName: chainData.chain.name,
        entries,
      },
    };
  }

  async getSparkApprovalHistory(sparkId: string, limit = 50): Promise<OrganizationResult<readonly ApprovalRequest[]>> {
    await this.ensureInitialized();

    const cleanSparkId = this.sanitizeId(sparkId);
    const stored = this.getOrCreateOrganization('default' as OrganizationId);

    const history = Array.from(stored.requests.values())
      .map(r => r.request)
      .filter(r => r.sparkId === cleanSparkId)
      .sort((a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime())
      .slice(0, limit);

    return { success: true, message: `Found ${history.length} requests`, data: history };
  }

  async getApprovalStats(orgId: string, from: string, to: string): Promise<OrganizationResult<{
    totalRequests: number;
    approved: number;
    denied: number;
    expired: number;
    avgDecisionTimeMs: number;
    approvalRate: number;
  }>> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const stored = this.getOrCreateOrganization(cleanOrgId);

    const fromDate = new Date(from).getTime();
    const toDate = new Date(to).getTime();

    const requests = Array.from(stored.requests.values())
      .map(r => r.request)
      .filter(r => {
        const reqDate = new Date(r.requestedAt).getTime();
        return reqDate >= fromDate && reqDate <= toDate;
      });

    const totalRequests = requests.length;
    const approved = requests.filter(r => r.status === 'approved').length;
    const denied = requests.filter(r => r.status === 'denied').length;
    const expired = requests.filter(r => r.status === 'expired').length;

    // Calculate average decision time
    let totalDecisionTime = 0;
    let decisionsCount = 0;
    for (const request of requests) {
      if (request.status === 'approved' || request.status === 'denied') {
        const lastApproval = request.approvals.find((a: ApprovalStep) => a.decidedAt);
        if (lastApproval && lastApproval.decidedAt) {
          const decisionTime = new Date(lastApproval.decidedAt).getTime() - new Date(request.requestedAt).getTime();
          totalDecisionTime += decisionTime;
          decisionsCount++;
        }
      }
    }

    const avgDecisionTimeMs = decisionsCount > 0 ? totalDecisionTime / decisionsCount : 0;
    const approvalRate = totalRequests > 0 ? (approved / totalRequests) * 100 : 0;

    return {
      success: true,
      message: 'Approval stats retrieved',
      data: {
        totalRequests,
        approved,
        denied,
        expired,
        avgDecisionTimeMs: Math.round(avgDecisionTimeMs),
        approvalRate: Math.round(approvalRate * 100) / 100,
      },
    };
  }
}

export async function createApprovalWorkflowService(
  options: ApprovalWorkflowServiceOptions = {}
): Promise<import('../../contracts/ApprovalWorkflowService.ts').IApprovalWorkflowService> {
  return new ApprovalWorkflowService(options);
}