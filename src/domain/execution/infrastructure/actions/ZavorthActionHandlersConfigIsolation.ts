import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  resolveUserExecutionSandboxPreference,
  resolveUserIsolationPreference,
} from '../../../workspace/isolation/userIsolationPreference.js';
import { ConfigSensitivityGate, type ConfigWriteDecision } from '../../../../shared/config/configSensitivity.js';
import { ConfigApprovalTokenStore } from '../../../../shared/config/configApprovalTokens.js';
import { ConfigAutonomyStore } from '../../../../shared/config/configApplyAutonomy.js';
import { ConfigAuditLedger } from '../../../../shared/config/configAuditLedger.js';
import { ConfigWatchService } from '../../../../shared/config/configWatch.js';
import { sharedGovernanceMetrics } from '../../../../domain/observability/governanceMetrics.js';
import type { ZavorthActionHandlerInput, ZavorthActionResult } from './ZavorthActionContracts.js';
export const WORKSPACE_MODES = ['copy', 'worktree', 'auto'] as const;
export type WorkspaceMode = (typeof WORKSPACE_MODES)[number];

export const EXECUTION_MODES = ['auto', 'local-copy', 'container', 'microvm'] as const;
export type ExecutionMode = (typeof EXECUTION_MODES)[number];

export const WORKSPACE_LABELS: Record<WorkspaceMode, string> = {
  copy: 'full folder copy (safe default, slower)',
  worktree: 'git worktree (instant, requires a git repository)',
  auto: 'let Zavorth choose per run',
};

export const EXECUTION_LABELS: Record<ExecutionMode, string> = {
  auto: 'let Zavorth decide per risk',
  'local-copy': 'run on the host inside an isolated folder copy',
  container: 'run inside an isolated Docker container',
  microvm: 'run inside a Firecracker microVM (maximum isolation)',
};

export const isolationSetArgsSchema = z.object({
  scope: z.enum(['workspace', 'execution']),
  mode: z.enum(['copy', 'worktree', 'auto', 'local-copy', 'container', 'microvm']),
}).refine(
  (args) => !(args.scope === 'workspace' && (args.mode === 'local-copy' || args.mode === 'container' || args.mode === 'microvm')),
  { message: 'Mode belongs to the execution scope. Use scope "execution".' },
).refine(
  (args) => !(args.scope === 'execution' && (args.mode === 'copy' || args.mode === 'worktree')),
  { message: 'Mode belongs to the workspace scope. Use scope "workspace".' },
);

export type IsolationSetArgs = z.infer<typeof isolationSetArgsSchema>;

function updateTrustField(root: string, key: string, value: string): { file: string; config: Record<string, unknown> } {
  const file = path.join(root, '.zavorth', 'cli-config.json');
  let config: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      config = parsed as Record<string, unknown>;
    }
  } catch {
    config = {};
  }
  const trust = (config.trust && typeof config.trust === 'object' && !Array.isArray(config.trust)
    ? { ...(config.trust as Record<string, unknown>) }
    : {}) as Record<string, unknown>;
  trust[key] = value;
  config.trust = trust;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
  return { file, config };
}

function result(input: Omit<ZavorthActionResult, 'actionId' | 'operation'> & { actionId: string; operation: ZavorthActionResult['operation'] }): ZavorthActionResult {
  return input;
}

export async function configIsolationStatusHandler(input: ZavorthActionHandlerInput): Promise<ZavorthActionResult> {
  const workspace = resolveUserIsolationPreference(input.root);
  const execution = resolveUserExecutionSandboxPreference(input.root);
  const hasOverrides = workspace.mode !== null || execution.mode !== null;
  const externalChange = new ConfigWatchService({ projectRoot: input.root }).detectAndRecordExternalChange({
    ledger: new ConfigAuditLedger({ projectRoot: input.root }),
    actorId: input.actorId || null,
    sourceSurface: input.sourceSurface || null,
  });
  return result({
    ok: true,
    actionId: input.actionId,
    operation: input.operation,
    status: 'ok',
    summary: hasOverrides
      ? `Isolation preferences: workspace=${workspace.mode ?? 'default (copy)'}, command execution=${execution.mode ?? 'default (auto)'}.`
      : 'Isolation preferences are at factory defaults (folder copy + per-risk command execution).',
    lines: [
      ...(externalChange.detected ? [`Warning: ${externalChange.reason}`] : []),
      `Workspace rehearsal: ${workspace.mode ?? 'not set'} — ${WORKSPACE_LABELS[workspace.mode ?? 'copy']}.`,
      `Command execution sandbox: ${execution.mode ?? 'not set'} — ${EXECUTION_LABELS[execution.mode ?? 'auto']}.`,
      'Change either with config.isolation.set. Values persist for this machine.',
    ],
    data: {
      workspaceMode: workspace.mode,
      executionSandboxMode: execution.mode,
      externalChange: { detected: externalChange.detected, rule: externalChange.rule },
      configFile: workspace.file || execution.file || path.join(input.root, '.zavorth', 'cli-config.json'),
    },
  });
}

function isWorkspaceOnlyMode(mode: WorkspaceMode | ExecutionMode): boolean {
  return mode === 'worktree' || mode === 'copy' || mode === 'auto';
}

function isCriticalField(field: string): boolean {
  return field.includes('governance.') || field.startsWith('secrets.') || field.startsWith('apikeys.');
}

function buildArgsError(input: ZavorthActionHandlerInput, error: z.ZodError): ZavorthActionResult {  const accepted = [
    'workspace: copy | worktree | auto',
    'execution: auto | local-copy | container | microvm',
  ];
  return result({
    ok: false,
    actionId: input.actionId,
    operation: input.operation,
    status: 'blocked',
    summary: 'Invalid isolation arguments: scope and mode are required canonical enums.',
    lines: [
      'Expected canonical arguments:',
      ...accepted,
      'Call action.schema.lookup with config.isolation.set for the exact schema.',
      ...error.issues.slice(0, 5).map((issue) => `- ${issue.path.join('.') || 'args'}: ${issue.message}`),
    ],
    data: {
      acceptedScopes: ['workspace', 'execution'],
      acceptedWorkspaceModes: WORKSPACE_MODES,
      acceptedExecutionModes: EXECUTION_MODES,
      issues: error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    },
  });
}

export async function configIsolationSetHandler(input: ZavorthActionHandlerInput): Promise<ZavorthActionResult> {
  const parsed = isolationSetArgsSchema.safeParse({
    scope: input.args.scope,
    mode: input.args.mode ?? input.args.value,
  });
  if (!parsed.success) {
    return buildArgsError(input, parsed.error);
  }
  const canonical = parsed.data;
  const isWorkspace = canonical.scope === 'workspace';
  const mode = canonical.mode as WorkspaceMode | ExecutionMode;
  const configField = isWorkspace ? 'trust.sandboxDefault' : 'trust.executionSandbox';
  const gate = new ConfigSensitivityGate({ projectRoot: input.root });
  const preWatch = new ConfigWatchService({ projectRoot: input.root });
  const preLedger = new ConfigAuditLedger({ projectRoot: input.root });
  const _preDrift = preWatch.detectAndRecordExternalChange({
    ledger: preLedger,
    actorId: input.actorId || null,
    sourceSurface: input.sourceSurface || null,
  });
  const isConversation = input.sourceSurface === 'conversation' || input.sourceSurface === 'agent';
  const writeDecision: ConfigWriteDecision = gate.assertWritable({
    fields: [configField],
    channel: isConversation ? 'conversation' : 'system',
    actorId: input.actorId || null,
    confirmation: typeof input.args.confirmationToken === 'string' ? input.args.confirmationToken : null,
  });

  // Conversational `trustedOperatorConfirmation` never authorizes a
  // sensitive config write. Authorization arrives out-of-band: an approval
  // token issued to the operator (issueOperation below), or an explicit
  // agent-apply autonomy grant. Critical fields are never covered by autonomy.
  if (!writeDecision.allowed && isConversation && !isWorkspaceOnlyMode(mode) && !isCriticalField(configField)) {
    const autonomy = new ConfigAutonomyStore({ projectRoot: input.root });
    if (autonomy.isActive()) {
      writeDecision.allowed = true;
      writeDecision.rule = 'config-write/agent-autonomy-active';
      writeDecision.reasons = [`${configField}: applied under the operator's agent-apply autonomy window.`];
    }
  }
  if (!writeDecision.allowed && isConversation && !isCriticalField(configField) && input.args.requestApprovalTicket === true) {
    const tokens = new ConfigApprovalTokenStore({ projectRoot: input.root });
    const issued = tokens.issue({
      actionId: 'config.isolation.set',
      scope: canonical.scope,
      mode: canonical.mode,
      field: configField,
      requestedBy: input.actorId || null,
    });
    return result({
      ok: false,
      actionId: input.actionId,
      operation: input.operation,
      status: 'approval_required',
      summary: `Approval ticket issued: ${issued.ticketId}. Awaiting the operator token.`,
      lines: [
        `The change (${canonical.scope} = ${canonical.mode}) is prepared but NOT applied.`,
        `Out-of-band approval required: ticket ${issued.ticketId}, valid until ${issued.expiresAt}.`,
        'The operator reads the token from data/runtime/policy/config-approval-tokens.json (dashboard/CLI channel) and supplies it as confirmationToken.',
        `Consume with: config.isolation.set { scope, mode, confirmationToken } before ${issued.expiresAt}.`,
      ],
      data: {
        ticketId: issued.ticketId,
        expiresAt: issued.expiresAt,
        fieldSensitivities: writeDecision.fieldSensitivities,
        secretsSerialized: false,
      },
    });
  }
  if (!writeDecision.allowed && isConversation && input.args.confirmationToken) {
    const tokens = new ConfigApprovalTokenStore({ projectRoot: input.root });
    const consumed = tokens.consume({
      token: String(input.args.confirmationToken),
      actionId: 'config.isolation.set',
      scope: canonical.scope,
      mode: canonical.mode,
      consumedBy: input.actorId || null,
    });
    if (consumed.ok === true) {
      writeDecision.allowed = true;
      writeDecision.rule = 'config-write/out-of-band-token';
      writeDecision.reasons = [`${configField}: authorized by out-of-band approval ticket ${consumed.ticketId}.`];
    } else {
      return result({
        ok: false,
        actionId: input.actionId,
        operation: input.operation,
        status: 'blocked',
        summary: `Approval token rejected: ${consumed.rule}.`,
        lines: [consumed.reason, 'Issue a new ticket with requestApprovalTicket: true and have the operator supply the fresh token.'],
        data: { rejectedRule: consumed.rule },
      });
    }
  }
  if (!writeDecision.allowed) {
    return result({
      ok: false,
      actionId: input.actionId,
      operation: input.operation,
      status: 'blocked',
      summary: `Config write blocked: ${writeDecision.rule}.`,
      lines: [
        ...writeDecision.reasons,
        ...(writeDecision.unlockHint ? [`Operator unlock: ${writeDecision.unlockHint}`] : []),
      ],
      data: { fieldSensitivities: writeDecision.fieldSensitivities },
    });
  }

  const previewData: Record<string, unknown> = {
    scope: canonical.scope,
    requestedMode: mode,
    currentWorkspaceMode: resolveUserIsolationPreference(input.root).mode,
    currentExecutionMode: resolveUserExecutionSandboxPreference(input.root).mode,
    secretsSerialized: false,
  };

  if (input.operation === 'action.status') {
    return configIsolationStatusHandler(input);
  }
  if (input.operation === 'action.preview') {
    return result({
      ok: true,
      actionId: input.actionId,
      operation: input.operation,
      status: 'preview',
      summary: `Preview isolation change: ${canonical.scope} -> ${mode}.`,
      lines: [
        `Scope: ${canonical.scope} rehearsal isolation.`,
        `Requested mode: ${mode} — ${isWorkspace ? WORKSPACE_LABELS[mode as WorkspaceMode] : EXECUTION_LABELS[mode as ExecutionMode]}.`,
        'Preview only. Nothing was written.',
      ],
      data: previewData,
    });
  }
  if (input.operation !== 'action.apply') {
    return result({
      ok: false,
      actionId: input.actionId,
      operation: input.operation,
      status: 'blocked',
      summary: `Unsupported operation for ${input.actionId}.`,
      lines: [`Unsupported operation: ${input.operation}`],
    });
  }

  const previousValue = isWorkspace
    ? resolveUserIsolationPreference(input.root).mode
    : resolveUserExecutionSandboxPreference(input.root).mode;
  const { file } = isWorkspace
    ? updateTrustField(input.root, 'sandboxDefault', canonical.mode)
    : updateTrustField(input.root, 'executionSandbox', canonical.mode);
  new ConfigWatchService({ projectRoot: input.root }).markWritten();
  const auditOrigin: 'operator' | 'agent' = isConversation ? 'agent' : 'operator';
  const ledger = new ConfigAuditLedger({ projectRoot: input.root });
  const auditEntry = ledger.append({
    eventType: 'config.apply',
    field: configField,
    previousValue: previousValue || null,
    newValue: canonical.mode,
    channel: auditOrigin === 'agent' ? 'conversation' : 'system',
    actorId: input.actorId || null,
    sourceSurface: input.sourceSurface || null,
    origin: auditOrigin,
    approvalTicketId: typeof input.args.confirmationToken === 'string' && input.args.confirmationToken ? 'out-of-band-token' : null,
    reason: writeDecision.rule,
  });
  sharedGovernanceMetrics().recordConfigWrite({ channel: auditEntry.channel, origin: auditOrigin });

  return result({
    ok: true,
    actionId: input.actionId,
    operation: input.operation,
    status: 'applied',
    summary: `Isolation preference applied: ${canonical.scope} = ${mode}.`,
    lines: [
      `Scope: ${canonical.scope} — ${isWorkspace ? WORKSPACE_LABELS[mode as WorkspaceMode] : EXECUTION_LABELS[mode as ExecutionMode]}.`,
      `Persisted at ${file}. Applies from the next run onward.`,
      'Use config.isolation.status to review, or set the other scope back to copy/auto at any time.',
    ],
    data: previewData,
    receipt: {
      id: `config-isolation-${Date.now()}-${canonical.scope}`,
      actionId: input.actionId,
      operation: input.operation,
      status: 'applied',
      createdAt: new Date().toISOString(),
      sourceSurface: input.sourceSurface || null,
      actorId: input.actorId || null,
      summary: `Applied isolation preference ${canonical.scope}=${mode}.`,
      data: previewData,
    },
  });
}
