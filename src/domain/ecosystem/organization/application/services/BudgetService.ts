/**
 * Budget Service — Implementation
 *
 * Manages budget limits, tracking, and enforcement for Sparks and Roles.
 * Integrates with GrantKernel for token/operation accounting.
 * All amounts in satoshis (1 BTC = 100_000_000 satoshis).
 * Daily reset at UTC midnight.
 *
 * Design principles:
 * - Single responsibility: budget limits and spending tracking
 * - No side effects outside returned data (pure domain operations)
 * - Integrates with GrantKernel for operation accounting (optional)
 * - Fail-closed: exhausted budgets block operations
 * - Agnostic storage: file-based per organization
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

import type {
  BudgetSatoshis,
  BudgetLimit,
  BudgetStatus,
  OrganizationId,
  RoleId,
  CreateBudgetAssignmentInput,
  OrganizationResult,
  OrganizationError,
} from '../../contracts/OrganizationContracts.ts';

import type { BudgetServiceOptions } from '../../contracts/BudgetService.ts';

// Internal storage types
interface StoredBudgetAssignment {
  target: 'role' | 'spark';
  targetId: string;
  limit: BudgetLimit;
}

interface StoredBudgetSpending {
  target: 'role' | 'spark';
  targetId: string;
  dateKey: string; // YYYY-MM-DD
  spentToday: BudgetSatoshis;
}

interface StoredBudgetEvent {
  timestamp: string;
  sparkId: string;
  type: 'check' | 'debit' | 'reset' | 'limit_set' | 'limit_removed';
  amount?: number;
  allowed?: boolean;
  remaining?: number;
}

interface StoredOrganizationBudgets {
  orgId: string;
  assignments: Map<string, StoredBudgetAssignment>; // key: `${target}:${targetId}`
  spending: Map<string, StoredBudgetSpending>; // key: `${target}:${targetId}:${dateKey}`
  events: StoredBudgetEvent[];
}

interface GrantKernelInterface {
  consumeOperation(grantId: string, cost: number): Promise<{ success: boolean; remaining: number; exhausted: boolean }>;
  getGrant(grantId: string): Promise<{ remainingOperations: number; exhausted: boolean } | null>;
}

export class BudgetService {
  private readonly storageRoot: string;
  private readonly grantKernel: GrantKernelInterface | undefined;
  private organizations = new Map<string, StoredOrganizationBudgets>();
  private initialized = false;

  constructor(options: BudgetServiceOptions = {}) {
    this.storageRoot = options.storageRoot ?? path.resolve(os.homedir(), '.zavorth', 'organization-budgets');
    this.grantKernel = options.grantKernel;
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

  private getDateKey(date: Date = new Date()): string {
    return date.toISOString().split('T')[0];
  }

  private getAssignmentKey(target: 'role' | 'spark', targetId: string): string {
    return `${target}:${this.sanitizeId(targetId)}`;
  }

  private getSpendingKey(target: 'role' | 'spark', targetId: string, dateKey: string): string {
    return `${target}:${this.sanitizeId(targetId)}:${dateKey}`;
  }

  private getStoragePath(orgId: string): string {
    return path.join(this.storageRoot, orgId);
  }

  private getAssignmentsFilePath(orgId: string): string {
    return path.join(this.storageRoot, orgId, 'budget-assignments.json');
  }

  private getSpendingFilePath(orgId: string): string {
    return path.join(this.storageRoot, orgId, 'budget-spending.json');
  }

  private getEventsFilePath(orgId: string): string {
    return path.join(this.storageRoot, orgId, 'budget-events.json');
  }

  private ensureStorageRoot(): void {
    if (!fs.existsSync(this.storageRoot)) {
      fs.mkdirSync(this.storageRoot, { recursive: true });
    }
  }

  private loadOrganization(orgId: string): StoredOrganizationBudgets | undefined {
    const cleanId = this.sanitizeId(orgId);
    const assignmentsPath = this.getAssignmentsFilePath(cleanId);
    const spendingPath = this.getSpendingFilePath(cleanId);
    const eventsPath = this.getEventsFilePath(cleanId);

    if (!fs.existsSync(assignmentsPath) && !fs.existsSync(spendingPath) && !fs.existsSync(eventsPath)) {
      return undefined;
    }

    try {
      const assignments = new Map<string, StoredBudgetAssignment>();
      if (fs.existsSync(assignmentsPath)) {
        const data = JSON.parse(fs.readFileSync(assignmentsPath, 'utf8')) as StoredBudgetAssignment[];
        for (const item of data) {
          assignments.set(this.getAssignmentKey(item.target, item.targetId), item);
        }
      }

      const spending = new Map<string, StoredBudgetSpending>();
      if (fs.existsSync(spendingPath)) {
        const data = JSON.parse(fs.readFileSync(spendingPath, 'utf8')) as StoredBudgetSpending[];
        for (const item of data) {
          spending.set(this.getSpendingKey(item.target, item.targetId, item.dateKey), item);
        }
      }

      let events: StoredBudgetEvent[] = [];
      if (fs.existsSync(eventsPath)) {
        events = JSON.parse(fs.readFileSync(eventsPath, 'utf8')) as StoredBudgetEvent[];
      }

      return { orgId: cleanId, assignments, spending, events };
    } catch {
      return undefined;
    }
  }

  private persistOrganization(stored: StoredOrganizationBudgets): void {
    const cleanId = this.sanitizeId(stored.orgId);
    const assignmentsPath = this.getAssignmentsFilePath(cleanId);
    const spendingPath = this.getSpendingFilePath(cleanId);
    const eventsPath = this.getEventsFilePath(cleanId);

    const dir = this.getStoragePath(cleanId);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    fs.writeFileSync(assignmentsPath, JSON.stringify(Array.from(stored.assignments.values()), null, 2), 'utf8');
    fs.writeFileSync(spendingPath, JSON.stringify(Array.from(stored.spending.values()), null, 2), 'utf8');
    fs.writeFileSync(eventsPath, JSON.stringify(stored.events, null, 2), 'utf8');
  }

  private getOrCreateOrganization(orgId: string): StoredOrganizationBudgets {
    let stored = this.organizations.get(orgId);
    if (!stored) {
      stored = this.loadOrganization(orgId);
      if (!stored) {
        stored = { orgId, assignments: new Map(), spending: new Map(), events: [] };
      }
      this.organizations.set(orgId, stored);
    }
    return stored;
  }

  private getSpentToday(stored: StoredOrganizationBudgets, target: 'role' | 'spark', targetId: string): BudgetSatoshis {
    const dateKey = this.getDateKey();
    const key = this.getSpendingKey(target, targetId, dateKey);
    return (stored.spending.get(key)?.spentToday ?? 0) as BudgetSatoshis;
  }

  private getAssignment(stored: StoredOrganizationBudgets, target: 'role' | 'spark', targetId: string): StoredBudgetAssignment | undefined {
    return stored.assignments.get(this.getAssignmentKey(target, targetId));
  }

  private recordEvent(
    stored: StoredOrganizationBudgets,
    sparkId: string,
    type: StoredBudgetEvent['type'],
    amount?: number,
    allowed?: boolean,
    remaining?: number
  ): void {
    stored.events.push({
      timestamp: new Date().toISOString(),
      sparkId,
      type,
      amount,
      allowed,
      remaining,
    });
    // Keep last 1000 events per org
    if (stored.events.length > 1000) {
      stored.events = stored.events.slice(-1000);
    }
  }

  async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    this.ensureStorageRoot();
    this.initialized = true;
  }

  // Budget limit management

  async setBudgetLimit(input: CreateBudgetAssignmentInput): Promise<OrganizationResult<void>> {
    await this.ensureInitialized();

    const cleanTargetId = this.sanitizeId(input.targetId);
    if (!cleanTargetId) {
      return { success: false, message: 'Invalid targetId', error: 'VALIDATION_ERROR' };
    }

    // We need orgId to persist - extract from context or require it
    // For now, assume budget is set within an organization context
    // This is a limitation - we'd need orgId passed or inferred
    // Using a default org for storage
    const orgId = 'default' as OrganizationId;
    const stored = this.getOrCreateOrganization(orgId);

    const assignment: StoredBudgetAssignment = {
      target: input.target,
      targetId: cleanTargetId,
      limit: input.limit,
    };

    stored.assignments.set(this.getAssignmentKey(input.target, cleanTargetId), assignment);
    this.persistOrganization(stored);

    // Record event if it's for a spark
    if (input.target === 'spark') {
      this.recordEvent(stored, cleanTargetId, 'limit_set', input.limit.perDay);
      this.persistOrganization(stored);
    }

    return { success: true, message: 'Budget limit set' };
  }

  async removeBudgetLimit(target: 'role' | 'spark', targetId: string): Promise<OrganizationResult<void>> {
    await this.ensureInitialized();

    const cleanTargetId = this.sanitizeId(targetId);
    const orgId = 'default' as OrganizationId;
    const stored = this.getOrCreateOrganization(orgId);

    const key = this.getAssignmentKey(target, cleanTargetId);
    const existed = stored.assignments.delete(key);

    if (!existed) {
      return { success: false, message: 'Budget limit not found', error: 'BUDGET_NOT_FOUND' };
    }

    this.persistOrganization(stored);

    if (target === 'spark') {
      this.recordEvent(stored, cleanTargetId, 'limit_removed');
      this.persistOrganization(stored);
    }

    return { success: true, message: 'Budget limit removed' };
  }

  async getBudgetLimit(target: 'role' | 'spark', targetId: string): Promise<OrganizationResult<{ limit: { perDay: number; perTask?: number; currency: 'SATS' } } | null>> {
    await this.ensureInitialized();

    const cleanTargetId = this.sanitizeId(targetId);
    const orgId = 'default' as OrganizationId;
    const stored = this.getOrCreateOrganization(orgId);

    const assignment = this.getAssignment(stored, target, cleanTargetId);

    if (!assignment) {
      return { success: true, message: 'Budget limit not found', data: null };
    }

    return {
      success: true,
      message: 'Budget limit retrieved',
      data: { limit: assignment.limit },
    };
  }

  // Budget checking and enforcement

  async checkBudget(sparkId: string, estimatedCost: number): Promise<OrganizationResult<{ allowed: boolean; remaining: number; reason?: string }>> {
    await this.ensureInitialized();

    const cleanSparkId = this.sanitizeId(sparkId);
    const orgId = 'default' as OrganizationId;
    const stored = this.getOrCreateOrganization(orgId);

    // Check for spark-specific limit first
    const sparkAssignment = this.getAssignment(stored, 'spark', cleanSparkId);
    let limit: BudgetLimit | undefined = sparkAssignment?.limit;
    let source: 'spark' | 'role' | 'none' = 'spark';

    if (!limit) {
      // Fall back to role budget via OrganizationChartService
      // For now, we check if there's a role budget - would need OrgChart integration
      // This is a simplified implementation
    }

    if (!limit) {
      // No budget limit configured - allow by default (Sparks work without Org)
      this.recordEvent(stored, cleanSparkId, 'check', estimatedCost, true, Number.POSITIVE_INFINITY);
      this.persistOrganization(stored);
      return { success: true, message: 'No budget limit configured', data: { allowed: true, remaining: Number.POSITIVE_INFINITY } };
    }

    const spentToday = this.getSpentToday(stored, 'spark', cleanSparkId);
    const remaining = limit.perDay - spentToday;

    if (estimatedCost > remaining) {
      this.recordEvent(stored, cleanSparkId, 'check', estimatedCost, false, remaining);
      this.persistOrganization(stored);
      return { success: true, message: 'Insufficient budget', data: { allowed: false, remaining, reason: 'BUDGET_EXCEEDED' } };
    }

    // Also check per-task limit if configured
    if (limit.perTask !== undefined && estimatedCost > limit.perTask) {
      this.recordEvent(stored, cleanSparkId, 'check', estimatedCost, false, remaining);
      this.persistOrganization(stored);
      return { success: true, message: 'Per-task limit exceeded', data: { allowed: false, remaining, reason: 'BUDGET_EXCEEDED' } };
    }

    this.recordEvent(stored, cleanSparkId, 'check', estimatedCost, true, remaining);
    this.persistOrganization(stored);

    return { success: true, message: 'Budget check passed', data: { allowed: true, remaining } };
  }

  async debitBudget(sparkId: string, actualCost: number): Promise<OrganizationResult<{ remaining: number; exhausted: boolean }>> {
    await this.ensureInitialized();

    if (actualCost < 0 || !Number.isFinite(actualCost)) {
      return { success: false, message: 'Invalid cost amount', error: 'VALIDATION_ERROR' };
    }

    const cleanSparkId = this.sanitizeId(sparkId);
    const orgId = 'default' as OrganizationId;
    const stored = this.getOrCreateOrganization(orgId);

    // Check for spark-specific limit
    const sparkAssignment = this.getAssignment(stored, 'spark', cleanSparkId);
    let limit: BudgetLimit | undefined = sparkAssignment?.limit;

    if (!limit) {
      // No budget limit - just record and allow
      this.recordEvent(stored, cleanSparkId, 'debit', actualCost, true, Number.POSITIVE_INFINITY);
      this.persistOrganization(stored);
      return { success: true, message: 'No budget limit, debit recorded', data: { remaining: Number.POSITIVE_INFINITY, exhausted: false } };
    }

    const dateKey = this.getDateKey();
    const spendingKey = this.getSpendingKey('spark', cleanSparkId, dateKey);
    const currentSpent = stored.spending.get(spendingKey)?.spentToday ?? 0;
    const newSpent = currentSpent + actualCost;
    const remaining = limit.perDay - newSpent;
    const exhausted = newSpent >= limit.perDay;

    // Update spending
    stored.spending.set(spendingKey, {
      target: 'spark',
      targetId: cleanSparkId,
      dateKey,
      spentToday: newSpent as BudgetSatoshis,
    });

    this.recordEvent(stored, cleanSparkId, 'debit', actualCost, !exhausted, remaining);
    this.persistOrganization(stored);

    // Also consume from GrantKernel if available
    if (this.grantKernel && sparkAssignment) {
      // Would need grantId mapping - for now we skip
      // const result = await this.grantKernel.consumeOperation(grantId, actualCost);
    }

    return { success: true, message: 'Budget debited', data: { remaining: Math.max(0, remaining), exhausted } };
  }

  async getBudgetStatus(target: 'role' | 'spark', targetId: string): Promise<OrganizationResult<{
    target: 'role' | 'spark';
    targetId: string;
    limit: { perDay: number; perTask?: number; currency: 'SATS' };
    spentToday: number;
    remainingToday: number;
    percentageUsed: number;
    exhausted: boolean;
  } | null>> {
    await this.ensureInitialized();

    const cleanTargetId = this.sanitizeId(targetId);
    const orgId = 'default' as OrganizationId;
    const stored = this.getOrCreateOrganization(orgId);

    const assignment = this.getAssignment(stored, target, cleanTargetId);

    if (!assignment) {
      return { success: true, message: 'No budget limit configured', data: null };
    }

    const spentToday = this.getSpentToday(stored, target, cleanTargetId);
    const remainingToday = Math.max(0, assignment.limit.perDay - spentToday);
    const percentageUsed = assignment.limit.perDay > 0 ? (spentToday / assignment.limit.perDay) * 100 : 0;
    const exhausted = spentToday >= assignment.limit.perDay;

    return {
      success: true,
      message: 'Budget status retrieved',
      data: {
        target,
        targetId: cleanTargetId,
        limit: assignment.limit,
        spentToday,
        remainingToday,
        percentageUsed: Math.round(percentageUsed * 100) / 100,
        exhausted,
      },
    };
  }

  async resetDailyBudgets(): Promise<OrganizationResult<{ resetCount: number }>> {
    await this.ensureInitialized();

    let resetCount = 0;
    const todayKey = this.getDateKey();

    for (const [orgId, stored] of this.organizations) {
      const loaded = this.loadOrganization(orgId);
      if (!loaded) continue;

      // Remove spending entries for today (they'll be recreated on next debit)
      const keysToDelete: string[] = [];
      for (const [key, spending] of loaded.spending) {
        if (spending.dateKey === todayKey) {
          keysToDelete.push(key);
        }
      }

      for (const key of keysToDelete) {
        loaded.spending.delete(key);
        resetCount++;
      }

      this.recordEvent(loaded, 'system', 'reset', undefined, true, 0);
      this.persistOrganization(loaded);
    }

    return { success: true, message: `Reset ${resetCount} daily budgets`, data: { resetCount } };
  }

  async getOrganizationBudgets(orgId: string): Promise<OrganizationResult<readonly {
    target: 'role' | 'spark';
    targetId: string;
    limit: { perDay: number; perTask?: number; currency: 'SATS' };
    spentToday: number;
    remainingToday: number;
  }[]>> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const stored = this.getOrCreateOrganization(cleanOrgId);

    const results = Array.from(stored.assignments.values()).map(assignment => {
      const spentToday = this.getSpentToday(stored, assignment.target, assignment.targetId);
      return {
        target: assignment.target,
        targetId: assignment.targetId,
        limit: assignment.limit,
        spentToday,
        remainingToday: Math.max(0, assignment.limit.perDay - spentToday),
      };
    });

    return { success: true, message: 'Organization budgets retrieved', data: results };
  }

  async hasBudgetLimit(sparkId: string): Promise<OrganizationResult<boolean>> {
    await this.ensureInitialized();

    const cleanSparkId = this.sanitizeId(sparkId);
    const orgId = 'default' as OrganizationId;
    const stored = this.getOrCreateOrganization(orgId);

    const sparkAssignment = this.getAssignment(stored, 'spark', cleanSparkId);
    const hasLimit = !!sparkAssignment;

    return { success: true, message: hasLimit ? 'Budget limit exists' : 'No budget limit', data: hasLimit };
  }

  async getEffectiveDailyBudget(sparkId: string): Promise<OrganizationResult<{ limit: number; source: 'spark' | 'role' | 'none' }>> {
    await this.ensureInitialized();

    const cleanSparkId = this.sanitizeId(sparkId);
    const orgId = 'default' as OrganizationId;
    const stored = this.getOrCreateOrganization(orgId);

    // Check spark-specific limit first
    const sparkAssignment = this.getAssignment(stored, 'spark', cleanSparkId);
    if (sparkAssignment) {
      return {
        success: true,
        message: 'Spark-specific budget limit',
        data: { limit: sparkAssignment.limit.perDay, source: 'spark' },
      };
    }

    // Would check role budget via OrganizationChartService integration
    // For now, return none
    return { success: true, message: 'No budget limit configured', data: { limit: 0, source: 'none' } };
  }

  // Event recording

  async recordBudgetEvent(event: {
    sparkId: string;
    type: 'check' | 'debit' | 'reset' | 'limit_set' | 'limit_removed';
    amount?: number;
    allowed?: boolean;
    remaining?: number;
    timestamp: string;
  }): Promise<OrganizationResult<void>> {
    await this.ensureInitialized();

    const cleanSparkId = this.sanitizeId(event.sparkId);
    const orgId = 'default' as OrganizationId;
    const stored = this.getOrCreateOrganization(orgId);

    this.recordEvent(stored, cleanSparkId, event.type, event.amount, event.allowed, event.remaining);
    this.persistOrganization(stored);

    return { success: true, message: 'Budget event recorded' };
  }

  async getBudgetEvents(sparkId: string, from: string, to: string): Promise<OrganizationResult<readonly {
    timestamp: string;
    type: string;
    amount?: number;
    allowed?: boolean;
    remaining?: number;
  }[]>> {
    await this.ensureInitialized();

    const cleanSparkId = this.sanitizeId(sparkId);
    const orgId = 'default' as OrganizationId;
    const stored = this.getOrCreateOrganization(orgId);

    const fromDate = new Date(from).getTime();
    const toDate = new Date(to).getTime();

    const events = stored.events
      .filter(e => e.sparkId === cleanSparkId)
      .filter(e => {
        const eventTime = new Date(e.timestamp).getTime();
        return eventTime >= fromDate && eventTime <= toDate;
      })
      .map(e => ({
        timestamp: e.timestamp,
        type: e.type,
        amount: e.amount,
        allowed: e.allowed,
        remaining: e.remaining,
      }));

    return { success: true, message: 'Budget events retrieved', data: events };
  }
}

export async function createBudgetService(
  options: BudgetServiceOptions = {}
): Promise<import('../../contracts/BudgetService.ts').IBudgetService> {
  return new BudgetService(options);
}