/**
 * OrgFunctionExecutor — single execution core for all /org operations.
 *
 * Slash-command declaration lives in `src/domain/commands/canonicalCommands.ts`
 * (CANONICAL_COMMANDS). This module is the ONE implementation: the CLI
 * (`ZavorthOrgCommand`), the channel pack (`SharedSurfaceOrgCommandPack`),
 * and the LLM meta-tool (`OrgCommandTool`) are thin adapters that map their
 * input into an `OrgFunctionCall` and render the `OrgFunctionResult`.
 *
 * Integrates with existing OrganizationChartService, BudgetService, and
 * ApprovalWorkflowService — no duplication, no parallel systems.
 *
 * Service injection: pass `orgService` / `budgetService` / `approvalService`
 * to reuse caller-owned instances (e.g. with SparkRegistryService,
 * GrantKernel, or UnifiedApprovalHarnessService already wired). When omitted,
 * cached defaults rooted at `storageRoot` are used.
 */

import * as path from 'node:path';

import { homeDirectory } from '@zavorth/config/processEnvironment.js';

import { OrganizationChartService } from './OrganizationChartService.js';
import type { OrganizationChartServiceOptions } from '../../contracts/OrganizationChartService.js';
import { BudgetService } from './BudgetService.js';
import type { BudgetServiceOptions } from '../../contracts/BudgetService.js';
import { ApprovalWorkflowService } from './ApprovalWorkflowService.js';
import type { ApprovalWorkflowServiceOptions } from '../../contracts/ApprovalWorkflowService.js';
import {
  handleApprovalChainCreate,
  handleApprovalChainList,
  handleApprovalChainGet,
  handleApprovalChainUpdate,
  handleApprovalChainDelete,
} from './approval_chain_handlers.js';
import type {
  CreateOrganizationInput,
  CreateRoleInput,
  CreateHierarchyEntryInput,
  CreateApprovalChainInput,
  OrganizationRole,
  HierarchyEntry,
  BudgetSatoshis,
  OrganizationId,
  RoleId,
} from '../../contracts/OrganizationContracts.js';

// ── Types ───────────────────────────────────────────────────────────────────

export interface OrgFunctionCall {
  readonly name: string;
  readonly arguments: Record<string, unknown>;
}

export interface OrgFunctionResult {
  readonly success: boolean;
  readonly message: string;
  readonly data?: unknown;
  readonly error?: string;
}

export interface OrgExecutorOptions {
  readonly storageRoot?: string;
  readonly orgService?: OrganizationChartService;
  readonly budgetService?: BudgetService;
  readonly approvalService?: ApprovalWorkflowService;
  readonly approverSparkId?: string;
}

export type { OrganizationChartServiceOptions, BudgetServiceOptions, ApprovalWorkflowServiceOptions };

/**
 * Raised for malformed organization structure input. The executor turns this
 * into a fail-closed OrgFunctionResult so a caller (human or LLM) always
 * receives the offending position instead of a partially created org.
 */
export class OrganizationInputError extends Error {}

/**
 * Raised when no organization matches the identifier the caller used. The
 * message carries the available organizations so the caller never has to
 * guess which id to type.
 */
class OrganizationNotFoundError extends Error {}

// ── LLM Function Calling Schemas (Meta Tools Visible to LLM) ────────────────

/**
 * JSON Schema definitions for all /org functions.
 * Pass these to the LLM as available tools for function calling.
 * These make /org commands visible and callable by LLMs automatically.
 */
export const ORG_FUNCTIONS: readonly {
  readonly name: string;
  readonly description: string;
  readonly parameters: Record<string, unknown>;
}[] = [
  {
    name: 'org_create',
    description: 'Create a new organization. Accepts roles (with names), hierarchy (who reports to whom), budgets, and approval chains so the whole structure is created in one call.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Organization name (e.g. "Acme Corp")' },
        description: { type: 'string', description: 'Organization description (optional)' },
        roles: {
          type: 'array',
          description: 'Roles to create with the organization.',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'Role display name (e.g. "Lead Developer")' },
              id: { type: 'string', description: 'Optional role id; derived from the name when omitted' },
              description: { type: 'string', description: 'Role description' },
              permissions: { type: 'array', items: { type: 'string' }, description: 'Permission strings for this role' },
            },
            required: ['name'],
          },
        },
        hierarchy: {
          type: 'array',
          description: 'Reporting lines between roles. Each entry names a role and the roles it reports to.',
          items: {
            type: 'object',
            properties: {
              role: { type: 'string', description: 'Role name or id that reports upward' },
              reportsTo: {
                type: 'array',
                items: { type: 'string' },
                description: 'Role names or ids it reports to (empty = top level)',
              },
            },
            required: ['role'],
          },
        },
        approvalChains: {
          type: 'array',
          description: 'Approval chains to create with the organization. Each chain defines a sequence of approvers.',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'Chain name (e.g. "Deploy Approval")' },
              description: { type: 'string', description: 'Chain description' },
              entries: {
                type: 'array',
                description: 'Approvers in sequence. Each entry is a Spark ID or role name.',
                items: {
                  type: 'object',
                  properties: {
                    sparkId: { type: 'string', description: 'Spark ID of the approver (optional if roleId provided)' },
                    roleId: { type: 'string', description: 'Role ID of the approver (optional if sparkId provided)' },
                    required: { type: 'boolean', description: 'Whether this approval is required (default: true)' },
                  },
                  additionalProperties: false,
                },
              },
              required: ['name', 'entries'],
              additionalProperties: false,
            },
          },
        },
      },
      required: ['name'],
      additionalProperties: false,
    },
  },
  {
    name: 'org_add',
    description: 'Assign a Spark to an organization with a specific role. The role may be given by display name (e.g. "Lead Developer") or id; when the role does not exist yet it is created automatically so the assignment never dead-ends.',
    parameters: {
      type: 'object',
      properties: {
        orgId: { type: 'string', description: 'Organization ID (e.g. "acme-corp")' },
        sparkId: { type: 'string', description: 'Spark ID to assign' },
        role: { type: 'string', description: 'Role display name or id (e.g. "Lead Developer")' },
      },
      required: ['orgId', 'sparkId', 'role'],
      additionalProperties: false,
    },
  },
  {
    name: 'org_role',
    description: 'Create a role inside an existing organization. Use when the structure needs a role that does not exist yet.',
    parameters: {
      type: 'object',
      properties: {
        orgId: { type: 'string', description: 'Organization ID' },
        name: { type: 'string', description: 'Role display name (e.g. "Security Auditor")' },
        description: { type: 'string', description: 'Role description' },
        permissions: { type: 'array', items: { type: 'string' }, description: 'Permission strings for this role' },
      },
      required: ['orgId', 'name'],
      additionalProperties: false,
    },
  },
  {
    name: 'org_hierarchy',
    description: 'Define or change reporting lines between roles in an organization (who each role reports to).',
    parameters: {
      type: 'object',
      properties: {
        orgId: { type: 'string', description: 'Organization ID' },
        entries: {
          type: 'array',
          description: 'Reporting lines. Each entry names a role and the roles it reports to.',
          items: {
            type: 'object',
            properties: {
              role: { type: 'string', description: 'Role name or id that reports upward' },
              reportsTo: {
                type: 'array',
                items: { type: 'string' },
                description: 'Role names or ids it reports to (empty = top level)',
              },
            },
            required: ['role'],
          },
        },
      },
      required: ['orgId', 'entries'],
      additionalProperties: false,
    },
  },
  {
    name: 'org_approve',
    description: 'Approve a pending approval request. Use when user wants to approve an approval request.',
    parameters: {
      type: 'object',
      properties: {
        requestId: { type: 'string', description: 'Approval request ID' },
      },
      required: ['requestId'],
      additionalProperties: false,
    },
  },
  {
    name: 'org_deny',
    description: 'Deny a pending approval request with a reason. Use when user wants to reject an approval.',
    parameters: {
      type: 'object',
      properties: {
        requestId: { type: 'string', description: 'Approval request ID' },
        reason: { type: 'string', description: 'Reason for denial' },
      },
      required: ['requestId', 'reason'],
      additionalProperties: false,
    },
  },
  {
    name: 'org_budget',
    description: 'Set a daily budget limit (in satoshis) for a Spark or Role within an organization.',
    parameters: {
      type: 'object',
      properties: {
        orgId: { type: 'string', description: 'Organization ID' },
        target: { type: 'string', description: 'Target type: "spark" or "role"', enum: ['spark', 'role'] },
        targetId: { type: 'string', description: 'Spark ID or Role ID' },
        satoshis: { type: 'number', description: 'Daily budget limit in satoshis (e.g. 50000)' },
      },
      required: ['orgId', 'target', 'targetId', 'satoshis'],
      additionalProperties: false,
    },
  },
  {
    name: 'org_chart',
    description: 'Show the organization chart: roles, hierarchy, and structure.',
    parameters: {
      type: 'object',
      properties: {
        orgId: { type: 'string', description: 'Organization ID' },
      },
      required: ['orgId'],
      additionalProperties: false,
    },
  },
  {
    name: 'org_members',
    description: 'List all members (Sparks) in an organization, optionally filtered by role.',
    parameters: {
      type: 'object',
      properties: {
        orgId: { type: 'string', description: 'Organization ID' },
        roleId: { type: 'string', description: 'Optional role ID to filter members' },
      },
      required: ['orgId'],
      additionalProperties: false,
    },
  },
  {
    name: 'org_approval_chain_create',
    description: 'Create an approval chain for an organization. An approval chain defines a sequence of approvers (Sparks or roles) that must approve requests in order. Use when setting up governance workflows.',
    parameters: {
      type: 'object',
      properties: {
        orgId: { type: 'string', description: 'Organization ID' },
        name: { type: 'string', description: 'Chain name (e.g. "Security Review")' },
        description: { type: 'string', description: 'Chain description' },
        entries: {
          type: 'array',
          description: 'Approvers in sequence. Each entry is a Spark ID or role name.',
          items: {
            type: 'object',
            properties: {
              sparkId: { type: 'string', description: 'Spark ID of the approver (optional if roleId provided)' },
              roleId: { type: 'string', description: 'Role ID of the approver (optional if sparkId provided)' },
              required: { type: 'boolean', description: 'Whether this approval is required (default: true)' },
            },
            required: ['sparkId', 'roleId'],
            additionalProperties: false,
          },
        },
      },
      required: ['orgId', 'name', 'entries'],
      additionalProperties: false,
    },
  },
  {
    name: 'org_approval_chain_list',
    description: 'List all approval chains in an organization.',
    parameters: {
      type: 'object',
      properties: {
        orgId: { type: 'string', description: 'Organization ID' },
      },
      required: ['orgId'],
      additionalProperties: false,
    },
  },
  {
    name: 'org_approval_chain_get',
    description: 'Get details of a specific approval chain.',
    parameters: {
      type: 'object',
      properties: {
        orgId: { type: 'string', description: 'Organization ID' },
        chainId: { type: 'string', description: 'Approval chain ID' },
      },
      required: ['orgId', 'chainId'],
      additionalProperties: false,
    },
  },
  {
    name: 'org_approval_chain_update',
    description: 'Update an existing approval chain. Can modify name, description, or entries.',
    parameters: {
      type: 'object',
      properties: {
        orgId: { type: 'string', description: 'Organization ID' },
        chainId: { type: 'string', description: 'Approval chain ID' },
        name: { type: 'string', description: 'New chain name (optional)' },
        description: { type: 'string', description: 'New chain description (optional)' },
        entries: {
          type: 'array',
          description: 'New entries to replace existing ones (optional)',
          items: {
            type: 'object',
            properties: {
              sparkId: { type: 'string', description: 'Spark ID of the approver' },
              roleId: { type: 'string', description: 'Role ID of the approver' },
              required: { type: 'boolean', description: 'Whether this approval is required' },
            },
            additionalProperties: false,
          },
        },
      },
      required: ['orgId', 'chainId'],
      additionalProperties: false,
    },
  },
  {
    name: 'org_approval_chain_delete',
    description: 'Delete an approval chain. Fails if the chain is referenced by any Spark.',
    parameters: {
      type: 'object',
      properties: {
        orgId: { type: 'string', description: 'Organization ID' },
        chainId: { type: 'string', description: 'Approval chain ID' },
      },
      required: ['orgId', 'chainId'],
      additionalProperties: false,
    },
  },
  {
    name: 'org_status',
    description: 'Validate organization structure: checks for cycles, orphan roles, and consistency.',
    parameters: {
      type: 'object',
      properties: {
        orgId: { type: 'string', description: 'Organization ID' },
      },
      required: ['orgId'],
      additionalProperties: false,
    },
  },
  {
    name: 'org_help',
    description: 'Show help information about available /org subcommands.',
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
];

// ── Service resolution ──────────────────────────────────────────────────────

const defaultStorageRoot = (() => {
  try {
    return path.resolve(homeDirectory() ?? '', '.zavorth');
  } catch {
    return path.resolve('.zavorth');
  }
})();

const cachedServices = new Map<string, {
  orgService: OrganizationChartService;
  budgetService: BudgetService;
  approvalService: ApprovalWorkflowService;
}>();

function getCachedServices(storageRoot: string): {
  orgService: OrganizationChartService;
  budgetService: BudgetService;
  approvalService: ApprovalWorkflowService;
} {
  let cached = cachedServices.get(storageRoot);
  if (!cached) {
    cached = {
      orgService: new OrganizationChartService({
        storageRoot: path.join(storageRoot, 'organizations'),
      }),
      budgetService: new BudgetService({
        storageRoot: path.join(storageRoot, 'organization-budgets'),
      }),
      approvalService: new ApprovalWorkflowService({
        storageRoot: path.join(storageRoot, 'organization-approvals'),
      }),
    };
    cachedServices.set(storageRoot, cached);
  }
  return cached;
}

// ── Public API ──────────────────────────────────────────────────────────────

/**
 * Get the function calling schemas for all /org operations.
 * Pass these to the LLM as available tools so it can call /org operations
 * automatically via function calling.
 */
export function getOrgFunctionSchemas(): readonly {
  readonly name: string;
  readonly description: string;
  readonly parameters: Record<string, unknown>;
}[] {
  return ORG_FUNCTIONS;
}

/**
 * Execute an /org function call from an LLM.
 * This is the main entry point for agentic /org execution.
 * The LLM selects a function name and arguments, this function executes them.
 *
 * `options` may be a plain storageRoot string (backward compatible) or an
 * `OrgExecutorOptions` object with injectable services.
 */
export async function executeOrgFunctionCall(
  call: OrgFunctionCall,
  options?: string | OrgExecutorOptions,
): Promise<OrgFunctionResult> {
  const opts: OrgExecutorOptions = typeof options === 'string' ? { storageRoot: options } : (options ?? {});
  const root = opts.storageRoot ?? defaultStorageRoot;
  const defaults = getCachedServices(root);
  const orgService = opts.orgService ?? defaults.orgService;
  const budgetService = opts.budgetService ?? defaults.budgetService;
  const approvalService = opts.approvalService ?? defaults.approvalService;

  await orgService.ensureInitialized();

  try {
    switch (call.name) {
      case 'org_create':
        return await handleCreate(orgService, approvalService, call.arguments);
      case 'org_add':
        return await handleAdd(orgService, call.arguments);
      case 'org_role':
        return await handleRole(orgService, call.arguments);
      case 'org_hierarchy':
        return await handleHierarchy(orgService, call.arguments);
      case 'org_approve':
        return await handleApprove(approvalService, call.arguments, opts.approverSparkId);
      case 'org_deny':
        return await handleDeny(approvalService, call.arguments, opts.approverSparkId);
      case 'org_budget':
        return await handleBudget(budgetService, orgService, call.arguments);
      case 'org_chart':
        return await handleChart(orgService, call.arguments);
      case 'org_members':
        return await handleMembers(orgService, call.arguments);
      case 'org_approval_chain_create':
        return await handleApprovalChainCreate(approvalService, call.arguments);
      case 'org_approval_chain_list':
        return await handleApprovalChainList(approvalService, call.arguments);
      case 'org_approval_chain_get':
        return await handleApprovalChainGet(approvalService, call.arguments);
      case 'org_approval_chain_update':
        return await handleApprovalChainUpdate(approvalService, call.arguments);
      case 'org_approval_chain_delete':
        return await handleApprovalChainDelete(approvalService, call.arguments);
      case 'org_status':
        return await handleStatus(orgService, call.arguments);
      case 'org_help':
        return {
          success: true,
          message: 'Available /org commands: ' + ORG_FUNCTIONS.map((f) => f.name).join(', '),
        };
      default:
        return {
          success: false,
          message: `Unknown function: ${call.name}`,
          error: 'UNKNOWN_FUNCTION',
        };
    }
  } catch (error: unknown) {
    if (error instanceof OrganizationInputError) {
      return {
        success: false,
        message: `Invalid organization structure: ${error.message}`,
        error: 'INVALID_STRUCTURE',
      };
    }
    if (error instanceof OrganizationNotFoundError) {
      return {
        success: false,
        message: error.message,
        error: 'ORGANIZATION_NOT_FOUND',
      };
    }
    const message = error instanceof Error ? error.message : String(error);
    return {
      success: false,
      message: `Internal error: ${message}`,
      error: 'INTERNAL_ERROR',
    };
  }
}

/**
 * Resolves the organization a caller means. Ids win; a name match is the
 * fallback, so `"/org chart Acme Corp"` and `"/org chart acme-corp"` both
 * work and a non-technical author never copies machine ids. When nothing
 * matches, the error lists what does exist — discovery instead of memorization.
 */
async function resolveOrganizationId(service: OrganizationChartService, identifier: string): Promise<OrganizationId> {
  const wanted = identifier.trim();
  if (!wanted) {
    throw new OrganizationNotFoundError('An organization id or name is required');
  }

  const direct = await service.getOrganization(wanted as OrganizationId);
  if (direct.success && direct.data) {
    return direct.data.id as OrganizationId;
  }

  const listed = await service.listOrganizations();
  if (!listed.success || !listed.data) {
    throw new OrganizationNotFoundError(`Organization "${wanted}" not found`);
  }

  const byName = listed.data.find(
    (org: { name: string; id: string }) => org.name.toLowerCase() === wanted.toLowerCase(),
  );
  if (byName) {
    return byName.id as OrganizationId;
  }

  const options = listed.data.map((org: { name: string; id: string }) => `${org.name} (${org.id})`);
  throw new OrganizationNotFoundError(
    options.length > 0
      ? `Organization "${wanted}" not found. Available organizations: ${options.join(', ')}`
      : `Organization "${wanted}" not found. No organizations exist yet — create one first.`,
  );
}

// ── Handlers ────────────────────────────────────────────────────────────────

async function handleCreate(
  service: OrganizationChartService,
  approvalService: ApprovalWorkflowService,
  args: Record<string, unknown>,
): Promise<OrgFunctionResult> {
  const name = String(args.name ?? '');
  const description = String(args.description ?? '');

  if (!name) {
    return { success: false, message: 'Organization name is required', error: 'MISSING_NAME' };
  }

  const roles = normalizeRoleInputs(args.roles);
  const hierarchy = normalizeHierarchyInputs(args.hierarchy, roles);

  // The id is derived from the name so `zavorth org chart "Acme Corp"` works.
  // Creating an organization that already exists must never overwrite it, so a
  // collision fails closed and reports the existing organization instead.
  const requestedId = String(args.id ?? '').trim() || slugifyRoleName(name);

  const existing = await service.getOrganization(requestedId as never);
  if (existing.success && existing.data) {
    return {
      success: false,
      message: `Organization "${existing.data.name}" already exists (id: ${existing.data.id}). `
        + `Use "/org add ${existing.data.id} <sparkId> <role>" to add a Spark, or pick a different name.`,
      error: 'ORGANIZATION_ALREADY_EXISTS',
    };
  }

  // Process approval chains if provided
  let approvalChains: CreateApprovalChainInput[] | undefined;
  const rawChains = args.approvalChains;
  if (Array.isArray(rawChains) && rawChains.length > 0) {
    approvalChains = rawChains.map((chain, index) => {
      const record = (chain ?? {}) as Record<string, unknown>;
      const name = String(record.name ?? '').trim();
      const description = String(record.description ?? '').trim();
      const rawEntries = record.entries;

      if (!name || !Array.isArray(rawEntries) || rawEntries.length === 0) {
        throw new OrganizationInputError(`Approval chain at position ${index} must have name and entries`);
      }

      const entries = rawEntries.map((entry, entryIndex) => {
        const entryRecord = (entry ?? {}) as Record<string, unknown>;
        const sparkId = String(entryRecord.sparkId ?? '').trim();
        const roleId = String(entryRecord.roleId ?? '').trim();
        const required = entryRecord.required === undefined ? true : Boolean(entryRecord.required);

        if (!sparkId && !roleId) {
          throw new OrganizationInputError(`Approval chain entry at position ${entryIndex} in chain "${name}" must have either sparkId or roleId`);
        }

        return {
          sparkId,
          ...(roleId ? { roleId: roleId as RoleId } : {}),
          required,
        };
      });

      return {
        name,
        description,
        entries,
      };
    });
  }

  const input: CreateOrganizationInput = {
    name,
    description,
    ...(roles.length > 0 ? { roles } : {}),
    ...(hierarchy.length > 0 ? { hierarchy } : {}),
    ...(approvalChains ? { approvalChains } : {}),
    ...(requestedId ? { id: requestedId as CreateOrganizationInput['id'] } : {}),
  };

  const result = await service.createOrganization(input);

  if (!result.success || !result.data) {
    return {
      success: false,
      message: result.message,
      error: result.error,
    };
  }

  const created = result.data;

  // Persist approval chains to ApprovalWorkflowService
  if (approvalChains && approvalChains.length > 0) {
    for (const chain of approvalChains) {
      await approvalService.createApprovalChain({
        name: chain.name,
        description: chain.description,
        entries: chain.entries,
      }, created.id);
    }
  }

  return {
    success: true,
    message: created.roles.length > 0
      ? `Organization "${created.name}" created with ${created.roles.length} role(s)`
      : `Organization "${created.name}" created successfully`,
    data: created,
  };
}

/**
 * Roles accept flexible agentic input: display names, ids, and permissions.
 * The name is the contract; the id is derived from it so a non-technical
 * author never has to invent slugs. Unknown-shaped entries are rejected here
 * rather than silently dropping a role the caller asked for.
 */
function normalizeRoleInputs(raw: unknown): readonly CreateRoleInput[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.map((entry, index) => {
    const record = (entry ?? {}) as Record<string, unknown>;
    const name = String(record.name ?? '').trim();
    if (!name) {
      throw new OrganizationInputError(`Role at position ${index} is missing a name`);
    }
    const roleId = String(record.id ?? '').trim() || slugifyRoleName(name);
    const role: CreateRoleInput = {
      id: roleId as CreateRoleInput['id'],
      name,
      description: String(record.description ?? '').trim() || name,
      permissions: toStringArray(record.permissions),
    };
    return role;
  });
}

function normalizeHierarchyInputs(
  raw: unknown,
  roles: readonly CreateRoleInput[],
): readonly CreateHierarchyEntryInput[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const idByName = new Map<string, string>();
  for (const role of roles) {
    idByName.set(role.name.toLowerCase(), role.id as string);
    idByName.set(String(role.id).toLowerCase(), role.id as string);
  }
  return raw.map((rawEntry, index) => {
    const record = (rawEntry ?? {}) as Record<string, unknown>;
    const roleName = String(record.role ?? record.roleId ?? '').trim();
    if (!roleName) {
      throw new OrganizationInputError(`Hierarchy entry at position ${index} is missing a role`);
    }
    const roleId = idByName.get(roleName.toLowerCase()) ?? roleName;
    const reportsTo = toStringArray(record.reportsTo).map(
      (value) => (idByName.get(value.toLowerCase()) ?? value) as CreateHierarchyEntryInput['roleId'],
    );
    const normalizedEntry: CreateHierarchyEntryInput = {
      roleId: roleId as CreateHierarchyEntryInput['roleId'],
      reportsTo,
    };
    return normalizedEntry;
  });
}

function slugifyRoleName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function toStringArray(raw: unknown): readonly string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .map((value) => String(value ?? '').trim())
    .filter((value) => value.length > 0);
}

async function handleAdd(
  service: OrganizationChartService,
  args: Record<string, unknown>,
): Promise<OrgFunctionResult> {
  const orgId = String(args.orgId ?? '');
  const sparkId = String(args.sparkId ?? '');
  const role = String(args.roleId ?? args.role ?? '').trim();

  if (!orgId || !sparkId || !role) {
    return { success: false, message: 'orgId, sparkId, and role are required', error: 'MISSING_ARGS' };
  }

  const resolvedOrgId = await resolveOrganizationId(service, orgId);
  const rolesResult = await service.listRoles(resolvedOrgId);
  if (!rolesResult.success || !rolesResult.data) {
    return { success: false, message: rolesResult.message, error: rolesResult.error ?? 'ORG_NOT_FOUND' };
  }

  const existing = rolesResult.data.find(
    (candidate: OrganizationRole) =>
      candidate.id.toLowerCase() === role.toLowerCase() ||
      candidate.name.toLowerCase() === role.toLowerCase(),
  );

  let roleId = existing?.id;
  let createdRole: OrganizationRole | undefined;
  if (!roleId) {
    const roleName = role;
    const created = await service.addRole(resolvedOrgId, {
      name: roleName,
      description: roleName,
      permissions: [],
    });
    if (!created.success || !created.data) {
      return { success: false, message: created.message, error: created.error };
    }
    roleId = created.data.id;
    createdRole = created.data;
  }

  const result = await service.assignSparkToOrg(resolvedOrgId, sparkId, roleId);

  if (!result.success) {
    return { success: false, message: result.message, error: result.error };
  }

  return {
    success: true,
    message: createdRole
      ? `Spark "${sparkId}" assigned to organization "${orgId}" with role "${createdRole.name}" (role created automatically)`
      : `Spark "${sparkId}" assigned to organization "${orgId}" with role "${role}"`,
    data: { sparkId, roleId, roleCreated: createdRole ?? null },
  };
}

async function handleRole(
  service: OrganizationChartService,
  args: Record<string, unknown>,
): Promise<OrgFunctionResult> {
  const orgId = String(args.orgId ?? '');
  const name = String(args.name ?? '').trim();

  if (!orgId || !name) {
    return { success: false, message: 'orgId and role name are required', error: 'MISSING_ARGS' };
  }

  const resolvedOrgId = await resolveOrganizationId(service, orgId);
  const result = await service.addRole(resolvedOrgId, {
    name,
    description: String(args.description ?? '').trim() || name,
    permissions: toStringArray(args.permissions),
  });

  return {
    success: result.success,
    message: result.success ? `Role "${name}" created in organization "${orgId}"` : result.message,
    data: result.data,
    error: result.error,
  };
}

async function handleHierarchy(
  service: OrganizationChartService,
  args: Record<string, unknown>,
): Promise<OrgFunctionResult> {
  const orgId = String(args.orgId ?? '');
  const rawEntries = args.entries;

  if (!orgId || !Array.isArray(rawEntries) || rawEntries.length === 0) {
    return { success: false, message: 'orgId and hierarchy entries are required', error: 'MISSING_ARGS' };
  }

  const resolvedOrgId = await resolveOrganizationId(service, orgId);
  const rolesResult = await service.listRoles(resolvedOrgId);
  if (!rolesResult.success || !rolesResult.data) {
    return { success: false, message: rolesResult.message, error: rolesResult.error ?? 'ORG_NOT_FOUND' };
  }

  const idByName = new Map<string, string>();
  for (const role of rolesResult.data) {
    idByName.set(role.id.toLowerCase(), role.id);
    idByName.set(role.name.toLowerCase(), role.id);
  }

  const entries: CreateHierarchyEntryInput[] = [];
  for (const [index, raw] of rawEntries.entries()) {
    const record = (raw ?? {}) as Record<string, unknown>;
    const roleName = String(record.role ?? record.roleId ?? '').trim();
    if (!roleName) {
      return {
        success: false,
        message: `Hierarchy entry at position ${index} is missing a role`,
        error: 'MISSING_ROLE',
      };
    }
    const roleId = idByName.get(roleName.toLowerCase()) ?? roleName;
    const reportsTo = toStringArray(record.reportsTo).map(
      (value) => (idByName.get(value.toLowerCase()) ?? value) as CreateHierarchyEntryInput['roleId'],
    );
    entries.push({ roleId: roleId as CreateHierarchyEntryInput['roleId'], reportsTo });
  }

  // Use atomic setHierarchy - validates all entries and applies atomically
  const result = await service.setHierarchy(resolvedOrgId, entries);

  return {
    success: result.success,
    message: result.success
      ? `Reporting lines updated for organization "${orgId}" (${result.data?.length ?? 0} role/roles)`
      : result.message,
    data: result.data,
    error: result.error,
  };
}

async function handleApprove(
  service: ApprovalWorkflowService,
  args: Record<string, unknown>,
  approverSparkId: string = 'llm-agent',
): Promise<OrgFunctionResult> {
  const requestId = String(args.requestId ?? '');

  if (!requestId) {
    return { success: false, message: 'requestId is required', error: 'MISSING_REQUEST_ID' };
  }

  const result = await service.approveRequest({
    requestId,
    approverSparkId,
    reason: 'Approved via LLM agent',
  });

  return {
    success: result.success,
    message: result.success ? `Approval request "${requestId}" approved` : result.message,
    data: result.data,
    error: result.error,
  };
}

async function handleDeny(
  service: ApprovalWorkflowService,
  args: Record<string, unknown>,
  approverSparkId: string = 'llm-agent',
): Promise<OrgFunctionResult> {
  const requestId = String(args.requestId ?? '');
  const reason = String(args.reason ?? 'Denied via LLM agent');

  if (!requestId) {
    return { success: false, message: 'requestId is required', error: 'MISSING_REQUEST_ID' };
  }

  const result = await service.denyRequest({
    requestId,
    approverSparkId,
    reason,
  });

  return {
    success: result.success,
    message: result.success ? `Approval request "${requestId}" denied` : result.message,
    data: result.data,
    error: result.error,
  };
}

async function handleBudget(
  service: BudgetService,
  orgService: OrganizationChartService,
  args: Record<string, unknown>,
): Promise<OrgFunctionResult> {
  const orgId = String(args.orgId ?? '');
  const target = String(args.target ?? 'spark');
  const targetId = String(args.targetId ?? '');
  const satoshis = Number(args.satoshis);

  if (!orgId || !targetId || isNaN(satoshis) || satoshis < 0 || (target !== 'spark' && target !== 'role')) {
    return { success: false, message: 'orgId, target (spark|role), targetId, and non-negative satoshis are required', error: 'MISSING_ARGS' };
  }

  await resolveOrganizationId(orgService, orgId);

  const result = await service.setBudgetLimit({
    target,
    targetId,
    limit: {
      perDay: satoshis as BudgetSatoshis,
      currency: 'SATS',
    },
  });

  return {
    success: result.success,
    message: result.success
      ? `Budget set: ${satoshis} satoshis/day for ${target} "${targetId}" in org "${orgId}"`
      : result.message,
    error: result.error,
  };
}

async function handleChart(
  service: OrganizationChartService,
  args: Record<string, unknown>,
): Promise<OrgFunctionResult> {
  const orgId = String(args.orgId ?? '');

  if (!orgId) {
    return { success: false, message: 'orgId is required', error: 'MISSING_ORG_ID' };
  }

  const resolvedOrgId = await resolveOrganizationId(service, orgId);
  const result = await service.getOrganization(resolvedOrgId, { includeRoles: true, includeHierarchy: true });

  if (!result.success || !result.data) {
    return { success: false, message: result.message, error: result.error };
  }

  const org = result.data;
  const summary = {
    id: org.id,
    name: org.name,
    description: org.description,
    roles: org.roles.map((r: OrganizationRole) => ({ id: r.id, name: r.name, permissions: r.permissions })),
    hierarchy: org.hierarchy.map((e: HierarchyEntry) => ({ roleId: e.roleId, reportsTo: e.reportsTo })),
  };

  return {
    success: true,
    message: `Organization chart for "${org.name}" (${org.id})`,
    data: summary,
  };
}

async function handleMembers(
  service: OrganizationChartService,
  args: Record<string, unknown>,
): Promise<OrgFunctionResult> {
  const orgId = String(args.orgId ?? '');
  const roleFilter = String(args.roleId ?? args.role ?? '');

  if (!orgId) {
    return { success: false, message: 'orgId is required', error: 'MISSING_ORG_ID' };
  }

  const resolvedOrgId = await resolveOrganizationId(service, orgId);
  const membersResult = await service.getOrganizationMembers(resolvedOrgId);
  if (!membersResult.success || !membersResult.data) {
    return { success: false, message: membersResult.message, error: membersResult.error };
  }

  let matches = membersResult.data;
  if (roleFilter) {
    // First try to find the role by name to get the actual roleId
    const rolesResult = await service.listRoles(resolvedOrgId);
    let roleIdToFilter: string | undefined;
    if (rolesResult.success && rolesResult.data) {
      const roleFilterLower = roleFilter.trim().toLowerCase();
      const foundRole = rolesResult.data.find(
        (r) => r.name.toLowerCase() === roleFilterLower || r.id.toLowerCase() === roleFilterLower
      );
      if (foundRole) {
        roleIdToFilter = foundRole.id;
      }
    }
    // Fallback to slug matching if role not found by name
    if (!roleIdToFilter) {
      const roleSlug = roleFilter.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      roleIdToFilter = roleSlug;
    }
    matches = membersResult.data.filter(
      (member: { roleId: string }) =>
        member.roleId.toLowerCase() === roleIdToFilter!.toLowerCase() ||
        member.roleId.toLowerCase().includes(roleIdToFilter!.toLowerCase()),
    );
  }

  return {
    success: true,
    message: roleFilter
      ? `Found ${matches.length} member(s) in role "${roleFilter}" of organization "${orgId}"`
      : `Found ${matches.length} member(s) in organization "${orgId}"`,
    data: matches,
  };
}

async function handleStatus(
  service: OrganizationChartService,
  args: Record<string, unknown>,
): Promise<OrgFunctionResult> {
  const orgId = String(args.orgId ?? '');

  if (!orgId) {
    return { success: false, message: 'orgId is required', error: 'MISSING_ORG_ID' };
  }

  const resolvedOrgId = await resolveOrganizationId(service, orgId);
  const result = await service.validateOrganization(resolvedOrgId);

  return {
    success: result.valid,
    message: result.valid
      ? `Organization "${orgId}" is valid`
      : `Organization "${orgId}" has ${result.errors.length} error(s) and ${result.warnings.length} warning(s)`,
    data: { valid: result.valid, errors: result.errors, warnings: result.warnings },
    error: result.valid ? undefined : 'VALIDATION_FAILED',
  };
}
