/**
 * SharedSurfaceOrgCommandPack — /org slash command handler for all channel surfaces.
 *
 * Thin adapter over the single OrgFunctionExecutor core: parses slash args
 * into an OrgFunctionCall, executes via the executor, and renders the result
 * with ctx.reply(). The same core powers the CLI and the LLM meta-tool.
 *
 * Works on every surface (Telegram, Discord, Slack, web, CLI) via the
 * channel-agnostic IMessageContext. Fail-closed: invalid operations fail
 * fast with clear messages. English-first UI.
 */

import * as path from 'node:path';
import type { IMessageContext } from '../../../../contracts/core/IMessageBroker.js';
import { OrganizationChartService } from '../../../ecosystem/organization/application/services/OrganizationChartService.js';
import { BudgetService } from '../../../ecosystem/organization/application/services/BudgetService.js';
import { ApprovalWorkflowService } from '../../../ecosystem/organization/application/services/ApprovalWorkflowService.js';
import {
  executeOrgFunctionCall,
  type OrgFunctionCall,
  type OrgFunctionResult,
} from '../../../ecosystem/organization/application/services/OrgFunctionExecutor.js';
import { homeDirectory } from '@zavorth/config/processEnvironment.js';

export interface SharedSurfaceOrgCommandPackOptions {
  readonly storageRoot?: string;
  readonly orgService?: OrganizationChartService;
  readonly budgetService?: BudgetService;
  readonly approvalService?: ApprovalWorkflowService;
}

const defaultStorageRoot = (() => {
  try {
    return path.resolve(homeDirectory() ?? '', '.zavorth');
  } catch {
    return path.resolve('.zavorth');
  }
})();

type OrgView = {
  id?: string;
  name?: string;
  description?: string;
  roles?: readonly { id?: string; name?: string; permissions?: readonly string[] }[];
  hierarchy?: readonly { roleId?: string; reportsTo?: readonly string[] }[];
  createdAt?: string;
};

function viewField(view: unknown, key: string): string {
  const value = (view as Record<string, unknown> | null)?.[key];
  return value === undefined || value === null ? '' : String(value);
}

function viewRoles(view: unknown): ReadonlyArray<{ id: string; name: string; permissionCount: number }> {
  const raw = (view as OrgView | null)?.roles;
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.map((role) => ({
    id: String(role.id ?? ''),
    name: String(role.name ?? ''),
    permissionCount: Array.isArray(role.permissions) ? role.permissions.length : 0,
  }));
}

function viewHierarchy(view: unknown): ReadonlyArray<{ roleId: string; reportsTo: string }> {
  const raw = (view as OrgView | null)?.hierarchy;
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.map((entry) => ({
    roleId: String(entry.roleId ?? ''),
    reportsTo: Array.isArray(entry.reportsTo) ? entry.reportsTo.join(', ') : '',
  }));
}

function renderOrgCreated(view: unknown): string {
  return [
    `✅ Organization created`,
    `• ID: ${viewField(view, 'id')}`,
    `• Name: ${viewField(view, 'name')}`,
    `• Roles: ${viewRoles(view).length}`,
    `• Hierarchy: ${viewHierarchy(view).length}`,
    `• Created: ${viewField(view, 'createdAt')}`,
  ].join('\n');
}

function renderOrgChart(view: unknown): string {
  const lines: string[] = [
    `📊 Organization Chart — ${viewField(view, 'name')}`,
    `• ID: ${viewField(view, 'id')}`,
    `• Description: ${viewField(view, 'description')}`,
    `• Roles: ${viewRoles(view).length}`,
    `• Hierarchy entries: ${viewHierarchy(view).length}`,
    '',
    'Roles:',
    ...viewRoles(view).map((r) => `  • ${r.name} (${r.id}) — ${r.permissionCount} permissions`),
    '',
    'Hierarchy:',
    ...viewHierarchy(view).map((e) => `  • ${e.roleId} reports to ${e.reportsTo || '(top level)'}`),
  ];
  return lines.join('\n');
}

function renderOrgStatus(orgId: string, data: unknown): string {
  const valid = (data as { valid?: boolean } | null)?.valid === true;
  const errors = Array.isArray((data as { errors?: unknown } | null)?.errors) ? ((data as { errors: readonly string[] }).errors) : [];
  const warnings = Array.isArray((data as { warnings?: unknown } | null)?.warnings) ? ((data as { warnings: readonly string[] }).warnings) : [];
  const lines: string[] = [
    `🏛️ Organization Status — ${orgId}`,
    `• Status: ${valid ? '✅ Valid' : '❌ Invalid'}`,
    `• Errors: ${errors.length}`,
    `• Warnings: ${warnings.length}`,
  ];
  if (errors.length > 0) {
    lines.push('', 'Errors:');
    errors.forEach((e) => lines.push(`  ❌ ${e}`));
  }
  if (warnings.length > 0) {
    lines.push('', 'Warnings:');
    warnings.forEach((w) => lines.push(`  ⚠️ ${w}`));
  }
  return lines.join('\n');
}

function renderMembers(orgId: string, data: unknown): string {
  const members = Array.isArray(data) ? (data as readonly { sparkId?: string; roleId?: string; joinedAt?: string }[]) : [];
  const lines: string[] = [
    `👥 Organization Members — ${orgId}`,
    `• Total: ${members.length}`,
  ];
  if (members.length > 0) {
    lines.push('');
    members.forEach((m) => lines.push(`  • ${String(m.sparkId ?? '')} — role ${String(m.roleId ?? '')} (joined ${String(m.joinedAt ?? '')})`));
  }
  return lines.join('\n');
}

function renderHelp(): string {
  return [
    `📋 /org — Organization Management`,
    '',
    'Subcommands:',
    '  /org create <name> [description]   Create an organization',
    '  /org add <org> <sparkId> <role>    Assign a Spark to a role (by name;',
    '                                     a role that does not exist is created)',
    '  /org role <org> <name>             Create an additional role',
    '  /org hierarchy <org> <role> reports to <role>',
    '                                     Update reporting lines',
    '  /org approve <requestId>           Approve a pending approval request',
    '  /org deny <requestId> <reason>     Deny a pending approval request',
    '  /org budget <org> --target <spark|role> --target-id <id> <satoshis>',
    '                                     Set daily budget limit for a Spark or Role',
    '  /org chart <org>                   Show organization chart',
    '  /org members <org> [role]          List organization members',
    '  /org status <org>                  Organization validation status',
    '',
    'Every organization reference accepts the organization NAME or its id.',
    '',
    'Examples:',
    '  /org create "Acme Corp"',
    '  /org add acme-corp designer-bot "Lead Developer"',
    '  /org add "Acme Corp" designer-bot "Security Auditor"',
    '  /org budget acme-corp --target spark --target-id designer-bot 50000',
    '  /org budget acme-corp --target role --target-id lead-developer 100000',
    '  /org chart "Acme Corp"',
  ].join('\n');
}

function missingArgMessage(subcommand: string, args: readonly string[]): string | null {
  switch (subcommand) {
    case 'create':
      return args[0] ? null : '❌ Error: Organization name is required.\nUsage: /org create <name> [description]';
    case 'add':
      return args[0] && args[1] && args.length > 2
        ? null
        : '❌ Error: orgId, sparkId, and role are required.\nUsage: /org add <orgId> <sparkId> <role>';
    case 'role':
      return args[0] && args.length > 1 ? null : '❌ Error: orgId and role name are required.\nUsage: /org role <orgId> <name>';
    case 'hierarchy':
      return args[0] && args.length > 1
        ? null
        : '❌ Error: orgId and at least one role are required.\nUsage: /org hierarchy <orgId> <role> reports to <role>';
    case 'approve':
      return args[0] ? null : '❌ Error: requestId is required.\nUsage: /org approve <requestId>';
    case 'deny':
      return args[0] ? null : '❌ Error: requestId is required.\nUsage: /org deny <requestId> <reason>';
    case 'budget': {
      const targetIdx = args.findIndex((a) => a === '--target');
      const targetIdIdx = args.findIndex((a) => a === '--target-id');
      const target = targetIdx >= 0 ? args[targetIdx + 1] : 'spark';
      const targetId = targetIdIdx >= 0 ? args[targetIdIdx + 1] : args[1];
      const amountArg = args.find((a) => !a.startsWith('--') && !isNaN(Number(a)));
      const amount = amountArg ? parseInt(amountArg, 10) : NaN;
      return args[0] && targetId && !isNaN(amount) && amount >= 0 && (target === 'spark' || target === 'role')
        ? null
        : '❌ Error: orgId, --target (spark|role), --target-id, and non-negative satoshi amount are required.\nUsage: /org budget <orgId> --target <spark|role> --target-id <id> <satoshis>';
    }
    case 'chart':
      return args[0] ? null : '❌ Error: orgId is required.\nUsage: /org chart <orgId>';
    case 'members':
      return args[0] ? null : '❌ Error: orgId is required.\nUsage: /org members <orgId>';
    case 'status':
      return args[0] ? null : '❌ Error: orgId is required.\nUsage: /org status <orgId>';
    default:
      return null;
  }
}

/**
 * Chat-first hierarchy syntax: `/org hierarchy Acme Designer reports to Lead Developer`.
 * The verb "reports to" splits the sentence into a role and its superiors, so a
 * non-technical author writes a sentence instead of a data structure.
 * Supports quoted role names: `reports to "Lead Developer"`.
 */
function parseChatHierarchy(args: readonly string[]): unknown | undefined {
  const full = args.join(' ');
  const reportsToIdx = full.toLowerCase().indexOf('reports to');
  if (reportsToIdx < 0) {
    return undefined;
  }
  const rolePart = full.slice(0, reportsToIdx).trim();
  const reportsToPart = full.slice(reportsToIdx + 'reports to'.length).trim();

  // Split by comma or " and ", preserving quoted strings
  const reportsTo: string[] = [];
  let current = '';
  let inQuotes = false;
  let quoteChar = '';

  for (let i = 0; i < reportsToPart.length; i++) {
    const char = reportsToPart[i];
    if ((char === '"' || char === "'") && (i === 0 || reportsToPart[i - 1] !== '\\')) {
      if (!inQuotes) {
        inQuotes = true;
        quoteChar = char;
      } else if (char === quoteChar) {
        inQuotes = false;
        quoteChar = '';
      }
      current += char;
    } else if (char === ',' && !inQuotes) {
      reportsTo.push(current.trim());
      current = '';
    } else if (!inQuotes && reportsToPart.slice(i, i + 5).toLowerCase() === ' and ') {
      reportsTo.push(current.trim());
      current = '';
      i += 4;
    } else {
      current += char;
    }
  }
  if (current.trim()) {
    reportsTo.push(current.trim());
  }

  // Remove surrounding quotes from each entry
  const cleanReportsTo = reportsTo.map((r) => r.replace(/^["']|["']$/g, '').trim()).filter((r) => r.length > 0);

  if (!rolePart || cleanReportsTo.length === 0) {
    return undefined;
  }
  return [{ role: rolePart, reportsTo: cleanReportsTo }];
}

function toFunctionCall(subcommand: string, args: readonly string[]): OrgFunctionCall {
  const [first, second] = args;
  switch (subcommand) {
    case 'create':
      return { name: 'org_create', arguments: { name: first, description: args.slice(1).join(' ') } };
    case 'add':
      return { name: 'org_add', arguments: { orgId: first, sparkId: second, role: args.slice(2).join(' ') } };
    case 'role':
      return { name: 'org_role', arguments: { orgId: first, name: args.slice(1).join(' ') } };
    case 'hierarchy':
      return { name: 'org_hierarchy', arguments: { orgId: first, entries: parseChatHierarchy(args.slice(1)) } };
    case 'approve':
      return { name: 'org_approve', arguments: { requestId: first } };
    case 'deny': {
      const [, ...reasonParts] = args;
      return { name: 'org_deny', arguments: { requestId: first, reason: reasonParts.join(' ') || 'Denied via /org slash command' } };
    }
    case 'budget': {
      const targetIdx = args.findIndex((a) => a === '--target');
      const targetIdIdx = args.findIndex((a) => a === '--target-id');
      const target = targetIdx >= 0 ? args[targetIdx + 1] : 'spark';
      const targetId = targetIdIdx >= 0 ? args[targetIdIdx + 1] : second;
      const amountArg = args.find((a) => !a.startsWith('--') && !isNaN(Number(a)));
      const amount = amountArg ? parseInt(amountArg, 10) : NaN;
      return { name: 'org_budget', arguments: { orgId: first, target, targetId, satoshis: amount } };
    }
    case 'chart':
      return { name: 'org_chart', arguments: { orgId: first } };
    case 'members': {
      const roleIdx = args.findIndex((a) => a === '--role');
      const roleFilter = roleIdx >= 0 ? args[roleIdx + 1] : (args.length > 1 ? args.slice(1).join(' ') : undefined);
      return { name: 'org_members', arguments: { orgId: first, ...(roleFilter ? { role: roleFilter } : {}) } };
    }
    case 'status':
      return { name: 'org_status', arguments: { orgId: first } };
    default:
      return { name: 'org_help', arguments: {} };
  }
}

function renderResult(subcommand: string, args: readonly string[], result: OrgFunctionResult): string {
  if (!result.success) {
    return `❌ Error: ${result.message}${result.error ? ` (${result.error})` : ''}`;
  }
  switch (subcommand) {
    case 'create':
      return renderOrgCreated(result.data);
    case 'add': {
      const [orgId, sparkId, ...roleParts] = args;
      const role = roleParts.join(' ') || viewField(result.data, 'roleId');
      const created = viewField(result.data, 'roleCreated');
      return `✅ Spark assigned\n• Organization: ${orgId}\n• Spark: ${sparkId}\n• Role: ${role}`
        + (created ? '\n• Role: created automatically' : '');
    }
    case 'role':
      return viewField(result.data, 'name')
        ? `✅ Role created\n• Role: ${viewField(result.data, 'name')} (${viewField(result.data, 'id')})`
        : result.message;
    case 'hierarchy':
      return result.message;
    case 'approve': {
      const [requestId] = args;
      return `✅ Request approved\n• Request ID: ${requestId}\n• Status: ${viewField(result.data, 'status')}`;
    }
    case 'deny': {
      const [requestId, ...reasonParts] = args;
      const reason = reasonParts.join(' ') || 'Denied via /org slash command';
      return `✅ Request denied\n• Request ID: ${requestId}\n• Reason: ${reason}`;
    }
    case 'budget': {
      const [orgId] = args;
      const targetIdx = args.findIndex((a) => a === '--target');
      const targetIdIdx = args.findIndex((a) => a === '--target-id');
      const target = targetIdx >= 0 ? args[targetIdx + 1] : 'spark';
      const targetId = targetIdIdx >= 0 ? args[targetIdIdx + 1] : args[1] ?? 'unknown';
      const orgId = args[0] ?? 'unknown';
      const amountArg = args.find((a) => !a.startsWith('--') && !isNaN(Number(a)));
      const amountStr = amountArg ?? '0';
      return `✅ Budget set\n• Organization: ${orgId}\n• ${target}: ${targetId}\n• Limit: ${amountStr} satoshis/day`;
    }
    case 'chart':
      return renderOrgChart(result.data);
    case 'members': {
      const [orgId] = args;
      return renderMembers(orgId, result.data);
    }
    case 'status': {
      const [orgId] = args;
      return renderOrgStatus(orgId, result.data);
    }
    default:
      return result.message;
  }
}

export class SharedSurfaceOrgCommandPack {
  private readonly storageRoot: string;
  private readonly orgService?: OrganizationChartService;
  private readonly budgetService?: BudgetService;
  private readonly approvalService?: ApprovalWorkflowService;

  constructor(options: SharedSurfaceOrgCommandPackOptions = {}) {
    this.storageRoot = options.storageRoot ?? path.join(defaultStorageRoot, 'organization');
    this.orgService = options.orgService;
    this.budgetService = options.budgetService;
    this.approvalService = options.approvalService;
  }

  async maybeHandle(ctx: IMessageContext, commandType: string, commandArgs: string): Promise<boolean> {
    const normalized = commandType.toLowerCase().trim();
    if (normalized !== '/org') {
      return false;
    }

    // Tokenize respecting quoted strings (e.g., `role Acme "Lead Developer"`)
    const tokens = tokenizeCommandArgs(commandArgs.trim());
    const subcommand = tokens[0]?.toLowerCase();
    const args = subcommand ? tokens.slice(1) : [];

    if (!subcommand || subcommand === 'help') {
      await ctx.reply(renderHelp());
      return true;
    }

    const missing = missingArgMessage(subcommand, args);
    if (missing) {
      await ctx.reply(missing);
      return true;
    }

    const result = await executeOrgFunctionCall(toFunctionCall(subcommand, args), {
      storageRoot: this.storageRoot,
      orgService: this.orgService,
      budgetService: this.budgetService,
      approvalService: this.approvalService,
      approverSparkId: String(ctx.userId || '').trim() || 'cli-operator',
    });

    await ctx.reply(renderResult(subcommand, args, result));
    return true;
  }
}

export const sharedSurfaceOrgCommandPack = new SharedSurfaceOrgCommandPack();

/**
 * Split a command string into tokens, respecting quoted strings.
 * Supports both single and double quotes, and escaped quotes.
 * Example: 'role Acme "Lead Developer"' → ['role', 'Acme', 'Lead Developer']
 */
function tokenizeCommandArgs(input: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let inQuotes = false;
  let quoteChar = '';

  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    const prev = input[i - 1];

    if ((char === '"' || char === "'") && prev !== '\\') {
      if (!inQuotes) {
        inQuotes = true;
        quoteChar = char;
      } else if (char === quoteChar) {
        inQuotes = false;
        quoteChar = '';
      }
    } else if (char === ' ' && !inQuotes) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
    } else {
      current += char;
    }
  }
  if (current.length > 0) {
    tokens.push(current);
  }
  return tokens;
}
