/**
 * Budget Service — Interface
 *
 * Manages budget limits, tracking, and enforcement for Sparks and Roles.
 * Integrates with GrantKernel for token/operation accounting.
 * All amounts in satoshis (1 BTC = 100_000_000 satoshis).
 */

import type {
  BudgetSatoshis,
  BudgetLimit,
  BudgetStatus,
  OrganizationId,
  RoleId,
  CreateBudgetAssignmentInput,
  OrganizationResult,
} from './OrganizationContracts.js';

export interface BudgetServiceOptions {
  readonly storageRoot?: string;
  readonly grantKernel?: {
    readonly consumeOperation: (grantId: string, cost: number) => Promise<{ success: boolean; remaining: number; exhausted: boolean }>;
    readonly getGrant: (grantId: string) => Promise<{ remainingOperations: number; exhausted: boolean } | null>;
  };
}

/**
 * Core interface for budget management and enforcement.
 * All amounts in satoshis. Daily reset at UTC midnight.
 */
export interface IBudgetService {
  /**
   * Sets or updates a budget limit for a role or specific Spark.
   */
  setBudgetLimit(input: CreateBudgetAssignmentInput): Promise<OrganizationResult<void>>;

  /**
   * Removes a budget limit.
   */
  removeBudgetLimit(target: 'role' | 'spark', targetId: string): Promise<OrganizationResult<void>>;

  /**
   * Gets the budget limit for a target.
   */
  getBudgetLimit(target: 'role' | 'spark', targetId: string): Promise<OrganizationResult<{ limit: { perDay: number; perTask?: number; currency: 'SATS' } } | null>>;

  /**
   * Checks if a Spark has sufficient budget for an estimated cost.
   * Returns allowed/remaining without debiting.
   */
  checkBudget(sparkId: string, estimatedCost: number): Promise<OrganizationResult<{ allowed: boolean; remaining: number; reason?: string }>>;

  /**
   * Debits actual cost from a Spark's budget after execution.
   * Returns updated budget status.
   */
  debitBudget(sparkId: string, actualCost: number): Promise<OrganizationResult<{ remaining: number; exhausted: boolean }>>;

  /**
   * Gets current budget status for a Spark or Role.
   */
  getBudgetStatus(target: 'role' | 'spark', targetId: string): Promise<OrganizationResult<{
    target: 'role' | 'spark';
    targetId: string;
    limit: { perDay: number; perTask?: number; currency: 'SATS' };
    spentToday: number;
    remainingToday: number;
    percentageUsed: number;
    exhausted: boolean;
  } | null>>;

  /**
   * Resets daily budgets for all targets (called at UTC midnight).
   * Returns count of reset budgets.
   */
  resetDailyBudgets(): Promise<OrganizationResult<{ resetCount: number }>>;

  /**
   * Gets all budget assignments for an organization.
   */
  getOrganizationBudgets(orgId: string): Promise<OrganizationResult<readonly {
    target: 'role' | 'spark';
    targetId: string;
    limit: { perDay: number; perTask?: number; currency: 'SATS' };
    spentToday: number;
    remainingToday: number;
  }[]>>;

  /**
   * Checks if a Spark has a budget limit configured.
   */
  hasBudgetLimit(sparkId: string): Promise<OrganizationResult<boolean>>;

  /**
   * Gets the effective daily budget for a Spark (considering role + spark overrides).
   * Spark-specific limit overrides role limit if both exist.
   */
  getEffectiveDailyBudget(sparkId: string): Promise<OrganizationResult<{ limit: number; source: 'spark' | 'role' | 'none' }>>;

  /**
   * Records a budget event for audit trail.
   */
  recordBudgetEvent(event: {
    sparkId: string;
    type: 'check' | 'debit' | 'reset' | 'limit_set' | 'limit_removed';
    amount?: number;
    allowed?: boolean;
    remaining?: number;
    timestamp: string;
  }): Promise<OrganizationResult<void>>;

  /**
   * Gets budget events for a Spark within a time range.
   */
  getBudgetEvents(sparkId: string, from: string, to: string): Promise<OrganizationResult<readonly {
    timestamp: string;
    type: string;
    amount?: number;
    allowed?: boolean;
    remaining?: number;
  }[]>>;
}

/**
 * Default implementation factory.
 */
export interface BudgetServiceFactory {
  create(options?: BudgetServiceOptions): Promise<IBudgetService>;
}

/**
 * Factory type for creating BudgetService instances.
 * Implementation will be provided when application service is created.
 */
export interface BudgetServiceFactory {
  create(options?: BudgetServiceOptions): Promise<IBudgetService>;
}

// Factory function - implementation will be provided when application service is created
// export async function createBudgetService(
//   options?: BudgetServiceOptions
// ): Promise<IBudgetService> {
//   const { BudgetService } = await import('../../application/services/BudgetService.js');
//   return new BudgetService(options);
// }