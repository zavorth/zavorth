/**
 * OrgCommandTool — Zavorth BaseTool wrapper for /org operations.
 *
 * Exposes all /org slash commands as a single meta-tool (`org_command`)
 * that LLMs can call via function calling. This makes /org operations
 * visible and automatically callable by agents.
 *
 * Integrates with OrganizationChartService, BudgetService, and
 * ApprovalWorkflowService (no duplication).
 */

import * as path from 'node:path';
import { z } from 'zod';
import { BaseTool } from '../../../tools/BaseTool.js';
import type { ToolDefinition } from '../../../../providers/domain/ports/ILanguageModelProvider.js';
import type { TrustedToolExecutionContext } from '../../../tool-runtime/types/IZavorthTool.js';
import { homeDirectory } from '@zavorth/config/processEnvironment.js';
import { OrganizationChartService } from './OrganizationChartService.js';
import type { OrganizationChartServiceOptions } from '../../contracts/OrganizationChartService.js';
import { BudgetService } from './BudgetService.js';
import type { BudgetServiceOptions } from '../../contracts/BudgetService.js';
import { ApprovalWorkflowService } from './ApprovalWorkflowService.js';
import type { ApprovalWorkflowServiceOptions } from '../../contracts/ApprovalWorkflowService.js';
import {
  executeOrgFunctionCall,
  type OrgFunctionCall,
} from './OrgFunctionExecutor.js';

const defaultStorageRoot = (() => {
  try {
    return path.resolve(homeDirectory() ?? '', '.zavorth');
  } catch {
    return path.resolve('.zavorth');
  }
})();

/**
 * Zod schema for the org_command meta-tool.
 * The LLM selects a function name and passes arguments.
 */
const OrgCommandSchema = z.object({
  function: z.enum([
    'org_create',
    'org_add',
    'org_approve',
    'org_deny',
    'org_budget',
    'org_chart',
    'org_members',
    'org_status',
    'org_help',
  ]).describe('The /org subcommand to execute'),
  arguments: z.record(z.string(), z.unknown()).describe('Function arguments'),
});

/**
 * Zod schema for tool output.
 */
const OrgCommandOutputSchema = z.object({
  success: z.boolean(),
  message: z.string(),
  data: z.unknown().optional(),
  error: z.string().optional(),
});

export class OrgCommandTool extends BaseTool {
  readonly name = 'org_command';
  readonly description = 'Organization management: create orgs, assign sparks to roles, manage approvals, set budgets, view charts/members/status. Use this for all /org operations.';
  readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      function: {
        type: 'string',
        enum: [
          'org_create',
          'org_add',
          'org_approve',
          'org_deny',
          'org_budget',
          'org_chart',
          'org_members',
          'org_status',
          'org_help',
        ],
        description: 'The /org subcommand to execute',
      },
      arguments: {
        type: 'object',
        description: 'Function arguments',
        additionalProperties: true,
      },
    },
    required: ['function', 'arguments'],
    additionalProperties: false,
  };
  readonly metadata?: ToolDefinition['metadata'] = undefined;

  private orgService: OrganizationChartService;
  private budgetService: BudgetService;
  private approvalService: ApprovalWorkflowService;

  constructor(options: {
    storageRoot?: string;
    sparkRegistry?: OrganizationChartServiceOptions['sparkRegistry'];
    budgetGrantKernel?: BudgetServiceOptions['grantKernel'];
    approvalHarness?: ApprovalWorkflowServiceOptions['approvalHarness'];
  } = {}) {
    super();
    const storageRoot = options.storageRoot ?? path.join(defaultStorageRoot, 'organization');
    this.orgService = new OrganizationChartService({
      storageRoot: path.join(storageRoot, 'organizations'),
      sparkRegistry: options.sparkRegistry,
    });
    this.budgetService = new BudgetService({
      storageRoot: path.join(storageRoot, 'budgets'),
      grantKernel: options.budgetGrantKernel,
    });
    this.approvalService = new ApprovalWorkflowService({
      storageRoot: path.join(storageRoot, 'approvals'),
      approvalHarness: options.approvalHarness,
    });
  }

  async execute(
    params: Record<string, unknown>,
    context?: Record<string, unknown> | TrustedToolExecutionContext,
  ): Promise<string> {
    const parsed = OrgCommandSchema.safeParse(params);
    if (!parsed.success) {
      return JSON.stringify({
        success: false,
        message: `Invalid org_command parameters: ${parsed.error.message}`,
        error: 'VALIDATION_ERROR',
      });
    }

    const { function: fnName, arguments: fnArgs } = parsed.data;

    const call: OrgFunctionCall = {
      name: fnName,
      arguments: fnArgs,
    };

    const result = await executeOrgFunctionCall(call, {
      storageRoot: path.join(defaultStorageRoot, 'organization'),
      orgService: this.orgService,
      budgetService: this.budgetService,
      approvalService: this.approvalService,
      approverSparkId: 'llm-agent',
    });

    return JSON.stringify({
      success: result.success,
      message: result.message,
      data: result.data ?? undefined,
      error: result.error ?? undefined,
    });
  }
}

/**
 * Factory function for creating OrgCommandTool instances.
 * Register with the ToolRegistry to make /org operations visible to LLMs.
 */
export function createOrgCommandTool(options?: {
  storageRoot?: string;
  sparkRegistry?: OrganizationChartServiceOptions['sparkRegistry'];
  budgetGrantKernel?: BudgetServiceOptions['grantKernel'];
  approvalHarness?: ApprovalWorkflowServiceOptions['approvalHarness'];
}): OrgCommandTool {
  return new OrgCommandTool(options);
}