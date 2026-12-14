import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import type {
  SelfConfigSensitivity,
  SelfConfigSubsystem,
} from '../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import type { SubsystemRegistry } from '../../../domain/governance/infrastructure/self-modification/SubsystemRegistry.js';
import type { OrderedApprovalQueueService } from '../../../application/governance/OrderedApprovalQueueService.js';
import type { ApprovalPostureRiskLevel } from '../../governance/posture/ApprovalPostureContract.js';
import { ConfigSensitivityGate } from '../../../shared/config/configSensitivity.js';
import type {
  BatchConfigStep,
  ConfigSemanticDiff,
} from '../../../contracts/approval/UnifiedApprovalContract.js';
import {
  UnifiedApprovalHarnessService,
  getUnifiedApprovalHarness,
} from '../../../domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { v4 as randomUUID } from 'uuid';
import {
  type SystemLifecycleBus,
  getSystemLifecycleBus,
} from '../../../domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import { TOOL_DECLARATIVE_METADATA_KEY, type ToolDeclarativeMetadata } from './ToolDeclarativeMetadata.js';

export type SystemConfigChannel = 'conversation' | 'cli' | 'dashboard' | 'api' | 'system';

export class ConfigRateLimitError extends Error {
  public readonly code = 'RATE_LIMIT_EXCEEDED';

  constructor(message = 'Rate limit exceeded: maximum 5 pending proposals allowed per session.') {
    super(message);
    this.name = 'ConfigRateLimitError';
  }
}

export type SystemConfigToolRuntime = {
  registry: SubsystemRegistry;
  approvalQueue?: OrderedApprovalQueueService;
  harness?: UnifiedApprovalHarnessService;
  lifecycleBus?: SystemLifecycleBus;
  sessionId?: string;
  gate?: ConfigSensitivityGate;
  channel?: SystemConfigChannel;
};

type ProposalRecord = {
  readonly id: string;
  readonly subsystemId: string;
  readonly sessionId: string;
  readonly change: Record<string, unknown>;
  readonly rationale: string;
  readonly expectedOutcome: string;
  readonly semanticDiff: ConfigSemanticDiff;
  readonly riskLevel: ApprovalPostureRiskLevel;
  applied: boolean;
  rolledBack?: boolean;
};

type BatchProposalRecord = {
  readonly id: string;
  readonly sessionId: string;
  readonly steps: readonly BatchConfigStep[];
  readonly rationale: string;
  readonly expectedOutcome: string;
  readonly riskLevel: ApprovalPostureRiskLevel;
  applied: boolean;
  rolledBack?: boolean;
};

function mapSensitivityToRisk(sensitivity: SelfConfigSensitivity): ApprovalPostureRiskLevel {
  if (sensitivity === 'critical') return 'critical';
  if (sensitivity === 'sensitive') return 'high';
  return 'medium';
}

export function computeSemanticDiff(
  beforeState: Record<string, unknown>,
  change: Record<string, unknown>,
): ConfigSemanticDiff {
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  const modifiedKeys: string[] = [];

  for (const [key, val] of Object.entries(change)) {
    modifiedKeys.push(key);
    before[key] = beforeState[key] !== undefined ? beforeState[key] : null;
    after[key] = val;
  }

  return {
    before,
    after,
    modifiedKeys,
  };
}

export class SystemConfigTool extends BaseTool {
  public readonly name = 'system_config';
  public readonly description =
    'Inspects, proposes, and applies configuration changes across system subsystems under the unified governance harness. Subsystems include: "appearance.themeMod" (desktop visual themes, dark/light palettes, backdrops, reactions, and theme mods), "extensions" (dynamic runtime mods, plugins, tools, MCP), "governance" (safety approval posture: balanced, strict, autonomous), "trust" (grants and reputation ledger), "providers" (LLM, speech, realtime, and other AI providers), "browser" (shared browser runtime backend, profiles, launch mode, and resource limits), "meeting" (Meeting provider selection, mode, and voice/STT/TTS provider identifiers), "channels" (messaging adapters), "voice-dictation" (voice island: dictation readiness, consent scopes and the global dictation shortcut), and "task_routes". '
    + 'A dynamic mod (action create_mod) can declare runtime hooks and rules (change or veto runtime behavior) and prismTemplates: declarative visual pieces (id, name, description, category, supportedChannels, fields, bodyHtml, css, motion) that become callable by zavorth_show_widget. '
    + 'Use it when the operator asks for a new behavior, a new visual piece, a connection, or a toggle; every change goes through the approval harness and produces a receipt.';

  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'system-runtime',
      requiredTrustLevel: 'system_admin',
      tags: ['system', 'config', 'governance', 'theme', 'appearance', 'mods'],
      exposure: 'always',
    } satisfies ToolDeclarativeMetadata,
  };

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['list', 'get', 'propose', 'status', 'apply', 'batch_propose', 'batch_apply', 'configure'],
        description:
          'list shows registered subsystems; get returns current state and schema; configure atomically validates, takes snapshot, approves via governance posture, applies and verifies in a single step (when authorized by posture); propose submits a validated change for approval; status reports decision; apply executes an approved proposal; batch_propose submits multiple changes; batch_apply executes changes as an atomic saga.',
      },
      subsystemId: {
        type: 'string',
        enum: ['appearance.themeMod', 'extensions', 'governance', 'trust', 'providers', 'browser', 'meeting', 'channels', 'task_routes', 'llm-routes', 'container-engine', 'surfaces', 'voice-dictation'],
        description:
          'Target subsystem ID: "appearance.themeMod" (desktop visual themes, dark/light palettes, backdrops, reactions, session/permanent theme mods), "extensions" (runtime mods/rules/tools), "governance" (safety/approval posture), "trust" (grants/reputation), "providers" (AI models and capabilities), "browser" (shared browser runtime backend/profiles/resource limits), "meeting" (Meeting provider, mode, voice/STT/TTS provider selections), "channels" (messaging adapters), "task_routes" (model routing), "container-engine" (CRM container engines: list/get/set active engine), "surfaces" (chat-first toggles such as enabling/disabling PrismUI widgets), "voice-dictation" (voice island: dictation readiness, consent scopes and the global dictation shortcut). Use action=list to discover all registered subsystems.',
      },
      change: {
        type: 'object',
        description:
          'Change payload for action=propose or action=configure. Core subsystem schemas:\n' +
          '1) extensions (create/update mod):\n' +
          '   { action: "create_mod", mod: { id: string, name: string, description?: string, hooks: string[], rules: Array<{ hook?: string, condition?: { property?: string, field?: string, contains?: string, equals?: unknown }, transform?: { prependText?: string, prefix?: string, appendText?: string, suffix?: string, setFields?: object }, veto?: boolean, vetoReason?: string }> } }\n' +
          '   Canonical Hooks & Context Fields:\n' +
          '   - "channel.before_send": context has "text" (field aliases "content"/"message" automatically mapped to "text");\n' +
          '   - "channel.after_send": context has "text";\n' +
          '   - "tool.before_execute": context has "toolName", "input.command" (field alias "command" automatically mapped to "input.command");\n' +
          '   - "tool.after_execute": context has "toolName", "result";\n' +
          '   - "memory.before_write": context has "guidelines" and "text";\n' +
          '   - "session.before_spawn": context has "jobId", "taskName", "input";\n' +
          '   - "session.after_spawn": context has "jobId", "taskName";\n' +
          '   - "llm.before_request": context has "prompt", "model";\n' +
          '   - "llm.after_request": context has "response", "usage".\n' +
          '2) governance: { posture: "balanced" | "strict" | "autonomous" };\n' +
          '3) extensions (toggle): { action: "enable_tool" | "disable_tool" | "enable_mod" | "disable_mod" | "delete_mod", targetId: string };\n' +
          '4) voice-dictation: { action: "set_hotkey", hotkeyAction: "island.dictate", combo: "CommandOrControl+Shift+D" } changes the global shortcut that opens the dictation; { action: "grant_consent", scope: "voice-capture-local" | "voice-paste-external" | "voice-mute-other-apps" } authorizes one voice capability.',
      },
      rationale: {
        type: 'string',
        description: 'Explanation of why this change is necessary. Required for action=propose.',
      },
      expectedOutcome: {
        type: 'string',
        description: 'Expected operational result of applying this change. Required for action=propose.',
      },
      approvalId: {
        type: 'string',
        description: 'Proposal id returned by action=propose or batch_propose. Required for status, apply, and batch_apply.',
      },
      steps: {
        type: 'array',
        description: 'Array of { subsystemId, change } steps for action=batch_propose.',
      },
    },
    required: ['action'],
  };

  private readonly proposals = new Map<string, ProposalRecord>();
  private readonly batchProposals = new Map<string, BatchProposalRecord>();
  private harnessInstance?: UnifiedApprovalHarnessService;

  constructor(private readonly runtime: SystemConfigToolRuntime) {
    super();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || '').toLowerCase();

    if (action === 'list') {
      return JSON.stringify(this.handleList(), null, 2);
    }
    if (action === 'get') {
      return JSON.stringify(this.handleGet(args), null, 2);
    }
    if (action === 'propose') {
      return JSON.stringify(this.handlePropose(args), null, 2);
    }
    if (action === 'status') {
      return JSON.stringify(this.handleStatus(args), null, 2);
    }
    if (action === 'apply') {
      return JSON.stringify(await this.handleApply(args), null, 2);
    }
    if (action === 'batch_propose') {
      return JSON.stringify(this.handleBatchPropose(args), null, 2);
    }
    if (action === 'batch_apply') {
      return JSON.stringify(await this.handleBatchApply(args), null, 2);
    }
    if (action === 'configure') {
      return JSON.stringify(await this.handleConfigure(args), null, 2);
    }

    throw new Error(
      'Action is invalid. Use "list", "get", "configure", "propose", "status", "apply", "batch_propose" or "batch_apply".',
    );
  }

  private handleList(): Record<string, unknown> {
    const subsystems = this.runtime.registry.list().map((subsystem) => ({
      id: subsystem.id,
      sensitivity: subsystem.sensitivity,
      summary: subsystem.describe().summary,
    }));
    return {
      status: 'success',
      subsystems,
      count: subsystems.length,
      message: subsystems.length
        ? `Found ${subsystems.length} subsystem(s). Use action=get with a subsystemId to inspect it.`
        : 'No subsystems registered.',
    };
  }

  private handleGet(args: Record<string, unknown>): Record<string, unknown> {
    const subsystem = this.requireSubsystem(args);
    const description = subsystem.describe();
    return {
      status: 'success',
      subsystemId: subsystem.id,
      sensitivity: subsystem.sensitivity,
      ...description,
    };
  }

  private handlePropose(args: Record<string, unknown>): Record<string, unknown> {
    const subsystem = this.requireSubsystem(args);
    const change = this.requireChange(args);
    const rationale = this.requireRationale(args);
    const expectedOutcome = this.requireExpectedOutcome(args);

    this.assertRateLimit();

    const gateDecision = this.gate().assertWritable({
      fields: Object.keys(change),
      channel: this.channel(),
    });
    if (!gateDecision.allowed) {
      return {
        status: 'blocked',
        subsystemId: subsystem.id,
        rule: gateDecision.rule,
        reasons: gateDecision.reasons,
        fieldSensitivities: gateDecision.fieldSensitivities,
        unlockHint: gateDecision.unlockHint,
        message:
          'Proposal blocked by config sensitivity policy; nothing was enqueued. Follow unlockHint to escalate to the operator.',
      };
    }

    const validation = subsystem.validate(change);
    if (!validation.ok) {
      const description = subsystem.describe();
      return {
        status: 'invalid',
        subsystemId: subsystem.id,
        errors: 'errors' in validation ? validation.errors : [],
        changeSchema: description.changeSchema,
        currentSummary: description.summary,
        message:
          'Proposal failed validation; nothing was enqueued. Review "errors" and adjust your "change" payload per the provided "changeSchema".',
      };
    }

    const description = subsystem.describe();
    const semanticDiff = computeSemanticDiff(description.state, change);
    const riskLevel = mapSensitivityToRisk(subsystem.sensitivity);

    const item = this.harness().adaptQueueEnqueue({
      sessionId: this.sessionId(),
      actionName: `system_config:${subsystem.id}`,
      summary: `${subsystem.id}: ${JSON.stringify(change)}`,
      riskLevel,
      diffText: JSON.stringify(semanticDiff),
    });

    const posture = this.getGovernancePosture();
    const isCritical = subsystem.sensitivity === 'critical';
    let postureAutoApproved = false;
    let postureReason = '';

    if (posture === 'autonomous') {
      postureAutoApproved = true;
      postureReason = 'Auto-approved by autonomous governance posture.';
    } else if (posture === 'balanced' && !isCritical) {
      postureAutoApproved = true;
      postureReason = `Auto-approved by balanced governance posture for ${subsystem.sensitivity} subsystem "${subsystem.id}".`;
    }

    if (item.status !== 'auto_approved' && postureAutoApproved) {
      this.harness().recordDecisionReceipt({
        approvalId: item.approvalId,
        actionName: `system_config:${subsystem.id}`,
        choice: 'allow',
        scope: 'once',
        resolvedBy: `governance_posture:${posture}`,
        reason: postureReason,
      });
      (item as { status: string }).status = 'auto_approved';
    }

    this.proposals.set(item.approvalId, {
      id: item.approvalId,
      subsystemId: subsystem.id,
      sessionId: this.sessionId(),
      change,
      rationale,
      expectedOutcome,
      semanticDiff,
      riskLevel,
      applied: false,
    });

    this.bus().publish('config:proposed', {
      proposalId: item.approvalId,
      subsystemId: subsystem.id,
      change,
      rationale,
      expectedOutcome,
      semanticDiff,
    });

    const autoApproved = item.status === 'auto_approved';
    return {
      status: item.status,
      approvalId: item.approvalId,
      subsystemId: subsystem.id,
      actionName: item.actionName,
      rationale,
      expectedOutcome,
      semanticDiff,
      next: autoApproved
        ? 'Approved by an active standing grant; run action=apply with this approvalId.'
        : 'Poll with action=status; after the operator decides, run action=apply with this approvalId.',
    };
  }

  private handleStatus(args: Record<string, unknown>): Record<string, unknown> {
    const approvalId = this.requireApprovalId(args);

    if (this.batchProposals.has(approvalId)) {
      return this.handleBatchStatus(approvalId);
    }

    const proposal = this.requireProposal(approvalId);

    const receipt = this.queue().getReceipt(approvalId) || this.harness().getReceipt(approvalId);
    if (receipt) {
      const choice = 'choice' in receipt ? receipt.choice : 'once';
      const resolvedBy = 'resolvedBy' in receipt ? receipt.resolvedBy : 'operator';
      const resolvedAt = 'resolvedAt' in receipt ? receipt.resolvedAt : new Date().toISOString();
      const reason = receipt.reason ?? null;

      return {
        status: 'decided',
        approvalId,
        decision: this.isReceiptApproved(receipt) ? 'approved' : 'denied',
        choice,
        resolvedBy,
        resolvedAt,
        reason,
        rationale: proposal.rationale,
        expectedOutcome: proposal.expectedOutcome,
        semanticDiff: proposal.semanticDiff,
      };
    }

    const pending = this.queue().getPendingItems();
    const index = pending.findIndex((item) => item.approvalId === approvalId);
    if (index >= 0) {
      return {
        status: 'pending',
        approvalId,
        queuePosition: index + 1,
        summary: pending[index].summary,
        riskLevel: pending[index].riskLevel,
        rationale: proposal.rationale,
        expectedOutcome: proposal.expectedOutcome,
        semanticDiff: proposal.semanticDiff,
        message: 'Waiting for an operator decision.',
      };
    }

    throw new Error(
      `Approval "${approvalId}" is no longer pending and has no receipt; it may have expired. Re-run action=propose.`,
    );
  }

  private async handleApply(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const approvalId = this.requireApprovalId(args);
    const proposal = this.requireProposal(approvalId);

    if (proposal.applied) {
      throw new Error(`Proposal "${approvalId}" was already applied.`);
    }
    if (proposal.rolledBack) {
      throw new Error(`Proposal "${approvalId}" was rolled back; create a fresh proposal.`);
    }

    const receipt = this.queue().getReceipt(approvalId) || this.harness().getReceipt(approvalId);
    if (!receipt) {
      throw new Error(
        `Approval "${approvalId}" is still pending; the operator must decide it before apply.`,
      );
    }
    const isApproved = this.isReceiptApproved(receipt);
    if (!isApproved) {
      throw new Error(
        `Approval "${approvalId}" was denied: ${receipt.reason || 'denied by operator'}`,
      );
    }

    const gateDecision = this.gate().assertWritable({
      fields: Object.keys(proposal.change),
      channel: this.channel(),
    });
    if (!gateDecision.allowed) {
      return {
        status: 'blocked',
        approvalId,
        subsystemId: proposal.subsystemId,
        rule: gateDecision.rule,
        reasons: gateDecision.reasons,
        unlockHint: gateDecision.unlockHint,
        message: 'Config sensitivity policy no longer allows this write; nothing was applied.',
      };
    }

    const subsystem = this.runtime.registry.get(proposal.subsystemId);
    if (!subsystem) {
      throw new Error(
        `Subsystem "${proposal.subsystemId}" is no longer registered; the proposal cannot be applied.`,
      );
    }

    const validation = subsystem.validate(proposal.change);
    if (!validation.ok) {
      return {
        status: 'invalid',
        approvalId,
        subsystemId: proposal.subsystemId,
        errors: 'errors' in validation ? validation.errors : [],
        message: 'Configuration changed since the proposal was created; re-run action=propose.',
      };
    }

    const snapshot = subsystem.snapshot ? subsystem.snapshot() : undefined;
    let result: Record<string, unknown>;

    try {
      result = await Promise.resolve(subsystem.apply(proposal.change));
    } catch (applyError) {
      if (snapshot && subsystem.restore) {
        await Promise.resolve(subsystem.restore(snapshot));
        proposal.rolledBack = true;
        const errMessage = applyError instanceof Error ? applyError.message : String(applyError);
        this.bus().publish('config:rolled_back', {
          proposalId: approvalId,
          subsystemId: proposal.subsystemId,
          reason: errMessage,
        });
        return {
          status: 'rolled_back',
          approvalId,
          subsystemId: proposal.subsystemId,
          error: errMessage,
          message: 'Subsystem threw an error during apply; automatically restored to snapshot.',
        };
      }
      throw applyError;
    }

    if (subsystem.healthcheck) {
      const healthy = await Promise.resolve(subsystem.healthcheck());
      if (!healthy) {
        if (snapshot && subsystem.restore) {
          await Promise.resolve(subsystem.restore(snapshot));
          proposal.rolledBack = true;
          this.bus().publish('config:rolled_back', {
            proposalId: approvalId,
            subsystemId: proposal.subsystemId,
            reason: 'Canary healthcheck failed after apply.',
          });
          return {
            status: 'rolled_back',
            approvalId,
            subsystemId: proposal.subsystemId,
            error: 'HEALTHCHECK_FAILED',
            message: 'Canary healthcheck failed after apply; automatically restored to snapshot.',
          };
        }
      }
    }

    proposal.applied = true;

    this.bus().publish('config:applied', {
      proposalId: approvalId,
      subsystemId: proposal.subsystemId,
      change: proposal.change,
      appliedAt: new Date().toISOString(),
    });

    const choice = 'choice' in receipt ? receipt.choice : 'once';
    const resolvedBy = 'resolvedBy' in receipt ? receipt.resolvedBy : 'operator';
    const resolvedAt = 'resolvedAt' in receipt ? receipt.resolvedAt : new Date().toISOString();

    return {
      status: 'success',
      approvalId,
      subsystemId: proposal.subsystemId,
      receipt: {
        choice,
        status: 'approved',
        resolvedBy,
        resolvedAt,
      },
      result,
    };
  }

  private handleBatchPropose(args: Record<string, unknown>): Record<string, unknown> {
    const rawSteps = args.steps;
    if (!Array.isArray(rawSteps) || rawSteps.length === 0) {
      throw new Error('Field "steps" (non-empty array) is required for action "batch_propose".');
    }

    const rationale = this.requireRationale(args);
    const expectedOutcome = this.requireExpectedOutcome(args);
    this.assertRateLimit();

    const steps: BatchConfigStep[] = [];
    let maxRisk: ApprovalPostureRiskLevel = 'safe';

    for (const rawStep of rawSteps) {
      if (!rawStep || typeof rawStep !== 'object') {
        throw new Error('Each item in "steps" must be an object with "subsystemId" and "change".');
      }
      const sId = String((rawStep as Record<string, unknown>).subsystemId || '').trim();
      const change = (rawStep as Record<string, unknown>).change;
      if (!sId || !change || typeof change !== 'object' || Array.isArray(change)) {
        throw new Error('Each step requires valid "subsystemId" and "change" object.');
      }

      const subsystem = this.runtime.registry.get(sId);
      if (!subsystem) {
        throw new Error(`Unknown subsystem "${sId}" in batch step.`);
      }

      const val = subsystem.validate(change as Record<string, unknown>);
      if (!val.ok) {
        return {
          status: 'invalid',
          subsystemId: sId,
          errors: 'errors' in val ? val.errors : [],
          message: `Batch validation failed on subsystem "${sId}".`,
        };
      }

      const risk = mapSensitivityToRisk(subsystem.sensitivity);
      if (risk === 'critical') {
        maxRisk = 'critical';
      } else if (risk === 'high' && maxRisk !== 'critical') {
        maxRisk = 'high';
      } else if (risk === 'medium' && maxRisk === 'safe') {
        maxRisk = 'medium';
      }

      steps.push({
        subsystemId: sId,
        change: change as Record<string, unknown>,
      });
    }

    const item = this.harness().adaptQueueEnqueue({
      sessionId: this.sessionId(),
      actionName: `system_config:batch`,
      summary: `Batch config proposal (${steps.length} steps)`,
      riskLevel: maxRisk,
      diffText: JSON.stringify(steps),
    });

    const posture = this.getGovernancePosture();
    let batchAutoApproved = false;
    let batchPostureReason = '';

    if (posture === 'autonomous') {
      batchAutoApproved = true;
      batchPostureReason = 'Batch auto-approved by autonomous governance posture.';
    } else if (posture === 'balanced' && maxRisk !== 'critical') {
      batchAutoApproved = true;
      batchPostureReason = `Batch auto-approved by balanced governance posture for ${steps.length} non-critical steps.`;
    }

    if (item.status !== 'auto_approved' && batchAutoApproved) {
      this.harness().recordDecisionReceipt({
        approvalId: item.approvalId,
        actionName: `system_config:batch`,
        choice: 'allow',
        scope: 'once',
        resolvedBy: `governance_posture:${posture}`,
        reason: batchPostureReason,
      });
      (item as { status: string }).status = 'auto_approved';
    }

    this.batchProposals.set(item.approvalId, {
      id: item.approvalId,
      sessionId: this.sessionId(),
      steps,
      rationale,
      expectedOutcome,
      riskLevel: maxRisk,
      applied: false,
    });

    this.bus().publish('config:proposed', {
      proposalId: item.approvalId,
      subsystemId: 'batch',
      change: { steps },
      rationale,
      expectedOutcome,
      semanticDiff: { before: {}, after: {}, modifiedKeys: steps.map((s) => s.subsystemId) },
    });

    return {
      status: item.status,
      approvalId: item.approvalId,
      stepsCount: steps.length,
      rationale,
      expectedOutcome,
      next: item.status === 'auto_approved'
        ? 'Approved by standing grant; run action=batch_apply with this approvalId.'
        : 'Poll with action=status; after operator decides, run action=batch_apply with this approvalId.',
    };
  }

  private handleBatchStatus(approvalId: string): Record<string, unknown> {
    const proposal = this.batchProposals.get(approvalId);
    if (!proposal) {
      throw new Error(`Unknown batch approvalId "${approvalId}".`);
    }

    const receipt = this.queue().getReceipt(approvalId) || this.harness().getReceipt(approvalId);
    if (receipt) {
      return {
        status: 'decided',
        approvalId,
        decision: this.isReceiptApproved(receipt) ? 'approved' : 'denied',
        stepsCount: proposal.steps.length,
        resolvedBy: receipt.resolvedBy,
        resolvedAt: receipt.resolvedAt,
      };
    }

    return {
      status: 'pending',
      approvalId,
      stepsCount: proposal.steps.length,
      message: 'Waiting for operator decision on batch proposal.',
    };
  }

  private async handleBatchApply(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const approvalId = this.requireApprovalId(args);
    const proposal = this.batchProposals.get(approvalId);
    if (!proposal) {
      throw new Error(`Unknown batch approvalId "${approvalId}".`);
    }
    if (proposal.applied) {
      throw new Error(`Batch proposal "${approvalId}" was already applied.`);
    }

    const receipt = this.queue().getReceipt(approvalId) || this.harness().getReceipt(approvalId);
    if (!receipt) {
      throw new Error(`Batch approval "${approvalId}" is still pending.`);
    }
    const isApproved = this.isReceiptApproved(receipt);
    if (!isApproved) {
      throw new Error(`Batch approval "${approvalId}" was denied.`);
    }

    const appliedSteps: Array<{
      subsystem: SelfConfigSubsystem;
      snapshot?: Record<string, unknown>;
    }> = [];

    for (let i = 0; i < proposal.steps.length; i += 1) {
      const step = proposal.steps[i];
      const subsystem = this.runtime.registry.get(step.subsystemId);
      if (!subsystem) {
        await this.rollbackBatch(appliedSteps, `Subsystem "${step.subsystemId}" no longer registered`);
        proposal.rolledBack = true;
        return {
          status: 'rolled_back',
          approvalId,
          failedStep: i,
          error: `Subsystem "${step.subsystemId}" missing during batch apply.`,
        };
      }

      const snapshot = subsystem.snapshot ? subsystem.snapshot() : undefined;
      try {
        await Promise.resolve(subsystem.apply(step.change));
        appliedSteps.push({ subsystem, snapshot });

        if (subsystem.healthcheck) {
          const healthy = await Promise.resolve(subsystem.healthcheck());
          if (!healthy) {
            await this.rollbackBatch(appliedSteps, `Healthcheck failed for subsystem "${step.subsystemId}"`);
            proposal.rolledBack = true;
            return {
              status: 'rolled_back',
              approvalId,
              failedStep: i,
              error: `Healthcheck failed on step ${i} (${step.subsystemId}).`,
            };
          }
        }
      } catch (err) {
        await this.rollbackBatch(appliedSteps, err instanceof Error ? err.message : String(err));
        proposal.rolledBack = true;
        return {
          status: 'rolled_back',
          approvalId,
          failedStep: i,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }

    proposal.applied = true;
    this.bus().publish('config:applied', {
      proposalId: approvalId,
      subsystemId: 'batch',
      change: { stepsCount: proposal.steps.length },
      appliedAt: new Date().toISOString(),
    });

    return {
      status: 'success',
      approvalId,
      stepsApplied: proposal.steps.length,
      receipt: {
        status: 'approved',
        resolvedBy: receipt.resolvedBy,
        resolvedAt: receipt.resolvedAt,
      },
    };
  }

  private async rollbackBatch(
    appliedSteps: Array<{ subsystem: SelfConfigSubsystem; snapshot?: Record<string, unknown> }>,
    reason: string,
  ): Promise<void> {
    for (let i = appliedSteps.length - 1; i >= 0; i -= 1) {
      const { subsystem, snapshot } = appliedSteps[i];
      if (snapshot && subsystem.restore) {
        await Promise.resolve(subsystem.restore(snapshot));
      }
    }
    this.bus().publish('config:rolled_back', {
      proposalId: 'batch-rollback',
      subsystemId: 'batch',
      reason,
    });
  }

  private isReceiptApproved(receipt: { status?: string; choice?: string }): boolean {
    if ('status' in receipt && receipt.status === 'approved') {
      return true;
    }
    if ('choice' in receipt && typeof receipt.choice === 'string') {
      const choice = receipt.choice;
      if (
        choice === 'allow' ||
        choice === 'approve_once' ||
        choice === 'approve_session' ||
        choice === 'approve_always'
      ) {
        return true;
      }
    }
    return false;
  }

  private assertRateLimit(): void {
    const session = this.sessionId();
    let pendingCount = 0;

    for (const p of Array.from(this.proposals.values())) {
      if (p.sessionId === session && !p.applied && !p.rolledBack) {
        const receipt = this.queue().getReceipt(p.id) || this.harness().getReceipt(p.id);
        if (!receipt) {
          pendingCount += 1;
        }
      }
    }

    for (const b of Array.from(this.batchProposals.values())) {
      if (b.sessionId === session && !b.applied && !b.rolledBack) {
        const receipt = this.queue().getReceipt(b.id) || this.harness().getReceipt(b.id);
        if (!receipt) {
          pendingCount += 1;
        }
      }
    }

    if (pendingCount >= 5) {
      throw new ConfigRateLimitError('Rate limit exceeded: maximum 5 pending proposals allowed per session.');
    }
  }

  private queue(): OrderedApprovalQueueService {
    return this.runtime.approvalQueue || this.harness().getQueueService();
  }

  private harness(): UnifiedApprovalHarnessService {
    if (this.runtime.harness) {
      return this.runtime.harness;
    }
    if (!this.harnessInstance) {
      if (this.runtime.approvalQueue) {
        this.harnessInstance = new UnifiedApprovalHarnessService({
          queueService: this.runtime.approvalQueue,
          lifecycleBus: this.runtime.lifecycleBus,
        });
      } else {
        this.harnessInstance = getUnifiedApprovalHarness();
      }
    }
    return this.harnessInstance;
  }

  private bus(): SystemLifecycleBus {
    return this.runtime.lifecycleBus || getSystemLifecycleBus();
  }

  private gate(): ConfigSensitivityGate {
    return this.runtime.gate || new ConfigSensitivityGate();
  }

  private channel(): SystemConfigChannel {
    return this.runtime.channel || 'conversation';
  }

  private sessionId(): string {
    return String(this.runtime.sessionId || 'default').trim() || 'default';
  }

  private requireSubsystem(args: Record<string, unknown>): SelfConfigSubsystem {
    const subsystemId = String(args.subsystemId || '').trim();
    if (!subsystemId) {
      throw new Error('Field "subsystemId" is required for this action.');
    }
    const subsystem = this.runtime.registry.get(subsystemId);
    if (!subsystem) {
      const known = this.runtime.registry
        .list()
        .map((entry) => entry.id)
        .join(', ');
      throw new Error(`Unknown subsystem "${subsystemId}". Registered subsystems: ${known || 'none'}.`);
    }
    return subsystem;
  }

  private requireChange(args: Record<string, unknown>): Record<string, unknown> {
    const change = args.change;
    if (!change || typeof change !== 'object' || Array.isArray(change)) {
      throw new Error('Field "change" (object) is required for action "propose".');
    }
    return change as Record<string, unknown>;
  }

  private requireRationale(args: Record<string, unknown>): string {
    const rationale = String(args.rationale || '').trim();
    if (!rationale) {
      throw new Error('Field "rationale" (non-empty string) is required for action "propose".');
    }
    return rationale;
  }

  private requireExpectedOutcome(args: Record<string, unknown>): string {
    const outcome = String(args.expectedOutcome || '').trim();
    if (!outcome) {
      throw new Error('Field "expectedOutcome" (non-empty string) is required for action "propose".');
    }
    return outcome;
  }

  private requireApprovalId(args: Record<string, unknown>): string {
    const approvalId = String(args.approvalId || args.proposalId || '').trim();
    if (!approvalId) {
      throw new Error('Field "approvalId" is required for this action.');
    }
    return approvalId;
  }

  private requireProposal(approvalId: string): ProposalRecord {
    const proposal = this.proposals.get(approvalId);
    if (!proposal) {
      throw new Error(`Unknown approvalId "${approvalId}". Use an id returned by action=propose.`);
    }
    return proposal;
  }

  public getGovernancePosture(): 'autonomous' | 'balanced' | 'strict' | null {
    const govSub = this.runtime.registry.get('governance');
    if (govSub && typeof govSub.describe === 'function') {
      const state = govSub.describe().state as { posture?: string } | undefined;
      if (state?.posture === 'autonomous' || state?.posture === 'strict' || state?.posture === 'balanced') {
        return state.posture;
      }
      return 'balanced';
    }
    return null;
  }

  private async handleConfigure(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const subsystem = this.requireSubsystem(args);
    const change = this.requireChange(args);
    const rationale = (typeof args.rationale === 'string' && args.rationale.trim()) || 'Configured via unified configure action.';
    const expectedOutcome = (typeof args.expectedOutcome === 'string' && args.expectedOutcome.trim()) || 'Apply subsystem change atomically.';

    this.assertRateLimit();

    const gateDecision = this.gate().assertWritable({
      fields: Object.keys(change),
      channel: this.channel(),
    });
    if (!gateDecision.allowed) {
      return {
        status: 'blocked',
        subsystemId: subsystem.id,
        rule: gateDecision.rule,
        reasons: gateDecision.reasons,
        fieldSensitivities: gateDecision.fieldSensitivities,
        unlockHint: gateDecision.unlockHint,
        message: 'Configuration write blocked by config sensitivity policy; nothing was modified.',
      };
    }

    const validation = subsystem.validate(change);
    if (!validation.ok) {
      const description = subsystem.describe();
      return {
        status: 'invalid',
        subsystemId: subsystem.id,
        errors: 'errors' in validation ? validation.errors : [],
        changeSchema: description.changeSchema,
        currentSummary: description.summary,
        message: 'Configuration change failed validation. Review "errors" and adjust payload per "changeSchema".',
      };
    }

    const posture = this.getGovernancePosture() ?? 'balanced';
    const isCritical = subsystem.sensitivity === 'critical';
    const canAutoApply = posture === 'autonomous' || (posture === 'balanced' && !isCritical);

    if (!canAutoApply) {
      const proposeResult = this.handlePropose({
        ...args,
        rationale,
        expectedOutcome,
      });
      return {
        ...proposeResult,
        status: 'pending_approval',
        governancePosture: posture,
        message: `Change requires operator approval under current governance posture ("${posture}" for ${subsystem.sensitivity} sensitivity). Proposal created and queued for operator decision.`,
      };
    }

    const description = subsystem.describe();
    const semanticDiff = computeSemanticDiff(description.state, change);
    const approvalId = `cfg-${randomUUID()}`;

    this.harness().recordDecisionReceipt({
      approvalId,
      actionName: `system_config:${subsystem.id}`,
      choice: 'allow',
      scope: 'once',
      resolvedBy: `governance_posture:${posture}`,
      reason: `Direct configure auto-approved by ${posture} governance posture for subsystem "${subsystem.id}".`,
    });

    const snapshot = subsystem.snapshot ? subsystem.snapshot() : undefined;
    let appliedResult: Record<string, unknown>;

    try {
      appliedResult = await Promise.resolve(subsystem.apply(change));
    } catch (applyError) {
      if (snapshot && subsystem.restore) {
        await Promise.resolve(subsystem.restore(snapshot));
        const errMessage = applyError instanceof Error ? applyError.message : String(applyError);
        this.bus().publish('config:rolled_back', {
          proposalId: approvalId,
          subsystemId: subsystem.id,
          reason: errMessage,
        });
        return {
          status: 'rolled_back',
          approvalId,
          subsystemId: subsystem.id,
          error: errMessage,
          message: 'Subsystem threw an error during configure apply; automatically restored to snapshot.',
        };
      }
      throw applyError;
    }

    if (subsystem.healthcheck) {
      const healthy = await Promise.resolve(subsystem.healthcheck());
      if (!healthy) {
        if (snapshot && subsystem.restore) {
          await Promise.resolve(subsystem.restore(snapshot));
          this.bus().publish('config:rolled_back', {
            proposalId: approvalId,
            subsystemId: subsystem.id,
            reason: 'Canary healthcheck failed after configure apply.',
          });
          return {
            status: 'rolled_back',
            approvalId,
            subsystemId: subsystem.id,
            error: 'HEALTHCHECK_FAILED',
            message: 'Canary healthcheck failed after configure apply; automatically restored to snapshot.',
          };
        }
      }
    }

    this.bus().publish('config:applied', {
      proposalId: approvalId,
      subsystemId: subsystem.id,
      appliedAt: new Date().toISOString(),
      choice: 'allow',
      change,
    });

    return {
      status: 'applied',
      approvalId,
      subsystemId: subsystem.id,
      governancePosture: posture,
      autoApproved: true,
      change,
      result: appliedResult,
      semanticDiff,
      message: `Configuration successfully applied to subsystem "${subsystem.id}" under ${posture} governance posture.`,
    };
  }
}
