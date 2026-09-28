/**
 * Inquiry agent tools as BaseTool implementations (Fase 31, final wiring).
 *
 * These are the concrete tools the agent runtime registers via ToolRegistry.
 * ask_user suspends the turn until the human responds; receipt_audit and
 * capability_update are deterministic governance queries.
 */

import { BaseTool } from '../../../tools/BaseTool.js';
import { InquireDecisionTool } from './InquireDecisionTool.js';
import {
  InteractiveInquiryCoordinator,
  InquiryLeaseBridge,
} from '../../../application/interaction/index.js';
import {
  executeReceiptAudit,
  executeCapabilityUpdate,
} from './GovernanceTools.js';

export interface InquiryAgentToolsOptions {
  coordinator?: InteractiveInquiryCoordinator;
  leaseBridge?: InquiryLeaseBridge;
  subjectId?: string;
  workspaceId?: string;
  autonomyLevel?: string;
  postureCeilingMinutes?: number | null;
}

export class AskUserTool extends BaseTool {
  public readonly name = 'ask_user';
  public readonly description =
    'Ask the operator a structured question with selectable options. The turn pauses until the operator answers.';
  public readonly parameters = {
    type: 'object' as const,
    properties: {
      title: { type: 'string', description: 'Short headline for the inquiry' },
      purpose: {
        type: 'string',
        description: 'Why you are asking',
      },
      questions: {
        type: 'array',
        description:
          'Questions to ask. Each: {id, question, isMultiSelect, options: [{id, label, isRecommended?, toolName?, riskLevel?, suggestedDurationMinutes?}], allowWriteIn, writeInPlaceholder?}',
      },
    },
    required: ['title', 'purpose', 'questions'],
  };

  private readonly tool: InquireDecisionTool;

  constructor(options: InquiryAgentToolsOptions = {}) {
    super();
    this.tool = new InquireDecisionTool({
      coordinator: options.coordinator,
      leaseBridge: options.leaseBridge,
      subjectId: options.subjectId,
      workspaceId: options.workspaceId,
      autonomyLevel: options.autonomyLevel,
      postureCeilingMinutes: options.postureCeilingMinutes,
    });
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const result = await this.tool.execute(args, `run-${Date.now()}`);
    return JSON.stringify(result);
  }
}

export class ReceiptAuditTool extends BaseTool {
  public readonly name = 'receipt_audit';
  public readonly description =
    'Query approval receipts to answer questions about what the agent did. Every answer cites receipt IDs.';
  public readonly parameters = {
    type: 'object' as const,
    properties: {
      since: { type: 'string', description: 'ISO date or "yesterday", "today"' },
      until: { type: 'string', description: 'ISO date or "now"' },
      capabilityId: { type: 'string', description: 'Optional filter by capability' },
      actorId: { type: 'string', description: 'Optional filter by actor' },
    },
    required: ['since', 'until'],
  };

  public async execute(args: Record<string, unknown>): Promise<string> {
    return executeReceiptAudit(args);
  }
}

export class CapabilityUpdateTool extends BaseTool {
  public readonly name = 'capability_update';
  public readonly description =
    'Preview, update, or rollback an installed capability/plugin. Update creates a backup first.';
  public readonly parameters = {
    type: 'object' as const,
    properties: {
      action: { type: 'string', description: 'preview | update | rollback' },
      capabilityId: { type: 'string', description: 'The installed capability id' },
      reason: { type: 'string', description: 'Why the operator wants this change' },
    },
    required: ['action', 'capabilityId'],
  };

  public async execute(args: Record<string, unknown>): Promise<string> {
    return executeCapabilityUpdate(args);
  }
}
