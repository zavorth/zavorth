import type {
  UniversalCommandDescriptor,
  CommandExecutionResult,
  CommandExecutionContext,
} from '../../../../../contracts/commands/UniversalCommandContract.js';
import {
  ResourceBudgetCoordinatorService,
  globalResourceBudgetCoordinator,
  type BatchApprovalResult,
} from '../../../../../application/resources/ResourceBudgetCoordinatorService.js';
import type { RiskBudgetMode } from '../../../../../contracts/risk/RiskBudgetContract.js';
import { getI18nService } from '../../../../../i18n/ZavorthI18nService.js';

export interface ResourceBudgetCommandArgs {
  readonly action?: 'overview' | 'set_mode' | 'grant_lease' | 'batch_approve';
  readonly mode?: RiskBudgetMode;
  readonly toolName?: string;
  readonly durationMinutes?: number;
  readonly reason?: string;
  readonly actions?: readonly { toolName: string; riskLevel?: string }[];
  readonly [key: string]: unknown;
}

export function createResourceBudgetCommandDescriptor(
  coordinator: ResourceBudgetCoordinatorService = globalResourceBudgetCoordinator,
): UniversalCommandDescriptor<ResourceBudgetCommandArgs, unknown> {
  return {
    id: 'governance.resource_budget',
    name: 'Resource Budget & Approval Posture Coordinator',
    description: 'Conversational governance of approval posture, autonomous leases, and open budget dimensions.',
    toolName: 'manage_resource_budget',
    slashAliases: ['/budget', '/risk_budget', '/lease', 'budget', 'risk_budget', 'lease'],
    group: 'general',
    riskLevel: 'safe_mutation',
    requiresApproval: false,
    policyTags: ['governance', 'anti-bureaucracy', 'leases', 'open-budget'],
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          description: 'The governance action: overview (check limits), set_mode (adjust posture), grant_lease (temporary autonomy), batch_approve (approve action group).',
          enum: ['overview', 'set_mode', 'grant_lease', 'batch_approve'],
        },
        mode: {
          type: 'string',
          description: 'Target posture mode when setting mode: observer, operator, or autopilot.',
          enum: ['observer', 'operator', 'autopilot'],
        },
        toolName: {
          type: 'string',
          description: 'Tool name to grant lease for (e.g. bash, write_to_file, or *).',
        },
        durationMinutes: {
          type: 'number',
          description: 'Lease duration in minutes (default 30, max 1440).',
        },
        reason: {
          type: 'string',
          description: 'Reason for the lease or batch approval.',
        },
      },
      required: ['action'],
    },
    execute: async (
      args: ResourceBudgetCommandArgs,
      context?: CommandExecutionContext,
    ): Promise<CommandExecutionResult<unknown>> => {
      const i18n = getI18nService();
      const action = args.action || 'overview';
      const subjectId = String(context?.userId || 'default_user');
      const workspaceId = String(context?.channel || process.cwd());

      if (action === 'set_mode') {
        const targetMode = args.mode || 'operator';
        coordinator.adjustPostureMode(targetMode, args.reason || 'User requested posture change');
        const msg = i18n.t('commands.budget.mode_updated', {
          fallback: `Posture mode updated to "${targetMode}".`,
          vars: { mode: targetMode },
        });
        return {
          success: true,
          message: msg,
          data: { mode: targetMode },
          formattedOutput: `[Posture] Mode updated: ${targetMode}`,
        };
      }

      if (action === 'grant_lease') {
        const toolName = String(args.toolName || '*').trim();
        const durationMinutes = Number(args.durationMinutes) || 30;
        const reason = String(args.reason || 'Conversational lease grant');

        const lease = coordinator.grantConversationalLease({
          subjectId,
          workspaceId,
          toolName,
          durationMinutes,
          reason,
        });

        const msg = i18n.t('commands.budget.lease_granted', {
          fallback: `Granted autonomous lease for "${toolName}" for ${durationMinutes} minutes.`,
          vars: { tool: toolName, minutes: String(durationMinutes) },
        });

        return {
          success: true,
          message: msg,
          data: lease,
          formattedOutput: `[Lease] ID: ${lease.leaseId} | Tool: ${toolName} | Expires: ${lease.expiresAt}`,
          receipts: [`lease_granted:${lease.leaseId}:${Date.now()}`],
        };
      }

      if (action === 'batch_approve') {
        const actions = Array.isArray(args.actions) ? args.actions : [];
        if (actions.length === 0) {
          return {
            success: false,
            message: 'No actions specified for batch approval.',
            error: 'EMPTY_BATCH_ACTIONS',
          };
        }

        const result: BatchApprovalResult = coordinator.batchApprove({
          subjectId,
          workspaceId,
          actions: actions.map((a) => ({
            toolName: a.toolName,
            riskLevel: (a.riskLevel as 'low' | 'medium' | 'high' | undefined) ?? 'low',
          })),
          durationMinutes: Number(args.durationMinutes) || 60,
          reason: args.reason || 'Batch approval from command',
        });

        return {
          success: true,
          message: `Batch approved ${result.approvedActionsCount} actions under batch ID ${result.batchApprovalId}.`,
          data: result,
          formattedOutput: `[Batch Approval] Approved ${result.approvedActionsCount} action(s). Batch ID: ${result.batchApprovalId}`,
          receipts: [result.receiptId],
        };
      }

      // Default: overview
      const overview = coordinator.getUnifiedOverview();
      const lines = [
        `[Posture & Budget Overview]`,
        `Mode: ${overview.mode} (Frozen: ${overview.frozen})`,
        `Day: ${overview.dayKey}`,
        `--- Daily Dimension Usage ---`,
        ...Object.entries(overview.counters).map(
          ([dim, val]) => `• ${dim}: ${val} / ${overview.limits[dim] ?? 'unlimited'}`,
        ),
      ];

      return {
        success: true,
        message: 'Retrieved budget and posture overview.',
        data: overview,
        formattedOutput: lines.join('\n'),
      };
    },
  };
}

export const defaultResourceBudgetCommandDescriptor = createResourceBudgetCommandDescriptor();
