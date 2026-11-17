/**
 * Organization Chart Service — Interface
 *
 * Manages organizational hierarchy: roles, reporting relationships, and member assignments.
 * Provides cycle detection, hierarchy traversal, and membership queries.
 */

import type {
  SparkDefinition,
  UpdateSparkInput,
} from '../../sparks/contracts/SparkContracts.js';
import type {
  Organization,
  OrganizationId,
  RoleId,
  OrganizationRole,
  HierarchyEntry,
  CreateOrganizationInput,
  CreateRoleInput,
  CreateHierarchyEntryInput,
  UpdateOrganizationInput,
  UpdateRoleInput,
  OrganizationResult,
  OrganizationValidationResult,
  ListOrganizationsOptions,
  OrganizationMembersQuery,
  SparkOrganizationMeta,
} from './OrganizationContracts.js';

export interface OrganizationSparkRegistryPort {
  getSpark(id: string): SparkDefinition | null;
  updateSpark(id: string, input: UpdateSparkInput): SparkDefinition;
}

export interface OrganizationChartServiceOptions {
  readonly storageRoot?: string;
  readonly sparkRegistry?: OrganizationSparkRegistryPort;
}

/**
 * Core interface for managing organization structure.
 * All methods are pure domain operations — no side effects outside returned data.
 */
export interface IOrganizationChartService {
  /**
   * Creates a new organization with optional initial structure.
   */
  createOrganization(input: CreateOrganizationInput): Promise<OrganizationResult<Organization>>;

  /**
   * Retrieves an organization by ID.
   */
  getOrganization(id: OrganizationId, options?: ListOrganizationsOptions): Promise<OrganizationResult<Organization | null>>;

  /**
   * Lists all organizations.
   */
  listOrganizations(options?: ListOrganizationsOptions): Promise<OrganizationResult<readonly Organization[]>>;

  /**
   * Updates an organization's structure.
   */
  updateOrganization(id: OrganizationId, input: UpdateOrganizationInput): Promise<OrganizationResult<Organization>>;

  /**
   * Deletes an organization and all its data.
   */
  deleteOrganization(id: OrganizationId): Promise<OrganizationResult<void>>;

  // Role management

  /**
   * Adds a role to an organization.
   */
  addRole(orgId: OrganizationId, input: CreateRoleInput): Promise<OrganizationResult<OrganizationRole>>;

  /**
   * Updates a role within an organization.
   */
  updateRole(orgId: OrganizationId, input: UpdateRoleInput): Promise<OrganizationResult<OrganizationRole>>;

  /**
   * Removes a role from an organization.
   * Fails if role has assigned members or is referenced in hierarchy.
   */
  removeRole(orgId: OrganizationId, roleId: RoleId): Promise<OrganizationResult<void>>;

  /**
   * Gets a role by ID within an organization.
   */
  getRole(orgId: OrganizationId, roleId: RoleId): Promise<OrganizationResult<OrganizationRole | null>>;

  /**
   * Lists all roles in an organization.
   */
  listRoles(orgId: OrganizationId): Promise<OrganizationResult<readonly OrganizationRole[]>>;

  // Hierarchy management

  /**
   * Adds a reporting relationship.
   * Fails if it would create a cycle.
   */
  addHierarchyEntry(orgId: OrganizationId, entry: CreateHierarchyEntryInput): Promise<OrganizationResult<HierarchyEntry>>;

  /**
   * Removes a reporting relationship.
   */
  removeHierarchyEntry(orgId: OrganizationId, roleId: RoleId, reportsTo: RoleId): Promise<OrganizationResult<void>>;

  /**
   * Sets the entire hierarchy for an organization atomically.
   * Validates all entries and checks for cycles before applying any changes.
   * Replaces the entire hierarchy with the provided entries.
   */
  setHierarchy(orgId: OrganizationId, entries: readonly CreateHierarchyEntryInput[]): Promise<OrganizationResult<readonly HierarchyEntry[]>>;

  /**
   * Gets the full hierarchy tree for an organization.
   */
  getHierarchy(orgId: OrganizationId): Promise<OrganizationResult<readonly HierarchyEntry[]>>;

  /**
   * Gets the reporting chain for a role (ancestors).
   */
  getReportingChain(orgId: OrganizationId, roleId: RoleId): Promise<OrganizationResult<readonly RoleId[]>>;

  /**
   * Gets all subordinates of a role (descendants).
   */
  getSubordinates(orgId: OrganizationId, roleId: RoleId): Promise<OrganizationResult<readonly RoleId[]>>;

  /**
   * Validates that adding a hierarchy entry would not create a cycle.
   */
  validateNoCycle(orgId: OrganizationId, roleId: RoleId, newReportsTo: readonly RoleId[]): Promise<OrganizationValidationResult>;

  // Spark membership

  /**
   * Assigns a Spark to an organization with a role.
   */
  assignSparkToOrg(orgId: OrganizationId, sparkId: string, roleId: RoleId): Promise<OrganizationResult<void>>;

  /**
   * Removes a Spark from an organization.
   */
  removeSparkFromOrg(orgId: OrganizationId, sparkId: string): Promise<OrganizationResult<void>>;

  /**
   * Changes a Spark's role within an organization.
   */
  changeSparkRole(orgId: OrganizationId, sparkId: string, newRoleId: RoleId): Promise<OrganizationResult<void>>;

  /**
   * Gets all Sparks in an organization, optionally filtered by role.
   */
  getOrganizationMembers(orgId: OrganizationId, query?: { roleId?: string; includeInactive?: boolean }): Promise<OrganizationResult<readonly { sparkId: string; roleId: RoleId; joinedAt: string }[]>>;

  /**
   * Gets the organization membership for a specific Spark.
   */
  getSparkMembership(sparkId: string): Promise<OrganizationResult<{ orgId: OrganizationId; roleId: RoleId } | null>>;

  // Validation

  /**
   * Validates the entire organization structure for consistency.
   */
  validateOrganization(orgId: OrganizationId): Promise<OrganizationValidationResult>;
}

/**
 * Factory for creating OrganizationChartService instances.
 */
export interface OrganizationChartServiceFactory {
  create(options?: OrganizationChartServiceOptions): Promise<IOrganizationChartService>;
}

/**
 * Factory type for creating OrganizationChartService instances.
 * Implementation will be provided when application service is created.
 */
export interface OrganizationChartServiceFactory {
  create(options?: OrganizationChartServiceOptions): Promise<IOrganizationChartService>;
}

// Factory function - implementation will be provided when application service is created
// export async function createOrganizationChartService(
//   options?: OrganizationChartServiceOptions
// ): Promise<IOrganizationChartService> {
//   const { OrganizationChartService } = await import('../../application/services/OrganizationChartService.js');
//   return new OrganizationChartService(options);
// }