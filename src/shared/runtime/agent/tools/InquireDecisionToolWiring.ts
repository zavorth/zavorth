/**
 * Inquiry decision tool wiring.
 *
 * Single composition point that wires ask_user, receipt_audit, and
 * capability_update into any agent runtime. Consumed by the native tool
 * loop's catalog builder — one call, three tools, zero runtime-specific code.
 */

import { InquireDecisionTool } from './InquireDecisionTool.js';
import {
  InteractiveInquiryCoordinator,
  InquiryLeaseBridge,
} from '../../../../application/interaction/index.js';
import {
  createReceiptAuditToolDefinition,
  createCapabilityUpdateToolDefinition,
  executeReceiptAudit,
  executeCapabilityUpdate,
  RECEIPT_AUDIT_TOOL_NAME,
  CAPABILITY_UPDATE_TOOL_NAME,
} from './GovernanceTools.js';
import type { ToolDefinition } from '../../../../domain/providers/domain/ports/ILanguageModelProvider.ts';

export interface InquireDecisionWiringOptions {
  coordinator?: InteractiveInquiryCoordinator;
  leaseBridge?: InquiryLeaseBridge;
  subjectId?: string;
  workspaceId?: string;
  autonomyLevel?: string;
  postureCeilingMinutes?: number | null;
}

export type WiredToolHandler = (rawArgs: unknown) => Promise<string> | string;

export type WiredTool = {
  definition: ToolDefinition;
  handler: WiredToolHandler;
};

export function wireInquiryTools(options: InquireDecisionWiringOptions = {}): WiredTool[] {
  const inquireTool = new InquireDecisionTool({
    coordinator: options.coordinator,
    leaseBridge: options.leaseBridge,
    subjectId: options.subjectId,
    workspaceId: options.workspaceId,
    autonomyLevel: options.autonomyLevel,
    postureCeilingMinutes: options.postureCeilingMinutes,
  });

  return [
    {
      definition: inquireTool.definition,
      handler: async (rawArgs: unknown): Promise<string> => {
        const result = await inquireTool.execute(rawArgs, `run-${Date.now()}`);
        return JSON.stringify(result);
      },
    },
    {
      definition: createReceiptAuditToolDefinition(),
      handler: (rawArgs: unknown) => executeReceiptAudit(rawArgs),
    },
    {
      definition: createCapabilityUpdateToolDefinition(),
      handler: (rawArgs: unknown) => executeCapabilityUpdate(rawArgs),
    },
  ];
}

export { InquireDecisionTool, RECEIPT_AUDIT_TOOL_NAME, CAPABILITY_UPDATE_TOOL_NAME };
