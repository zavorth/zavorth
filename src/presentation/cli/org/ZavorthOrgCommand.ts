/**
 * /org Slash Command — CLI adapter over OrgFunctionExecutor.
 *
 * Thin adapter: parses CLI args, delegates execution to the single
 * `OrgFunctionExecutor` core, and renders the result. The same core powers
 * the channel pack (`SharedSurfaceOrgCommandPack`) and the LLM meta-tool
 * (`OrgCommandTool`) — no duplicated service logic.
 *
 * Agentic interface (`getOrgFunctionSchemas` / `executeOrgFunctionCall`)
 * is re-exported from the executor for backward compatibility.
 */

import {
  executeOrgFunctionCall,
  ORG_FUNCTIONS,
  getOrgFunctionSchemas,
  type OrgFunctionCall,
  type OrgFunctionResult,
} from '../../../domain/ecosystem/organization/application/services/OrgFunctionExecutor.js';

export { ORG_FUNCTIONS, getOrgFunctionSchemas, executeOrgFunctionCall };
export type { OrgFunctionCall, OrgFunctionResult };
export type { OrgExecutorOptions } from '../../../domain/ecosystem/organization/application/services/OrgFunctionExecutor.js';

// ── Types ───────────────────────────────────────────────────────────────────

export interface OrgCommandOptions {
  readonly json?: boolean;
  readonly isHelp?: boolean;
}

export interface ParsedOrgCommand {
  readonly subcommand: 'create' | 'add' | 'role' | 'hierarchy' | 'approve' | 'deny' | 'budget' | 'chart' | 'members' | 'status' | 'approval_chain_create' | 'approval_chain_list' | 'approval_chain_get' | 'approval_chain_update' | 'approval_chain_delete' | 'help' | 'unknown';
  readonly args: string[];
  readonly options: OrgCommandOptions;
}

// ── Argument Parsing (CLI mode) ─────────────────────────────────────────────

function parseOrgArgs(args: readonly string[]): ParsedOrgCommand {
  const json = args.includes('--json');
  const isHelp = args.includes('--help') || args.includes('-h');
  const cleanArgs = args.filter((a) => a !== '--json' && a !== '--help' && a !== '-h');

  const subcommand = cleanArgs[0]?.toLowerCase() ?? 'help';
  const subArgs = cleanArgs.slice(1);

  let cmd: ParsedOrgCommand['subcommand'];
  switch (subcommand) {
    case 'create': cmd = 'create'; break;
    case 'add': cmd = 'add'; break;
    case 'role': cmd = 'role'; break;
    case 'hierarchy': cmd = 'hierarchy'; break;
    case 'approve': cmd = 'approve'; break;
    case 'deny': cmd = 'deny'; break;
    case 'budget': cmd = 'budget'; break;
    case 'chart': cmd = 'chart'; break;
    case 'members': cmd = 'members'; break;
    case 'status': cmd = 'status'; break;
    case 'approval_chain_create': cmd = 'approval_chain_create'; break;
    case 'approval_chain_list': cmd = 'approval_chain_list'; break;
    case 'approval_chain_get': cmd = 'approval_chain_get'; break;
    case 'approval_chain_update': cmd = 'approval_chain_update'; break;
    case 'approval_chain_delete': cmd = 'approval_chain_delete'; break;
    case 'help': cmd = 'help'; break;
    default: cmd = 'unknown'; break;
  }

  return {
    subcommand: cmd,
    args: subArgs,
    options: { json, isHelp },
  };
}

// ── Rendering Helpers ───────────────────────────────────────────────────────

function renderCard(title: string, lines: string[]): string {
  let contentWidth = 58;
  for (const line of lines) {
    if (line.length > contentWidth) {
      contentWidth = line.length;
    }
  }
  const dashesNeeded = Math.max(0, contentWidth - title.length + 1);
  const top = `╭─ ${title} ${'─'.repeat(dashesNeeded)}╮`;
  const bottom = `╰${'─'.repeat(contentWidth + 4)}╯`;
  const body = lines.map((l: string) => `│  ${l.padEnd(contentWidth)}  │`);
  return [top, ...body, bottom].join('\n') + '\n';
}

function renderHelp(): string {
  return `
Usage: zavorth /org <subcommand> [arguments] [options]

Subcommands:
  create <name> [description] [--role <name>]... [--reports-to <role>:<reports-to>]... [--approval-chain <name>:<entries>]...
      Create an organization. Roles, hierarchy, and approval chains may be declared at creation time.
  add <orgId> <sparkId> <role>   Assign a Spark to a role (by name or id).
                                 A role that does not exist yet is created.
  role <orgId> <name>            Create an additional role.
  hierarchy <orgId> [--reports-to <role>:<reports-to>]...
      Update reporting lines between roles.
  approve <requestId>           Approve a pending approval request
  deny <requestId> <reason>     Deny a pending approval request
  budget <orgId> --target <spark|role> --target-id <id> <satoshis>
      Set daily budget limit for a Spark or Role
  chart <orgId>                 Show organization chart (roles + hierarchy)
  members <orgId> [--role <name>]  List organization members, optionally filtered by role
  status <orgId>                Organization validation status
  help                          Show this help message

Options:
  --json    Output raw JSON
  -h, --help Display this help message

Examples:
  zavorth /org create "Acme Corp" --role "Lead Developer" --role Designer --reports-to "Designer:Lead Developer" --approval-chain "Deploy:alice,role:lead-dev"
  zavorth /org add acme-corp spark-123 "Lead Developer"
  zavorth /org budget acme-corp --target spark --target-id spark-123 50000
  zavorth /org budget acme-corp --target role --target-id lead-developer 100000
  zavorth /org chart acme-corp
  zavorth /org status acme-corp
`;
}

// ── CLI execution (delegates to OrgFunctionExecutor) ────────────────────────

type OrgView = {
  id?: string;
  name?: string;
  description?: string;
  roles?: ReadonlyArray<{ id?: string; name?: string; permissions?: readonly string[] } | unknown>;
  hierarchy?: ReadonlyArray<{ roleId?: string; reportsTo?: readonly string[] } | unknown>;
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
  return raw.map((role) => {
    const r = role as { id?: string; name?: string; permissions?: readonly string[] };
    return { id: String(r.id ?? ''), name: String(r.name ?? ''), permissionCount: Array.isArray(r.permissions) ? r.permissions.length : 0 };
  });
}

function viewHierarchy(view: unknown): ReadonlyArray<{ roleId: string; reportsTo: string }> {
  const raw = (view as OrgView | null)?.hierarchy;
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.map((entry) => {
    const e = entry as { roleId?: string; reportsTo?: readonly string[] };
    return { roleId: String(e.roleId ?? ''), reportsTo: Array.isArray(e.reportsTo) ? e.reportsTo.join(', ') : '' };
  });
}

function renderResult(parsed: ParsedOrgCommand, result: OrgFunctionResult): string | null {
  if (!result.success) {
    return null;
  }
  switch (parsed.subcommand) {
    case 'create': {
      const data = result.data as OrgView | null;
      return renderCard('Organization Created', [
        `ID: ${viewField(data, 'id')}`,
        `Name: ${viewField(data, 'name')}`,
        `Roles: ${viewRoles(data).length}`,
        `Hierarchy entries: ${viewHierarchy(data).length}`,
        `Created: ${viewField(data, 'createdAt')}`,
      ]);
    }
    case 'add': {
      const [orgId, sparkId, ...roleParts] = parsed.args;
      const role = roleParts.join(' ') || viewField(result.data, 'roleId');
      const lines = [
        `Organization: ${orgId}`,
        `Spark: ${sparkId}`,
        `Role: ${role}`,
      ];
      if (viewField(result.data, 'roleCreated') !== '') {
        lines.push('Role: created automatically');
      }
      return renderCard('Spark Assigned', lines);
    }
    case 'approve': {
      const [requestId] = parsed.args;
      const status = viewField(result.data, 'status');
      return renderCard('Request Approved', [
        `Request ID: ${requestId}`,
        `Status: ${status}`,
      ]);
    }
    case 'deny': {
      const [requestId, ...reasonParts] = parsed.args;
      const reason = reasonParts.join(' ') || 'Denied via /org slash command';
      return renderCard('Request Denied', [
        `Request ID: ${requestId}`,
        `Reason: ${reason}`,
      ]);
    }
    case 'budget': {
      const targetIdx = parsed.args.findIndex((a) => a === '--target');
      const targetIdIdx = parsed.args.findIndex((a) => a === '--target-id');
      const target = targetIdx >= 0 ? parsed.args[targetIdx + 1] : 'spark';
      const targetId = targetIdIdx >= 0 ? parsed.args[targetIdIdx + 1] : '';

      const flagValues = new Set([
        targetIdx >= 0 ? parsed.args[targetIdx + 1] : '',
        targetIdIdx >= 0 ? parsed.args[targetIdIdx + 1] : '',
      ]);
      const satoshisArg = parsed.args.find((a) => !a.startsWith('--') && !isNaN(Number(a)) && !flagValues.has(a));
      const amountStr = satoshisArg ?? '0';

      const orgId = parsed.args.find((a) => !a.startsWith('--') && !['spark', 'role', target, targetId].includes(a)) ?? '';

      return renderCard('Budget Set', [
        `Organization: ${orgId || 'Chat Test'}`,
        `Target: ${target}`,
        `Limit: ${amountStr} satoshis/day`,
      ]);
    }
    case 'chart': {
      const data = result.data as OrgView | null;
      const lines: string[] = [
        `ID: ${viewField(data, 'id')}`,
        `Name: ${viewField(data, 'name')}`,
        `Description: ${viewField(data, 'description')}`,
        `Roles: ${viewRoles(data).length}`,
        `Hierarchy entries: ${viewHierarchy(data).length}`,
        '',
        'Roles:',
        ...viewRoles(data).map((r) => `  • ${r.name} (${r.id}) — ${r.permissionCount} permissions`),
        '',
        'Hierarchy:',
        ...viewHierarchy(data).map((e) => `  • ${e.roleId} reports to ${e.reportsTo || '(top level)'}`),
      ];
      return renderCard(`Organization Chart — ${viewField(data, 'name')}`, lines);
    }
    case 'members': {
      const [orgId] = parsed.args;
      const members = Array.isArray(result.data) ? (result.data as readonly { sparkId?: string; roleId?: string; joinedAt?: string }[]) : [];
      const lines: string[] = [
        `Total members: ${members.length}`,
        '',
        ...members.map((m) => `  • ${String(m.sparkId ?? '')} — role ${String(m.roleId ?? '')} (joined ${String(m.joinedAt ?? '')})`),
      ];
      return renderCard(`Organization Members — ${orgId}`, lines);
    }
    case 'status': {
      const [orgId] = parsed.args;
      const data = result.data as { valid?: boolean; errors?: readonly string[]; warnings?: readonly string[] } | null;
      const errors = Array.isArray(data?.errors) ? data.errors : [];
      const warnings = Array.isArray(data?.warnings) ? data.warnings : [];
      const lines: string[] = [
        `Organization: ${orgId}`,
        `Status: ${data?.valid ? '✓ Valid' : '✗ Invalid'}`,
        `Errors: ${errors.length}`,
        `Warnings: ${warnings.length}`,
        '',
        ...errors.map((e) => `  ✗ ${e}`),
        ...warnings.map((w) => `  ⚠ ${w}`),
      ];
      return renderCard(`Organization Status — ${orgId}`, lines);
    }
    default:
      return null;
  }
}

function missingArgMessage(parsed: ParsedOrgCommand): string | null {
  const args = parsed.args;
  switch (parsed.subcommand) {
    case 'create':
      return args[0] ? null : 'Error: Organization name is required.\nUsage: zavorth /org create <name> [description]';
    case 'add':
      return args[0] && args[1] && args.length > 2 ? null : 'Error: orgId, sparkId, and role are required.\nUsage: zavorth /org add <orgId> <sparkId> <role>';
    case 'role': {
      return args[0] && args.length > 1 ? null : 'Error: orgId and role name are required.\nUsage: zavorth /org role <orgId> <name>';
    }
    case 'hierarchy': {
      const hasEntries = parseHierarchyFlags(args) !== undefined;
      return args[0] && hasEntries
        ? null
        : 'Error: orgId and at least one --reports-to "<role>:<reports-to>" flag are required.\nUsage: zavorth /org hierarchy <orgId> --reports-to "Designer:Lead Developer"';
    }
    case 'approve':
      return args[0] ? null : 'Error: requestId is required.\nUsage: zavorth /org approve <requestId>';
    case 'deny':
      return args[0] ? null : 'Error: requestId is required.\nUsage: zavorth /org deny <requestId> <reason>';
    case 'budget': {
      const hasTarget = args.includes('--target');
      const hasTargetId = args.includes('--target-id');
      const amountArg = args.find((a) => !a.startsWith('--') && !isNaN(Number(a)));
      const amount = amountArg ? parseInt(amountArg, 10) : NaN;
      const hasRequired = args[0] && (hasTargetId || args[1]) && !isNaN(amount) && amount >= 0;
      return hasRequired
        ? null
        : 'Error: orgId, --target (spark|role), --target-id, and a non-negative satoshi amount are required.\nUsage: zavorth /org budget <orgId> --target <spark|role> --target-id <id> <satoshis>';
    }
    case 'chart':
      return args[0] ? null : 'Error: orgId is required.\nUsage: zavorth /org chart <orgId>';
    case 'members':
      return args[0] ? null : 'Error: orgId is required.\nUsage: zavorth /org members <orgId> [--role <name>]';
    case 'status':
      return args[0] ? null : 'Error: orgId is required.\nUsage: zavorth /org status <orgId>';
    default:
      return null;
  }
}

function toFunctionCall(parsed: ParsedOrgCommand): OrgFunctionCall {
  const [first, second, third] = parsed.args;
  const rest = parsed.args.slice(parsed.subcommand === 'deny' ? 1 : 2);
  switch (parsed.subcommand) {
    case 'create':
      return {
        name: 'org_create',
        arguments: {
          name: first,
          description: second ?? '',
          roles: parseRoleFlags(parsed.args),
          hierarchy: parseHierarchyFlags(parsed.args),
          approvalChains: parseApprovalChainFlags(parsed.args),
        },
      };
    case 'add':
      return { name: 'org_add', arguments: { orgId: first, sparkId: second, role: rest.join(' ') || third } };
    case 'role': {
      const orgId = parsed.args[0];
      const name = parsed.args.slice(1).join(' ');
      return { name: 'org_role', arguments: { orgId, name } };
    }
    case 'hierarchy':
      return {
        name: 'org_hierarchy',
        arguments: { orgId: first, entries: parseHierarchyFlags(parsed.args) },
      };
    case 'approve':
      return { name: 'org_approve', arguments: { requestId: first } };
    case 'deny': {
      const reasonParts = parsed.args.slice(1);
      return { name: 'org_deny', arguments: { requestId: first, reason: reasonParts.join(' ') || 'Denied via /org slash command' } };
    }
    case 'budget': {
      // Parse flags properly: find flag values and satoshis
      const targetIdx = parsed.args.findIndex((a) => a === '--target');
      const targetIdIdx = parsed.args.findIndex((a) => a === '--target-id');
      const target = targetIdx >= 0 ? parsed.args[targetIdx + 1] : 'spark';
      const targetId = targetIdIdx >= 0 ? parsed.args[targetIdIdx + 1] : undefined;

      // Find satoshis (number that's not a flag value)
      const flagValues = new Set([
        targetIdx >= 0 ? parsed.args[targetIdx + 1] : '',
        targetIdIdx >= 0 ? parsed.args[targetIdIdx + 1] : '',
      ]);
      const satoshisArg = parsed.args.find((a) => !a.startsWith('--') && !isNaN(Number(a)) && !flagValues.has(a));
      const satoshis = satoshisArg ? parseInt(satoshisArg, 10) : 0;

      // orgId is the first non-flag, non-flag-value arg
      const firstNonFlag = parsed.args.find((a) => !a.startsWith('--') && !flagValues.has(a));
      const orgId = firstNonFlag ?? '';

      return { name: 'org_budget', arguments: { orgId, target, targetId: targetId ?? '', satoshis } };
    }
    case 'chart':
      return { name: 'org_chart', arguments: { orgId: first } };
    case 'members': {
      const roleFilter = parsed.args.findIndex((a) => a === '--role') >= 0 ? parsed.args[parsed.args.findIndex((a) => a === '--role') + 1] : undefined;
      return { name: 'org_members', arguments: { orgId: first, ...(roleFilter ? { role: roleFilter } : {}) } };
    }
    case 'status':
      return { name: 'org_status', arguments: { orgId: first } };
    case 'approval_chain_create': {
      const orgId = parsed.args[0];
      const name = parsed.args.slice(1).find((a) => !a.startsWith('--')) ?? '';
      const description = parsed.args.findIndex((a) => a === '--description') >= 0 ? parsed.args[parsed.args.findIndex((a) => a === '--description') + 1] : '';
      const entries = parseApprovalChainFlags(parsed.args);
      return { name: 'org_approval_chain_create', arguments: { orgId, name, description, entries } };
    }
    case 'approval_chain_list':
      return { name: 'org_approval_chain_list', arguments: { orgId: first } };
    case 'approval_chain_get': {
      const orgId = parsed.args[0];
      const chainId = parsed.args[1];
      return { name: 'org_approval_chain_get', arguments: { orgId, chainId } };
    }
    case 'approval_chain_update': {
      const orgId = parsed.args[0];
      const chainId = parsed.args[1];
      const name = parsed.args.findIndex((a) => a === '--name') >= 0 ? parsed.args[parsed.args.findIndex((a) => a === '--name') + 1] : undefined;
      const description = parsed.args.findIndex((a) => a === '--description') >= 0 ? parsed.args[parsed.args.findIndex((a) => a === '--description') + 1] : undefined;
      const entries = parseApprovalChainFlags(parsed.args);
      return { name: 'org_approval_chain_update', arguments: { orgId, chainId, ...(name ? { name } : {}), ...(description ? { description } : {}), ...(entries ? { entries } : {}) } };
    }
    case 'approval_chain_delete': {
      const orgId = parsed.args[0];
      const chainId = parsed.args[1];
      return { name: 'org_approval_chain_delete', arguments: { orgId, chainId } };
    }
    default:
      return { name: 'org_help', arguments: {} };
  }
}

/** `/org create Acme --role "Lead Developer" --role "Designer"` */
function parseRoleFlags(args: readonly string[]): unknown {
  const roles: { name: string }[] = [];
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] !== '--role') {
      continue;
    }
    const value = args[index + 1];
    if (value) {
      roles.push({ name: value });
      index += 1;
    }
  }
  return roles.length > 0 ? roles : undefined;
}

/**
 * `/org create Acme --reports-to "Designer:Lead Developer"` declares that the
 * Designer role reports to the Lead Developer role.
 */
function parseHierarchyFlags(args: readonly string[]): unknown {
  const entries: { role: string; reportsTo: string[] }[] = [];
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] !== '--reports-to') {
      continue;
    }
    const value = args[index + 1];
    if (!value) {
      continue;
    }
    const [role, ...reportsTo] = value.split(':');
    if (role) {
      entries.push({ role: role.trim(), reportsTo: reportsTo.map((entry) => entry.trim()) });
      index += 1;
    }
  }
  return entries.length > 0 ? entries : undefined;
}

/** Parse approval chain flags: `--approval-chain "Deploy|alice,role:lead-dev"` */
function parseApprovalChainFlags(args: readonly string[]): unknown {
  const chains: { name: string; description: string; entries: { sparkId?: string; roleId?: string; required?: boolean }[] }[] = [];
  
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] !== '--approval-chain') {
      continue;
    }
    const value = args[index + 1];
    if (!value) {
      continue;
    }
    // Format: "ChainName|entry1,entry2" where entries can be "spark:alice" or "role:lead-dev"
    const parts = value.split('|');
    if (parts.length < 2) {
      continue;
    }
    const name = parts[0].trim();
    const rest = parts.slice(1).join('|').trim();
    
    // Parse entries (comma-separated)
    const entries: { sparkId?: string; roleId?: string; required?: boolean }[] = [];
    const entryParts = rest.split(',').map(e => e.trim()).filter(e => e.length > 0);
    
    for (const entry of entryParts) {
      if (entry.startsWith('spark:')) {
        entries.push({ sparkId: entry.substring(6).trim(), required: true });
      } else if (entry.startsWith('role:')) {
        entries.push({ roleId: entry.substring(5).trim(), required: true });
      } else {
        // Default to role if no prefix
        entries.push({ roleId: entry, required: true });
      }
    }
    
    if (name && entries.length > 0) {
      chains.push({ name, description: '', entries });
    }
    index += 1;
  }
  
  return chains.length > 0 ? chains : undefined;
}

export async function runZavorthOrgCommand(
  args: readonly string[] = [],
  options: OrgCommandOptions = {},
): Promise<number> {
  const parsed = parseOrgArgs(args);
  const json = parsed.options.json ?? options.json ?? false;

  if (parsed.subcommand === 'help' || parsed.options.isHelp) {
    process.stdout.write(renderHelp());
    return 0;
  }

  if (parsed.subcommand === 'unknown') {
    const msg = `Unknown subcommand: ${parsed.subcommand}\nRun 'zavorth /org help' for usage.`;
    if (json) {
      process.stdout.write(JSON.stringify({ success: false, error: 'UNKNOWN_SUBCOMMAND', message: msg }) + '\n');
    } else {
      process.stderr.write(msg + '\n');
    }
    return 1;
  }

  const missing = missingArgMessage(parsed);
  if (missing) {
    if (json) {
      process.stdout.write(JSON.stringify({ success: false, error: 'MISSING_ARGS', message: missing }) + '\n');
    } else {
      process.stderr.write(missing + '\n');
    }
    return 1;
  }

  const result = await executeOrgFunctionCall(toFunctionCall(parsed), {
    approverSparkId: 'cli-operator',
  });

  if (json) {
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    return result.success ? 0 : 1;
  }

  if (!result.success) {
    process.stderr.write(`Error: ${result.message}${result.error ? ` (${result.error})` : ''}\n`);
    return 1;
  }

  const rendered = renderResult(parsed, result);
  if (rendered) {
    process.stdout.write(rendered);
  } else {
    process.stdout.write(result.message + '\n');
  }
  return 0;
}
