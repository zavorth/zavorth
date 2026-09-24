import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../providers/ILlmProvider.js';
import type {
  SelfConfigSensitivity,
  SelfConfigSubsystem,
} from '../contracts/selfconfig/SelfConfigSubsystemContract.js';
import type { SubsystemRegistry } from '../services/selfconfig/SubsystemRegistry.js';
import {
  defaultOrderedApprovalQueueService,
  OrderedApprovalQueueService,
} from '../application/governance/OrderedApprovalQueueService.js';
import type { ApprovalPostureRiskLevel } from '../domain/governance/posture/ApprovalPostureContract.js';
import { ConfigSensitivityGate } from '../config/configSensitivity.js';

type SystemConfigChannel = 'conversation' | 'cli' | 'dashboard' | 'api' | 'system';

type SystemConfigToolRuntime = {
  registry: SubsystemRegistry;
  approvalQueue?: OrderedApprovalQueueService;
  sessionId?: string;
  gate?: ConfigSensitivityGate;
  channel?: SystemConfigChannel;
};

type ProposalRecord = {
  readonly subsystemId: string;
  readonly change: Record<string, unknown>;
  applied: boolean;
};

function mapSensitivityToRisk(sensitivity: SelfConfigSensitivity): ApprovalPostureRiskLevel {
  if (sensitivity === 'critical') return 'critical';
  if (sensitivity === 'sensitive') return 'high';
  return 'medium';
}

export class SystemConfigTool extends BaseTool {
  public readonly name = 'system_config';
  public readonly description =
    'Lists, reads, and proposes configuration changes for any registered subsystem (providers, model routes, vision, and future subsystems).';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['list', 'get', 'propose', 'status', 'apply'],
        description:
          'list shows registered subsystems; get returns current state and the change schema of one subsystem; propose submits a validated change for approval; status reports the decision of a proposal; apply executes an approved proposal.',
      },
      subsystemId: {
        type: 'string',
        description: 'Subsystem identifier. Required for get and propose. Use action=list to discover ids.',
      },
      change: {
        type: 'object',
        description:
          'Change payload for action=propose, shaped per the subsystem changeSchema returned by action=get.',
      },
      approvalId: {
        type: 'string',
        description: 'Proposal id returned by action=propose. Required for status and apply.',
      },
    },
    required: ['action'],
  };

  private readonly proposals = new Map<string, ProposalRecord>();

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
      return JSON.stringify(this.handleApply(args), null, 2);
    }

    throw new Error(
      'Action is invalid. Use "list", "get", "propose", "status" or "apply".',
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
      return {
        status: 'invalid',
        subsystemId: subsystem.id,
        errors: validation.errors,
        message: 'Proposal failed validation; nothing was enqueued.',
      };
    }

    const item = this.queue().enqueue({
      sessionId: this.sessionId(),
      actionName: `system_config:${subsystem.id}`,
      summary: `${subsystem.id}: ${JSON.stringify(change)}`,
      riskLevel: mapSensitivityToRisk(subsystem.sensitivity),
      diffText: JSON.stringify(change),
    });
    this.proposals.set(item.approvalId, {
      subsystemId: subsystem.id,
      change,
      applied: false,
    });

    const autoApproved = item.status === 'auto_approved';
    return {
      status: item.status,
      approvalId: item.approvalId,
      subsystemId: subsystem.id,
      actionName: item.actionName,
      next: autoApproved
        ? 'Approved by an active standing grant; run action=apply with this approvalId.'
        : 'Poll with action=status; after the operator decides, run action=apply with this approvalId.',
    };
  }

  private handleStatus(args: Record<string, unknown>): Record<string, unknown> {
    const approvalId = this.requireApprovalId(args);
    this.requireProposal(approvalId);

    const receipt = this.queue().getReceipt(approvalId);
    if (receipt) {
      return {
        status: 'decided',
        approvalId,
        decision: receipt.status,
        choice: receipt.choice,
        resolvedBy: receipt.resolvedBy,
        resolvedAt: receipt.resolvedAt,
        reason: receipt.reason ?? null,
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
        message: 'Waiting for an operator decision.',
      };
    }

    throw new Error(
      `Approval "${approvalId}" is no longer pending and has no receipt; it may have expired. Re-run action=propose.`,
    );
  }

  private handleApply(args: Record<string, unknown>): Record<string, unknown> {
    const approvalId = this.requireApprovalId(args);
    const proposal = this.requireProposal(approvalId);

    if (proposal.applied) {
      throw new Error(`Proposal "${approvalId}" was already applied.`);
    }

    const receipt = this.queue().getReceipt(approvalId);
    if (!receipt) {
      throw new Error(
        `Approval "${approvalId}" is still pending; the operator must decide it before apply.`,
      );
    }
    if (receipt.status === 'denied') {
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
        errors: validation.errors,
        message: 'Configuration changed since the proposal was created; re-run action=propose.',
      };
    }

    const result = subsystem.apply(proposal.change);
    proposal.applied = true;
    return {
      status: 'success',
      approvalId,
      subsystemId: proposal.subsystemId,
      receipt: {
        choice: receipt.choice,
        status: receipt.status,
        resolvedBy: receipt.resolvedBy,
        resolvedAt: receipt.resolvedAt,
      },
      result,
    };
  }

  private queue(): OrderedApprovalQueueService {
    return this.runtime.approvalQueue || defaultOrderedApprovalQueueService;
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

  private requireApprovalId(args: Record<string, unknown>): string {
    const approvalId = String(args.approvalId || '').trim();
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
}
