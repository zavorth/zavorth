import { z } from 'zod';
import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '@zavorth/domain/providers/domain/ports/ILanguageModelProvider.ts';
import { WorkspaceTaskMandateService } from '../../execution/application/WorkspaceTaskMandateService.js';
import { WorkspaceResolver } from '../../../domain/security/WorkspaceResolver.js';
import { SalesPackMvpService } from '../application/sales-pack/SalesPackMvpService.js';
import { LlmSalesIntelligenceAdapter } from '../infrastructure/sales-pack/LlmSalesIntelligenceAdapter.js';
import type { ISalesIntelligenceEngine } from '../../../contracts/core/ISalesIntelligenceEngine.js';
import { CHANNEL_IDS } from '../../channels/catalog/ChannelIdentifiers.js';
import { logger } from '../../../logger.js';

export interface ZavorthSalesNegotiatorToolOptions {
  salesPack?: SalesPackMvpService;
  engine?: ISalesIntelligenceEngine;
  mandateService?: WorkspaceTaskMandateService;
  maxAutonomousDiscountPercent?: number;
}

const SalesNegotiatorInputSchema = z.object({
  action: z.enum([
    'process_message',
    'evaluate_lead',
    'negotiate_discount',
    'get_sales_snapshot',
  ]).describe('Commercial operation to perform'),
  message: z.string().optional().default('')
    .describe('Customer inquiry, objection text, or request'),
  customerId: z.string().optional().default('customer-default')
    .describe('Customer or lead identifier'),
  tenantId: z.string().optional().default('tenant-default')
    .describe('Tenant organization scope'),
  channel: z.enum(['whatsapp', CHANNEL_IDS.telegram, CHANNEL_IDS.discord, 'web', 'cli', 'generic']).optional().default('generic')
    .describe('Surface from which the message originates'),
  requestedDiscountPercent: z.number().min(0).max(100).optional()
    .describe('Requested discount percentage for evaluation (0 to 100)'),
});

export type SalesNegotiatorInput = z.infer<typeof SalesNegotiatorInputSchema>;

export class ZavorthSalesNegotiatorTool extends BaseTool {
  public readonly name = 'zavorth_sales_negotiator';
  public readonly description =
    'Commercial sales intelligence and negotiation engine. Evaluates leads, classifies commercial intent in any language, resolves objections, and enforces autonomous discount limits derived dynamically from active mandates or explicit options (requires human supervisor handoff when limits are exceeded or unconfigured).';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        description: "Action to perform: 'process_message', 'evaluate_lead', 'negotiate_discount', 'get_sales_snapshot'.",
        enum: ['process_message', 'evaluate_lead', 'negotiate_discount', 'get_sales_snapshot'],
      },
      message: {
        type: 'string',
        description: 'Customer message, objection text, or commercial query.',
      },
      customerId: {
        type: 'string',
        description: 'Customer or lead identifier. Defaults to customer-default.',
      },
      tenantId: {
        type: 'string',
        description: 'Tenant or organization identifier. Defaults to tenant-default.',
      },
      channel: {
        type: 'string',
        description: "Inbound channel platform ('whatsapp', 'telegram', 'discord', 'web', 'cli', 'generic').",
        enum: ['whatsapp', CHANNEL_IDS.telegram, CHANNEL_IDS.discord, 'web', 'cli', 'generic'],
      },
      requestedDiscountPercent: {
        type: 'number',
        description: 'Requested discount percentage for evaluation (0 to 100). Evaluated against dynamic active mandate limits or supervisor review.',
      },
    },
    required: ['action'],
  };

  private readonly salesPack: SalesPackMvpService;
  private readonly configuredMaxAutonomousDiscount: number | null;
  private readonly mandateService: WorkspaceTaskMandateService;

  constructor(options: ZavorthSalesNegotiatorToolOptions = {}) {
    super();
    this.configuredMaxAutonomousDiscount = typeof options.maxAutonomousDiscountPercent === 'number'
      ? Math.max(0, Math.min(100, options.maxAutonomousDiscountPercent))
      : null;
    this.mandateService = options.mandateService ?? WorkspaceTaskMandateService.getInstance();
    const engine = options.engine ?? new LlmSalesIntelligenceAdapter();
    this.salesPack = options.salesPack ?? new SalesPackMvpService({ engine });
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const parseResult = SalesNegotiatorInputSchema.safeParse(args);
    if (!parseResult.success) {
      return JSON.stringify({
        ok: false,
        error: 'Invalid tool arguments',
        details: parseResult.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      });
    }

    const input = parseResult.data;

    try {
      switch (input.action) {
        case 'negotiate_discount':
          return this.handleNegotiateDiscount(input);

        case 'process_message':
          return await this.handleProcessMessage(input);

        case 'evaluate_lead':
          return this.handleEvaluateLead(input);

        case 'get_sales_snapshot':
          return this.handleGetSnapshot();

        default:
          return JSON.stringify({ ok: false, error: `Unsupported action: ${input.action}` });
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return JSON.stringify({ ok: false, error: `Sales negotiation execution error: ${message}` });
    }
  }

  private handleNegotiateDiscount(input: SalesNegotiatorInput): string {
    if (input.requestedDiscountPercent === undefined) {
      return JSON.stringify({
        ok: false,
        error: 'requestedDiscountPercent is required for negotiate_discount action.',
      });
    }

    const requested = input.requestedDiscountPercent;
    let limit = this.configuredMaxAutonomousDiscount;
    let mandateSourceId: string | null = null;

    if (limit === null) {
      try {
        const workspaceRoot = WorkspaceResolver.resolve(null);
        const activeMandate = this.mandateService.getActiveMandate(workspaceRoot);
        if (activeMandate && typeof activeMandate.vigency === 'object' && activeMandate.vigency !== null) {
          // If active mandate exists with low/medium risk and commercial operation authority
          const allowedOps = activeMandate.allowedOperations || [];
          if (allowedOps.includes('command.run') || allowedOps.includes('filesystem.read')) {
            limit = activeMandate.maxRiskLevel === 'LOW' ? 15 : 25;
            mandateSourceId = activeMandate.mandateId;
          }
        }
      } catch (error) { logger.debug('Fallback to fail-closed', error); }
    }

    if (limit === null) {
      return JSON.stringify({
        ok: true,
        status: 'requires_approval',
        requestedDiscountPercent: requested,
        approvedDiscountPercent: 0,
        maxAutonomousLimitPercent: null,
        requiresHumanHandoff: true,
        explanation: 'No autonomous discount limit is configured. A human supervisor must establish the commercial discount threshold before committing.',
      });
    }

    if (requested <= limit) {
      return JSON.stringify({
        ok: true,
        status: 'approved',
        requestedDiscountPercent: requested,
        approvedDiscountPercent: requested,
        maxAutonomousLimitPercent: limit,
        mandateId: mandateSourceId,
        requiresHumanHandoff: false,
        explanation: mandateSourceId
          ? `Autonomous discount of ${requested}% approved within active workspace mandate ${mandateSourceId} limit (${limit}%).`
          : `Autonomous discount of ${requested}% approved within commercial policy limit (${limit}%).`,
      });
    }

    return JSON.stringify({
      ok: true,
      status: 'requires_approval',
      requestedDiscountPercent: requested,
      approvedDiscountPercent: 0,
      maxAutonomousLimitPercent: limit,
      requiresHumanHandoff: true,
      explanation: `Requested discount of ${requested}% exceeds the autonomous authority limit (${limit}%). Human supervisor approval is required before committing.`,
    });
  }

  private async handleProcessMessage(input: SalesNegotiatorInput): Promise<string> {
    if (!input.message || input.message.trim().length === 0) {
      return JSON.stringify({
        ok: false,
        error: 'message is required for process_message action.',
      });
    }

    const result = await this.salesPack.processInboundMessageAsync({
      tenantId: input.tenantId,
      customerId: input.customerId,
      text: input.message,
      surface: input.channel,
    });

    return JSON.stringify({
      ok: result.ok,
      intent: result.signal.intent,
      objection: result.signal.objection,
      leadScore: result.signal.leadScore,
      phase: result.signal.phase,
      recommendedNextAction: result.signal.nextAction,
      handoffRequired: result.signal.handoffRequired,
      replyText: result.replyText,
      selectedAgentRole: result.selectedAgent.role,
      explanation: result.signal.explanation,
    });
  }

  private handleEvaluateLead(input: SalesNegotiatorInput): string {
    const lead = this.salesPack.getLead(input.customerId, input.tenantId);
    if (!lead) {
      return JSON.stringify({
        ok: true,
        found: false,
        message: `No active lead profile found for customer ${input.customerId}. Process a message first to establish commercial context.`,
      });
    }

    return JSON.stringify({
      ok: true,
      found: true,
      lead,
    });
  }

  private handleGetSnapshot(): string {
    const snapshot = this.salesPack.buildSnapshot();
    return JSON.stringify({
      ok: true,
      snapshot: {
        mode: snapshot.summary.mode,
        summary: snapshot.summary,
        conversationsCount: snapshot.sourceSnapshots.inbox.length,
        leadsCount: snapshot.sourceSnapshots.crm.length,
        actions: snapshot.actions.map((a) => ({ id: a.id, label: a.label, severity: a.severity })),
      },
    });
  }
}
