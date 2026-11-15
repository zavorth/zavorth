/**
 * Zavorth Organization Contracts
 *
 * Core types and interfaces for the organizational layer over Sparks.
 * This layer adds governance (roles, hierarchy, budgets, approvals) over the existing Spark system.
 * All fields are optional — Sparks work without Org, Org adds governance over Sparks.
 */

import type { SparkDefinition } from '../../sparks/contracts/SparkContracts.js';

/**
 * Unique identifier for an organization.
 * Format: lowercase, hyphen-separated, e.g., "my-company", "project-alpha"
 */
export type OrganizationId = string & { readonly __brand: unique symbol };

/**
 * Unique identifier for a role within an organization.
 * Format: lowercase, hyphen-separated, e.g., "lead-developer", "security-auditor"
 */
export type RoleId = string & { readonly __brand: unique symbol };

/** Validates an external organization identifier before it enters the organization model. */
export function isOrganizationId(value: unknown): value is OrganizationId {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9_-]*$/.test(value);
}

/** Validates an external role identifier before it enters the organization model. */
export function isRoleId(value: unknown): value is RoleId {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9_-]*$/.test(value);
}

/**
 * Budget limit in satoshis (1 BTC = 100_000_000 satoshis).
 * Using satoshis as base unit for precision and compatibility with GrantKernel.
 */
export type BudgetSatoshis = number & { readonly __brand: unique symbol };

/**
 * Organization role definition.
 * Roles are flexible strings — no fixed enum. Examples:
 * "lead-developer", "security-auditor", "project-manager", "designer", "copywriter"
 */
export interface OrganizationRole {
  readonly id: RoleId;
  readonly name: string;
  readonly description: string;
  readonly permissions: readonly string[];
  readonly defaultBudgetPerDay?: BudgetSatoshis;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/**
 * Approval chain entry — a Spark that must approve before execution.
 * Chain is evaluated in order: first approver must approve before second, etc.
 */
export interface ApprovalChainEntry {
  readonly sparkId: string;
  readonly roleId?: RoleId;
  readonly required: boolean; // if false, approval is optional (advisory)
}

/**
 * Budget limit configuration for a Spark or Role.
 * Uses satoshis for precision, compatible with GrantKernel.
 */
export interface BudgetLimit {
  readonly perDay: BudgetSatoshis;
  readonly perTask?: BudgetSatoshis;
  readonly currency: 'SATS'; // extensible for future currencies
}

/**
 * Complete organization definition.
 * Organizations group Sparks with roles, hierarchy, budgets, and approval chains.
 */
export interface Organization {
  readonly id: OrganizationId;
  readonly name: string;
  readonly description: string;
  readonly roles: readonly OrganizationRole[];
  readonly hierarchy: readonly HierarchyEntry[];
  readonly budgets: readonly BudgetAssignment[];
  readonly approvalChains: readonly ApprovalChain[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

/**
 * Hierarchy entry — defines reporting relationship between roles.
 * A role can report to multiple roles (matrix organization) or none (top level).
 */
export interface HierarchyEntry {
  readonly roleId: RoleId;
  readonly reportsTo: readonly RoleId[]; // empty = top level
}

/**
 * Budget assignment — links a role or specific spark to a budget limit.
 */
export interface BudgetAssignment {
  readonly target: 'role' | 'spark';
  readonly targetId: RoleId | string; // RoleId or Spark ID
  readonly limit: BudgetLimit;
}

/**
 * Named approval chain — reusable chain referenced by Sparks.
 */
export interface ApprovalChain {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly entries: readonly ApprovalChainEntry[];
}

/**
 * Spark organization metadata — extends SparkDefinition with optional Org fields.
 * All fields optional: Sparks work without Org, Org adds governance.
 */
export interface SparkOrganizationMeta {
  readonly orgId?: OrganizationId;
  readonly roleId?: RoleId;
  readonly reportsTo?: string; // Spark ID this Spark reports to
  readonly budgetPerDay?: BudgetSatoshis;
  readonly approvalChainId?: string; // references ApprovalChain.id
  readonly approvalChain?: readonly ApprovalChainEntry[]; // inline chain (overrides chainId)
}

/**
 * Extended SparkDefinition with optional organization metadata.
 * Used when creating/updating Sparks with Org context.
 */
export interface SparkDefinitionWithOrg extends SparkDefinition {
  readonly organization?: SparkOrganizationMeta;
}

/**
 * Input for creating a new organization.
 */
export interface CreateOrganizationInput {
  readonly id?: OrganizationId;
  readonly name: string;
  readonly description: string;
  readonly roles?: readonly CreateRoleInput[];
  readonly hierarchy?: readonly CreateHierarchyEntryInput[];
  readonly budgets?: readonly CreateBudgetAssignmentInput[];
  readonly approvalChains?: readonly CreateApprovalChainInput[];
}

/**
 * Input for creating a role within an organization.
 */
export interface CreateRoleInput {
  readonly id?: RoleId;
  readonly name: string;
  readonly description: string;
  readonly permissions?: readonly string[];
  readonly defaultBudgetPerDay?: BudgetSatoshis;
}

/**
 * Input for creating a hierarchy entry.
 */
export interface CreateHierarchyEntryInput {
  readonly roleId: RoleId;
  readonly reportsTo?: readonly RoleId[];
}

/**
 * Input for creating a budget assignment.
 */
export interface CreateBudgetAssignmentInput {
  readonly target: 'role' | 'spark';
  readonly targetId: RoleId | string;
  readonly limit: BudgetLimit;
}

/**
 * Input for creating an approval chain.
 */
export interface CreateApprovalChainInput {
  readonly id?: string;
  readonly name: string;
  readonly description: string;
  readonly entries: readonly CreateApprovalChainEntryInput[];
}

/**
 * Input for creating an approval chain entry.
 */
export interface CreateApprovalChainEntryInput {
  readonly sparkId: string;
  readonly roleId?: RoleId;
  readonly required?: boolean;
}

/**
 * Input for updating an organization.
 */
export interface UpdateOrganizationInput {
  readonly name?: string;
  readonly description?: string;
  readonly roles?: readonly UpdateRoleInput[];
  readonly hierarchy?: readonly CreateHierarchyEntryInput[];
  readonly budgets?: readonly CreateBudgetAssignmentInput[];
  readonly approvalChains?: readonly CreateApprovalChainInput[];
}

/**
 * Input for updating a role.
 */
export interface UpdateRoleInput {
  readonly id: RoleId;
  readonly name?: string;
  readonly description?: string;
  readonly permissions?: readonly string[];
  readonly defaultBudgetPerDay?: BudgetSatoshis;
}

/**
 * Result of an organization operation.
 */
export interface OrganizationResult<T = void> {
  readonly success: boolean;
  readonly message: string;
  readonly data?: T;
  readonly error?: OrganizationError;
}

/**
 * Standardized error codes for organization operations.
 */
export type OrganizationError =
  | 'ORGANIZATION_NOT_FOUND'
  | 'ORGANIZATION_ID_CONFLICT'
  | 'ROLE_NOT_FOUND'
  | 'ROLE_ID_CONFLICT'
  | 'ROLE_CYCLE_DETECTED'
  | 'HIERARCHY_CYCLE_DETECTED'
  | 'BUDGET_EXCEEDED'
  | 'BUDGET_NOT_FOUND'
  | 'APPROVAL_CHAIN_NOT_FOUND'
  | 'APPROVAL_CHAIN_CYCLE_DETECTED'
  | 'APPROVER_NOT_FOUND'
  | 'SPARK_NOT_IN_ORG'
  | 'INSUFFICIENT_PERMISSIONS'
  | 'BUDGET_EXHAUSTED'
  | 'VALIDATION_ERROR'
  | 'INTERNAL_ERROR';

/**
 * Validation result for organization structure.
 */
export interface OrganizationValidationResult {
  readonly valid: boolean;
  readonly errors: readonly OrganizationError[];
  readonly warnings: readonly string[];
}

/**
 * Query options for listing organizations.
 */
export interface ListOrganizationsOptions {
  readonly includeRoles?: boolean;
  readonly includeHierarchy?: boolean;
  readonly includeBudgets?: boolean;
  readonly includeApprovalChains?: boolean;
}

/**
 * Query options for organization members.
 */
export interface OrganizationMembersQuery {
  readonly orgId: OrganizationId;
  readonly roleId?: RoleId;
  readonly includeInactive?: boolean;
}

/**
 * Budget status for a spark or role.
 */
export interface BudgetStatus {
  readonly target: 'role' | 'spark';
  readonly targetId: string;
  readonly limit: BudgetLimit;
  readonly spentToday: BudgetSatoshis;
  readonly remainingToday: BudgetSatoshis;
  readonly percentageUsed: number; // 0-100
  readonly exhausted: boolean;
}

/**
 * Approval request for a spark action.
 */
export interface ApprovalRequest {
  readonly requestId: string;
  readonly sparkId: string;
  readonly action: string;
  readonly description: string;
  readonly requestedAt: string;
  readonly chainId: string;
  readonly currentStep: number;
  readonly status: 'pending' | 'approved' | 'denied' | 'expired';
  readonly approvals: readonly ApprovalStep[];
}

/**
 * Single step in an approval chain.
 */
export interface ApprovalStep {
  readonly sparkId: string;
  readonly roleId?: RoleId;
  readonly required: boolean;
  readonly status: 'pending' | 'approved' | 'denied' | 'skipped';
  readonly decidedAt?: string;
  readonly decidedBy?: string;
  readonly reason?: string;
}