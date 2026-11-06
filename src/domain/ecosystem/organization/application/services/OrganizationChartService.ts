/**
 * Organization Chart Service — Implementation
 *
 * Manages organizational hierarchy: roles, reporting relationships, and member assignments.
 * Integrates with SparkRegistryService for Spark membership.
 * Provides cycle detection, hierarchy traversal, and membership queries.
 *
 * Design principles:
 * - Single responsibility: only organization structure management
 * - No side effects outside returned data (pure domain operations)
 * - Integrates with existing SparkRegistryService (no duplication)
 * - Fail-closed: cycles detected and rejected, invalid operations fail fast
 * - Agnostic storage: uses SparkRegistryService storageRoot
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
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
  OrganizationError,
  SparkOrganizationMeta,
} from '../contracts/OrganizationContracts.js';

import type { SparkRegistryService } from '../../sparks/application/services/SparkRegistryService.js';

export interface OrganizationChartServiceOptions {
  readonly storageRoot?: string;
  readonly sparkRegistry?: SparkRegistryService;
}

interface StoredOrganization {
  org: Organization;
  roles: Map<string, OrganizationRole>;
  hierarchy: Map<string, HierarchyEntry>;
  members: Map<string, { sparkId: string; roleId: RoleId; joinedAt: string }>;
}

export class OrganizationChartService {
  private readonly storageRoot: string;
  private readonly sparkRegistry: SparkRegistryService;
  private organizations = new Map<string, StoredOrganization>();
  private initialized = false;

  constructor(options: OrganizationChartServiceOptions = {}) {
    this.storageRoot = options.storageRoot ?? path.resolve(os.homedir(), '.zavorth', 'organizations');
    this.sparkRegistry = options.sparkRegistry ?? new (require('../../sparks/application/services/SparkRegistryService.js').SparkRegistryService)({
      storageRoot: path.resolve(os.homedir(), '.zavorth', 'sparks')
    });
  }

  private sanitizeId(raw: string): string {
    return raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
  }

  private generateId(): string {
    return `org_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }

  private generateRoleId(): string {
    return `role_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }

  private getStoragePath(orgId: string): string {
    return path.join(this.storageRoot, orgId);
  }

  private getOrgFilePath(orgId: string): string {
    return path.join(this.storageRoot, orgId, 'organization.json');
  }

  private getRolesFilePath(orgId: string): string {
    return path.join(this.storageRoot, orgId, 'roles.json');
  }

  private getHierarchyFilePath(orgId: string): string {
    return path.join(this.storageRoot, orgId, 'hierarchy.json');
  }

  private getMembersFilePath(orgId: string): string {
    return path.join(this.storageRoot, orgId, 'members.json');
  }

  private ensureStorageRoot(): void {
    if (!fs.existsSync(this.storageRoot)) {
      fs.mkdirSync(this.storageRoot, { recursive: true });
    }
  }

  private loadOrganization(orgId: string): StoredOrganization | null {
    const orgPath = this.getOrgFilePath(orgId);
    if (!fs.existsSync(orgPath)) return null;

    try {
      const orgData = JSON.parse(fs.readFileSync(orgPath, 'utf8')) as Organization;
      const rolesPath = this.getRolesFilePath(orgId);
      const hierarchyPath = this.getHierarchyFilePath(orgId);
      const membersPath = this.getMembersFilePath(orgId);

      const roles = new Map<string, OrganizationRole>();
      if (fs.existsSync(rolesPath)) {
        const rolesData = JSON.parse(fs.readFileSync(rolesPath, 'utf8')) as OrganizationRole[];
        for (const role of rolesData) {
          roles.set(role.id, role);
        }
      }

      const hierarchy = new Map<string, HierarchyEntry>();
      if (fs.existsSync(hierarchyPath)) {
        const hierarchyData = JSON.parse(fs.readFileSync(hierarchyPath, 'utf8')) as HierarchyEntry[];
        for (const entry of hierarchyData) {
          hierarchy.set(entry.roleId, entry);
        }
      }

      const members = new Map<string, { sparkId: string; roleId: string; joinedAt: string }>();
      if (fs.existsSync(this.getMembersFilePath(orgId))) {
        const membersData = JSON.parse(fs.readFileSync(this.getMembersFilePath(orgId), 'utf8')) as { sparkId: string; roleId: string; joinedAt: string }[];
        for (const member of membersData) {
          members.set(member.sparkId, { sparkId: member.sparkId, roleId: member.roleId, joinedAt: member.joinedAt });
        }
      }

      return { org: orgData, roles, hierarchy, members };
    } catch {
      return null;
    }
  }

  private persistOrganization(stored: StoredOrganization): void {
    const orgPath = this.getOrgFilePath(stored.org.id);
    const rolesPath = this.getRolesFilePath(stored.org.id);
    const hierarchyPath = this.getHierarchyFilePath(stored.org.id);
    const membersPath = this.getMembersFilePath(stored.org.id);

    const dir = this.getStoragePath(stored.org.id);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    fs.writeFileSync(orgPath, JSON.stringify(stored.org, null, 2), 'utf8');
    fs.writeFileSync(rolesPath, JSON.stringify(Array.from(stored.roles.values()), null, 2), 'utf8');
    fs.writeFileSync(hierarchyPath, JSON.stringify(Array.from(stored.hierarchy.values()), null, 2), 'utf8');
    fs.writeFileSync(membersPath, JSON.stringify(Array.from(stored.members.values()), null, 2), 'utf8');
  }

  private sanitizeId(raw: string): string {
    return raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
  }

  private generateId(): string {
    return `org_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }

  private generateRoleId(): string {
    return `role_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }

  private getStoragePath(orgId: string): string {
    return path.join(this.storageRoot, orgId);
  }

  private getOrgFilePath(orgId: string): string {
    return path.join(this.storageRoot, orgId, 'organization.json');
  }

  private getRolesFilePath(orgId: string): string {
    return path.join(this.storageRoot, orgId, 'roles.json');
  }

  private getHierarchyFilePath(orgId: string): string {
    return path.join(this.storageRoot, orgId, 'hierarchy.json');
  }

  private getMembersFilePath(orgId: string): string {
    return path.join(this.storageRoot, orgId, 'members.json');
  }

  private validateNoCycle(hierarchy: Map<string, HierarchyEntry>, roleId: string, newReportsTo: readonly string[]): boolean {
    const visited = new Set<string>();
    const visiting = new Set<string>();

    const dfs = (role: string): boolean => {
      if (visiting.has(role)) return true;
      if (visited.has(role)) return false;

      visiting.add(role);
      const entry = hierarchy.get(role);
      if (entry) {
        for (const parent of entry.reportsTo) {
          if (dfs(parent)) return true;
        }
      }
      visiting.delete(role);
      visited.add(role);
      return false;
    }

    for (const parent of newReportsTo) {
      if (dfs(parent)) return true;
    }
    return false;
  }

  private getDescendants(hierarchy: Map<string, HierarchyEntry>, roleId: string): string[] {
    const result: string[] = [];
    const queue = [roleId];

    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const [childId, entry] of hierarchy.entries()) {
        if (entry.reportsTo.includes(current)) {
          result.push(childId);
          queue.push(childId);
        }
      }
    }
    return result;
  }

  private getAncestors(hierarchy: Map<string, HierarchyEntry>, roleId: string): string[] {
    const result: string[] = [];
    const entry = hierarchy.get(roleId);
    if (!entry) return result;

    for (const parent of entry.reportsTo) {
      result.push(parent);
      result.push(...this.getAncestors(hierarchy, parent));
    }
    return result;
  }

  async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    await this.sparkRegistry.initialize?.();
    this.ensureStorageRoot();
    this.initialized = true;
  }

  async createOrganization(input: CreateOrganizationInput): Promise<OrganizationResult<Organization>> {
    await this.ensureInitialized();

    const orgId = this.sanitizeId(input.id ?? this.generateId());
    const now = new Date().toISOString();

    const roles = new Map<string, OrganizationRole>();

    for (const roleInput of input.roles ?? []) {
      const roleId = this.sanitizeId(roleInput.id ?? this.generateRoleId());
      const role: OrganizationRole = {
        id: roleId,
        name: roleInput.name.trim(),
        description: roleInput.description.trim(),
        permissions: roleInput.permissions ?? [],
        defaultBudgetPerDay: roleInput.defaultBudgetPerDay,
        createdAt: now,
        updatedAt: now,
      };
      roles.set(roleId, role);
    }

    const hierarchy = new Map<string, HierarchyEntry>();
    for (const entry of input.hierarchy ?? []) {
      const cleanRoleId = this.sanitizeId(entry.roleId);
      const cleanReportsTo = (entry.reportsTo ?? []).map(r => this.sanitizeId(r));
      const entryObj: HierarchyEntry = {
        roleId: cleanRoleId,
        reportsTo: cleanReportsTo,
      };
      hierarchy.set(cleanRoleId, entryObj);
    }

    // Validate no cycles in initial hierarchy
    for (const [roleId, entry] of hierarchy.entries()) {
      if (this.validateNoCycle(new Map(hierarchy), entry.roleId, entry.reportsTo)) {
        return {
          success: false,
          message: `Hierarchy cycle detected for role ${entry.roleId}`,
          error: 'HIERARCHY_CYCLE_DETECTED',
        };
      }
    }

    const org: Organization = {
      id: this.sanitizeId(input.id ?? this.generateId()),
      name: input.name.trim(),
      description: input.description.trim(),
      roles: Array.from(roles.values()),
      hierarchy: Array.from(hierarchy.values()),
      budgets: [],
      approvalChains: [],
      createdAt: now,
      updatedAt: now,
    };

    const stored: StoredOrganization = {
      org,
      roles,
      hierarchy,
      members: new Map(),
    };

    this.organizations.set(org.id, stored);
    this.persistOrganization(stored);

    return { success: true, message: 'Organization created', data: org };
  }

  async getOrganization(id: OrganizationId, options?: ListOrganizationsOptions): Promise<OrganizationResult<Organization | null>> {
    await this.ensureInitialized();

    const cleanId = this.sanitizeId(id);
    let stored = this.organizations.get(cleanId);

    if (!stored) {
      stored = this.loadOrganization(cleanId);
      if (stored) {
        this.organizations.set(cleanId, stored);
      }
    }

    if (!stored) {
      return { success: true, message: 'Organization not found', data: null };
    }

    let org = stored.org;
    if (options?.includeRoles) {
      org = { ...org, roles: Array.from(stored.roles.values()) };
    }
    if (options?.includeHierarchy) {
      org = { ...org, hierarchy: Array.from(stored.hierarchy.values()) };
    }

    return { success: true, message: 'Organization retrieved', data: org };
  }

  async listOrganizations(options?: ListOrganizationsOptions): Promise<OrganizationResult<readonly Organization[]>> {
    await this.ensureInitialized();

    this.ensureStorageRoot();
    const entries = fs.readdirSync(this.storageRoot, { withFileTypes: true });
    const orgs: Organization[] = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const result = await this.getOrganization(entry.name, options);
      if (result.data) orgs.push(result.data);
    }

    return { success: true, message: `Listed ${orgs.length} organizations`, data: orgs };
  }

  async updateOrganization(id: OrganizationId, input: UpdateOrganizationInput): Promise<OrganizationResult<Organization>> {
    await this.ensureInitialized();

    const cleanId = this.sanitizeId(id);
    const stored = this.organizations.get(cleanId) ?? this.loadOrganization(cleanId);

    if (!stored) {
      return { success: false, message: `Organization "${cleanId}" not found`, error: 'ORGANIZATION_NOT_FOUND' };
    }

    const now = new Date().toISOString();
    let org = stored.org;

    if (input.name !== undefined) org = { ...org, name: input.name.trim() };
    if (input.description !== undefined) org = { ...org, description: input.description.trim() };
    if (input.roles !== undefined) {
      for (const roleInput of input.roles) {
        if (!roleInput.id) {
          return { success: false, message: 'Role ID required for update', error: 'VALIDATION_ERROR' };
        }
        const cleanRoleId = this.sanitizeId(roleInput.id);
        const existingRole = stored.roles.get(cleanRoleId);
        if (!existingRole) {
          return { success: false, message: `Role "${cleanRoleId}" not found`, error: 'ROLE_NOT_FOUND' };
        }
        const updatedRole: OrganizationRole = {
          ...existingRole,
          name: roleInput.name !== undefined ? roleInput.name.trim() : existingRole.name,
          description: roleInput.description !== undefined ? roleInput.description.trim() : existingRole.description,
          permissions: roleInput.permissions !== undefined ? roleInput.permissions : existingRole.permissions,
          defaultBudgetPerDay: roleInput.defaultBudgetPerDay !== undefined ? roleInput.defaultBudgetPerDay : existingRole.defaultBudgetPerDay,
          updatedAt: now,
        };
        stored.roles.set(cleanRoleId, updatedRole);
      }
    }
    if (input.hierarchy !== undefined) {
      const newHierarchy = new Map<string, HierarchyEntry>();
      for (const entry of input.hierarchy) {
        const cleanRoleId = this.sanitizeId(entry.roleId);
        const cleanReportsTo = (entry.reportsTo ?? []).map(r => this.sanitizeId(r));
        newHierarchy.set(cleanRoleId, { roleId: cleanRoleId, reportsTo: cleanReportsTo });
      }
      // Validate no cycles
      for (const [roleId, entry] of newHierarchy.entries()) {
        if (this.validateNoCycle(newHierarchy, entry.roleId, entry.reportsTo)) {
          return { success: false, message: `Hierarchy cycle detected for role ${entry.roleId}`, error: 'HIERARCHY_CYCLE_DETECTED' };
        }
      }
      stored.hierarchy = newHierarchy;
    }
    if (input.budgets !== undefined) {
      // Budget updates handled by BudgetService
    }
    if (input.approvalChains !== undefined) {
      // Approval chain updates handled by ApprovalWorkflowService
    }

    const updatedOrg = { ...org, updatedAt: now };
    const storedUpdated: StoredOrganization = { ...stored, org: updatedOrg };
    this.organizations.set(cleanId, storedUpdated);
    this.persistOrganization(storedUpdated);

    return { success: true, message: 'Organization updated', data: updatedOrg };
  }

  async deleteOrganization(id: OrganizationId): Promise<OrganizationResult<void>> {
    await this.ensureInitialized();

    const cleanId = this.sanitizeId(id);
    const existed = this.organizations.delete(cleanId);

    if (!existed) {
      const loaded = this.loadOrganization(cleanId);
      if (loaded) {
        this.organizations.delete(cleanId);
      } else {
        return { success: false, message: `Organization "${cleanId}" not found`, error: 'ORGANIZATION_NOT_FOUND' };
      }
    }

    const orgPath = this.getStoragePath(cleanId);
    if (fs.existsSync(orgPath)) {
      try {
        fs.rmSync(orgPath, { recursive: true, force: true });
      } catch {
        // Degrade gracefully
      }
    }

    return { success: true, message: 'Organization deleted' };
  }

  // Role management

  async addRole(orgId: OrganizationId, input: CreateRoleInput): Promise<OrganizationResult<OrganizationRole>> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const stored = this.organizations.get(cleanOrgId) ?? this.loadOrganization(cleanOrgId);

    if (!stored) {
      return { success: false, message: `Organization "${cleanOrgId}" not found`, error: 'ORGANIZATION_NOT_FOUND' };
    }

    const roleId = this.sanitizeId(input.id ?? this.generateRoleId());
    if (stored.roles.has(roleId)) {
      return { success: false, message: `Role "${roleId}" already exists`, error: 'ROLE_ID_CONFLICT' };
    }

    const now = new Date().toISOString();
    const role: OrganizationRole = {
      id: roleId,
      name: input.name.trim(),
      description: input.description.trim(),
      permissions: input.permissions ?? [],
      defaultBudgetPerDay: input.defaultBudgetPerDay,
      createdAt: now,
      updatedAt: now,
    };

    stored.roles.set(roleId, role);
    stored.org = { ...stored.org, roles: Array.from(stored.roles.values()), updatedAt: now };
    this.persistOrganization(stored);

    return { success: true, message: 'Role created', data: role };
  }

  async updateRole(orgId: OrganizationId, input: UpdateRoleInput): Promise<OrganizationResult<OrganizationRole>> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const cleanRoleId = this.sanitizeId(input.id);
    const stored = this.organizations.get(cleanOrgId) ?? this.loadOrganization(cleanOrgId);

    if (!stored) {
      return { success: false, message: `Organization "${cleanOrgId}" not found`, error: 'ORGANIZATION_NOT_FOUND' };
    }

    const existingRole = stored.roles.get(cleanRoleId);
    if (!existingRole) {
      return { success: false, message: `Role "${cleanRoleId}" not found`, error: 'ROLE_NOT_FOUND' };
    }

    const now = new Date().toISOString();
    const updatedRole: OrganizationRole = {
      ...existingRole,
      name: input.name !== undefined ? input.name.trim() : existingRole.name,
      description: input.description !== undefined ? input.description.trim() : existingRole.description,
      permissions: input.permissions !== undefined ? input.permissions : existingRole.permissions,
      defaultBudgetPerDay: input.defaultBudgetPerDay !== undefined ? input.defaultBudgetPerDay : existingRole.defaultBudgetPerDay,
      updatedAt: now,
    };

    stored.roles.set(cleanRoleId, updatedRole);
    stored.org = { ...stored.org, roles: Array.from(stored.roles.values()), updatedAt: now };
    this.persistOrganization(stored);

    return { success: true, message: 'Role updated', data: updatedRole };
  }

  async removeRole(orgId: OrganizationId, roleId: RoleId): Promise<OrganizationResult<void>> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const cleanRoleId = this.sanitizeId(roleId);
    const stored = this.organizations.get(cleanOrgId) ?? this.loadOrganization(cleanOrgId);

    if (!stored) {
      return { success: false, message: `Organization "${cleanOrgId}" not found`, error: 'ORGANIZATION_NOT_FOUND' };
    }

    if (!stored.roles.has(cleanRoleId)) {
      return { success: false, message: `Role "${cleanRoleId}" not found`, error: 'ROLE_NOT_FOUND' };
    }

    // Check if role has members
    for (const member of stored.members.values()) {
      if (member.roleId === cleanRoleId) {
        return { success: false, message: `Role "${cleanRoleId}" has assigned members, reassign first`, error: 'VALIDATION_ERROR' };
      }
    }

    // Check if role is in hierarchy
    if (stored.hierarchy.has(cleanRoleId)) {
      return { success: false, message: `Role "${cleanRoleId}" is in hierarchy, remove from hierarchy first`, error: 'VALIDATION_ERROR' };
    }

    // Check if other roles report to this role
    for (const entry of stored.hierarchy.values()) {
      if (entry.reportsTo.includes(cleanRoleId)) {
        return { success: false, message: `Other roles report to "${cleanRoleId}", update hierarchy first`, error: 'VALIDATION_ERROR' };
      }
    }

    stored.roles.delete(cleanRoleId);
    stored.org = { ...stored.org, roles: Array.from(stored.roles.values()), updatedAt: new Date().toISOString() };
    this.persistOrganization(stored);

    return { success: true, message: 'Role removed' };
  }

  async getRole(orgId: OrganizationId, roleId: RoleId): Promise<OrganizationResult<OrganizationRole | null>> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const cleanRoleId = this.sanitizeId(roleId);
    const stored = this.organizations.get(cleanOrgId) ?? this.loadOrganization(cleanOrgId);

    if (!stored) {
      return { success: false, message: `Organization "${cleanOrgId}" not found`, error: 'ORGANIZATION_NOT_FOUND', data: null };
    }

    const role = stored.roles.get(cleanRoleId) ?? null;
    return { success: true, message: 'Role retrieved', data: role };
  }

  async listRoles(orgId: OrganizationId): Promise<OrganizationResult<readonly OrganizationRole[]>> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const stored = this.organizations.get(cleanOrgId) ?? this.loadOrganization(cleanOrgId);

    if (!stored) {
      return { success: false, message: `Organization "${cleanOrgId}" not found`, error: 'ORGANIZATION_NOT_FOUND', data: [] };
    }

    return { success: true, message: 'Roles listed', data: Array.from(stored.roles.values()) };
  }

  // Hierarchy management

  async addHierarchyEntry(orgId: OrganizationId, entry: CreateHierarchyEntryInput): Promise<OrganizationResult<HierarchyEntry>> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const stored = this.organizations.get(cleanOrgId) ?? this.loadOrganization(cleanOrgId);

    if (!stored) {
      return { success: false, message: `Organization "${cleanOrgId}" not found`, error: 'ORGANIZATION_NOT_FOUND' };
    }

    const cleanRoleId = this.sanitizeId(entry.roleId);
    if (!stored.roles.has(cleanRoleId)) {
      return { success: false, message: `Role "${cleanRoleId}" not found in organization`, error: 'ROLE_NOT_FOUND' };
    }

    const cleanReportsTo = (entry.reportsTo ?? []).map(r => this.sanitizeId(r));
    for (const parent of cleanReportsTo) {
      if (!stored.roles.has(parent)) {
        return { success: false, message: `Parent role "${parent}" not found in organization`, error: 'ROLE_NOT_FOUND' };
      }
      if (parent === cleanRoleId) {
        return { success: false, message: 'Role cannot report to itself', error: 'VALIDATION_ERROR' };
      }
    }

    // Check for cycles
    const testHierarchy = new Map(stored.hierarchy);
    testHierarchy.set(cleanRoleId, { roleId: cleanRoleId, reportsTo: cleanReportsTo });
    if (this.validateNoCycle(testHierarchy, cleanRoleId, cleanReportsTo)) {
      return { success: false, message: 'Adding this entry would create a cycle', error: 'HIERARCHY_CYCLE_DETECTED' };
    }

    const entryObj: HierarchyEntry = { roleId: cleanRoleId, reportsTo: cleanReportsTo };
    stored.hierarchy.set(cleanRoleId, entryObj);
    stored.org = { ...stored.org, hierarchy: Array.from(stored.hierarchy.values()), updatedAt: new Date().toISOString() };
    this.persistOrganization(stored);

    return { success: true, message: 'Hierarchy entry added', data: entryObj };
  }

  async removeHierarchyEntry(orgId: OrganizationId, roleId: RoleId, reportsTo: RoleId): Promise<OrganizationResult<void>> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const cleanRoleId = this.sanitizeId(roleId);
    const cleanReportsTo = this.sanitizeId(reportsTo);
    const stored = this.organizations.get(cleanOrgId) ?? this.loadOrganization(cleanOrgId);

    if (!stored) {
      return { success: false, message: `Organization "${cleanOrgId}" not found`, error: 'ORGANIZATION_NOT_FOUND' };
    }

    const entry = stored.hierarchy.get(cleanRoleId);
    if (!entry) {
      return { success: false, message: `Hierarchy entry for role "${roleId}" not found`, error: 'VALIDATION_ERROR' };
    }

    if (!entry.reportsTo.includes(cleanReportsTo)) {
      return { success: false, message: `Role "${roleId}" does not report to "${reportsTo}"`, error: 'VALIDATION_ERROR' };
    }

    const newReportsTo = entry.reportsTo.filter(r => r !== cleanReportsTo);
    if (newReportsTo.length === 0) {
      stored.hierarchy.delete(cleanRoleId);
    } else {
      stored.hierarchy.set(cleanRoleId, { ...entry, reportsTo: newReportsTo });
    }

    stored.org = { ...stored.org, hierarchy: Array.from(stored.hierarchy.values()), updatedAt: new Date().toISOString() };
    this.persistOrganization(stored);

    return { success: true, message: 'Hierarchy entry removed' };
  }

  async getHierarchy(orgId: OrganizationId): Promise<OrganizationResult<readonly HierarchyEntry[]>> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const stored = this.organizations.get(cleanOrgId) ?? this.loadOrganization(cleanOrgId);

    if (!stored) {
      return { success: false, message: `Organization "${cleanOrgId}" not found`, error: 'ORGANIZATION_NOT_FOUND', data: [] };
    }

    return { success: true, message: 'Hierarchy retrieved', data: Array.from(stored.hierarchy.values()) };
  }

  async getReportingChain(orgId: OrganizationId, roleId: RoleId): Promise<OrganizationResult<readonly RoleId[]>> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const cleanRoleId = this.sanitizeId(roleId);
    const stored = this.organizations.get(cleanOrgId) ?? this.loadOrganization(cleanOrgId);

    if (!stored) {
      return { success: false, message: `Organization "${cleanOrgId}" not found`, error: 'ORGANIZATION_NOT_FOUND', data: [] };
    }

    const chain = this.getAncestors(stored.hierarchy, cleanRoleId);
    return { success: true, message: 'Reporting chain retrieved', data: chain };
  }

  async getSubordinates(orgId: OrganizationId, roleId: RoleId): Promise<OrganizationResult<readonly RoleId[]>> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const cleanRoleId = this.sanitizeId(roleId);
    const stored = this.organizations.get(cleanOrgId) ?? this.loadOrganization(cleanOrgId);

    if (!stored) {
      return { success: false, message: `Organization "${cleanOrgId}" not found`, error: 'ORGANIZATION_NOT_FOUND', data: [] };
    }

    const subs = this.getDescendants(stored.hierarchy, cleanRoleId);
    return { success: true, message: 'Subordinates retrieved', data: subs };
  }

  async validateNoCycle(orgId: OrganizationId, roleId: RoleId, newReportsTo: readonly RoleId[]): Promise<{ valid: boolean; errors: readonly OrganizationError[]; warnings: readonly string[] }> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const stored = this.organizations.get(cleanOrgId) ?? this.loadOrganization(cleanOrgId);

    if (!stored) {
      return { valid: false, errors: ['ORGANIZATION_NOT_FOUND'], warnings: [] };
    }

    const testHierarchy = new Map(stored.hierarchy);
    const cleanRoleId = this.sanitizeId(roleId);
    const cleanReportsTo = newReportsTo.map(r => this.sanitizeId(r));
    testHierarchy.set(cleanRoleId, { roleId: cleanRoleId, reportsTo: cleanReportsTo });

    const hasCycle = this.validateNoCycle(testHierarchy, cleanRoleId, cleanReportsTo);
    if (hasCycle) {
      return { valid: false, errors: ['HIERARCHY_CYCLE_DETECTED'], warnings: [] };
    }

    return { valid: true, errors: [], warnings: [] };
  }

  // Spark membership

  async assignSparkToOrg(orgId: OrganizationId, sparkId: string, roleId: RoleId): Promise<OrganizationResult<void>> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const cleanRoleId = this.sanitizeId(roleId);
    const cleanSparkId = sparkId.trim();

    const stored = this.organizations.get(cleanOrgId) ?? this.loadOrganization(cleanOrgId);

    if (!stored) {
      return { success: false, message: `Organization "${cleanOrgId}" not found`, error: 'ORGANIZATION_NOT_FOUND' };
    }

    if (!stored.roles.has(cleanRoleId)) {
      return { success: false, message: `Role "${cleanRoleId}" not found in organization`, error: 'ROLE_NOT_FOUND' };
    }

    // Verify spark exists in registry
    const spark = await this.sparkRegistry.getSpark(cleanSparkId);
    if (!spark) {
      return { success: false, message: `Spark "${cleanSparkId}" not found in registry`, error: 'SPARK_NOT_IN_ORG' };
    }

    // Check if spark already in another org (optional: allow multi-org)
    for (const existingSparkId of stored.members.keys()) {
      if (existingSparkId === cleanSparkId) {
        const member = stored.members.get(cleanSparkId)!;
        if (member.roleId === cleanRoleId) {
          return { success: true, message: 'Spark already assigned to this role' };
        }
        // Allow reassignment
        break;
      }
    }

    stored.members.set(cleanSparkId, {
      sparkId: cleanSparkId,
      roleId: cleanRoleId,
      joinedAt: new Date().toISOString(),
    });

    // Update spark's organization metadata
    const sparkDef = await this.sparkRegistry.getSpark(cleanSparkId);
    if (sparkDef) {
      await this.sparkRegistry.updateSpark(cleanSparkId, {
        organization: {
          orgId: this.sanitizeId(orgId) as any,
          roleId: cleanRoleId,
          reportsTo: undefined,
          budgetPerDay: undefined,
          approvalChainId: undefined,
          approvalChain: undefined,
        } as any,
      });
    }

    this.persistOrganization({ org: stored.org, roles: stored.roles, hierarchy: stored.hierarchy, members: stored.members });
    return { success: true, message: 'Spark assigned to organization' };
  }

  async removeSparkFromOrg(orgId: OrganizationId, sparkId: string): Promise<OrganizationResult<void>> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const cleanSparkId = sparkId.trim();
    const stored = this.organizations.get(this.sanitizeId(orgId)) ?? this.loadOrganization(this.sanitizeId(orgId));

    if (!stored) {
      return { success: false, message: `Organization "${cleanOrgId}" not found`, error: 'ORGANIZATION_NOT_FOUND' };
    }

    if (!stored.members.has(cleanSparkId)) {
      return { success: false, message: `Spark "${cleanSparkId}" not in organization`, error: 'SPARK_NOT_IN_ORG' };
    }

    stored.members.delete(cleanSparkId);
    this.persistOrganization({ org: stored.org, roles: stored.roles, hierarchy: stored.hierarchy, members: stored.members });

    // Clear spark's org metadata
    const sparkDef = await this.sparkRegistry.getSpark(cleanSparkId);
    if (sparkDef) {
      await this.sparkRegistry.updateSpark(cleanSparkId, {
        organization: undefined,
      } as any);
    }

    return { success: true, message: 'Spark removed from organization' };
  }

  async changeSparkRole(orgId: OrganizationId, sparkId: string, newRoleId: RoleId): Promise<OrganizationResult<void>> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const cleanSparkId = sparkId.trim();
    const cleanNewRoleId = this.sanitizeId(newRoleId);
    const stored = this.organizations.get(this.sanitizeId(orgId)) ?? this.loadOrganization(this.sanitizeId(orgId));

    if (!stored) {
      return { success: false, message: `Organization "${cleanOrgId}" not found`, error: 'ORGANIZATION_NOT_FOUND' };
    }

    if (!stored.roles.has(cleanNewRoleId)) {
      return { success: false, message: `Role "${cleanNewRoleId}" not found`, error: 'ROLE_NOT_FOUND' };
    }

    if (!stored.members.has(cleanSparkId)) {
      return { success: false, message: `Spark "${cleanSparkId}" not in organization`, error: 'SPARK_NOT_IN_ORG' };
    }

    stored.members.set(cleanSparkId, {
      ...stored.members.get(cleanSparkId)!,
      roleId: cleanNewRoleId,
    });

    this.persistOrganization({ org: stored.org, roles: stored.roles, hierarchy: stored.hierarchy, members: stored.members });
    return { success: true, message: 'Spark role changed' };
  }

  async getOrganizationMembers(orgId: OrganizationId, query?: { roleId?: string; includeInactive?: boolean }): Promise<OrganizationResult<readonly { sparkId: string; roleId: RoleId; joinedAt: string }[]>> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const stored = this.organizations.get(cleanOrgId) ?? this.loadOrganization(cleanOrgId);

    if (!stored) {
      return { success: false, message: `Organization "${cleanOrgId}" not found`, error: 'ORGANIZATION_NOT_FOUND', data: [] };
    }

    let members = Array.from(stored.members.entries()).map(([sparkId, member]) => ({
      sparkId,
      roleId: member.roleId,
      joinedAt: member.joinedAt,
    }));

    if (query?.roleId) {
      const cleanRoleId = this.sanitizeId(query.roleId);
      members = members.filter(m => m.roleId === cleanRoleId);
    }

    return { success: true, message: 'Members listed', data: members };
  }

  async getSparkMembership(sparkId: string): Promise<OrganizationResult<{ orgId: OrganizationId; roleId: RoleId } | null>> {
    await this.ensureInitialized();

    const cleanSparkId = sparkId.trim();

    for (const orgId of this.organizations.keys()) {
      const stored = this.organizations.get(orgId) ?? this.loadOrganization(orgId);
      if (stored && stored.members.has(cleanSparkId)) {
        const member = stored.members.get(cleanSparkId)!;
        return { success: true, message: 'Membership found', data: { orgId: orgId as OrganizationId, roleId: member.roleId } };
      }
    }

    return { success: true, message: 'No membership found', data: null };
  }

  // Validation

  async validateOrganization(orgId: OrganizationId): Promise<{ valid: boolean; errors: readonly OrganizationError[]; warnings: readonly string[] }> {
    await this.ensureInitialized();

    const cleanOrgId = this.sanitizeId(orgId);
    const stored = this.organizations.get(cleanOrgId) ?? this.loadOrganization(cleanOrgId);

    if (!stored) {
      return { valid: false, errors: ['ORGANIZATION_NOT_FOUND'], warnings: [] };
    }

    const errors: OrganizationError[] = [];
    const warnings: string[] = [];

    // Check hierarchy cycles
    for (const [roleId, entry] of stored.hierarchy.entries()) {
      const testHierarchy = new Map(stored.hierarchy);
      if (this.validateNoCycle(new Map(stored.hierarchy), roleId, entry.reportsTo)) {
        errors.push('HIERARCHY_CYCLE_DETECTED');
      }
    }

    // Check for orphan roles (no members, not in hierarchy)
    for (const [roleId, role] of stored.roles.entries()) {
      const hasMembers = Array.from(stored.members.values()).some(m => m.roleId === roleId);
      const inHierarchy = stored.hierarchy.has(roleId);
      const isReferenced = Array.from(stored.hierarchy.values()).some(e => e.reportsTo.includes(roleId));

      if (!hasMembers && !inHierarchy && !isReferenced) {
        warnings.push(`Role "${roleId}" is orphan (no members, not in hierarchy)`);
      }
    }

    return { valid: errors.length === 0, errors, warnings };
  }

  private validateNoCycle(hierarchy: Map<string, HierarchyEntry>, roleId: string, newReportsTo: readonly string[]): boolean {
    const visited = new Set<string>();
    const visiting = new Set<string>();

    const dfs = (role: string): boolean => {
      if (visiting.has(role)) return true;
      if (visited.has(role)) return false;

      visiting.add(role);
      const entry = hierarchy.get(role);
      if (entry) {
        for (const parent of entry.reportsTo) {
          if (dfs(parent)) return true;
        }
      }
      visiting.delete(role);
      visited.add(role);
      return false;
    }

    for (const parent of newReportsTo) {
      if (dfs(parent)) return true;
    }
    return false;
  }

  private getDescendants(hierarchy: Map<string, HierarchyEntry>, roleId: string): string[] {
    const result: string[] = [];
    const queue = [roleId];

    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const [childId, entry] of hierarchy.entries()) {
        if (entry.reportsTo.includes(current)) {
          result.push(childId);
          queue.push(childId);
        }
      }
    }
    return result;
  }

  private getAncestors(hierarchy: Map<string, HierarchyEntry>, roleId: string): string[] {
    const result: string[] = [];
    const entry = hierarchy.get(roleId);
    if (!entry) return result;

    for (const parent of entry.reportsTo) {
      result.push(parent);
      result.push(...this.getAncestors(hierarchy, parent));
    }
    return result;
  }
}

export async function createOrganizationChartService(
  options: OrganizationChartServiceOptions = {}
): Promise<import('../contracts/OrganizationChartService.js').IOrganizationChartService> {
  return new OrganizationChartService(options);
}