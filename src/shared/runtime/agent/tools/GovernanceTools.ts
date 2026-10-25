/**
 * Agent-facing tools for audit and capability lifecycle.
 *
 * These tools let the LLM query receipts and manage capability updates in
 * conversation — the user asks "what did you do yesterday?", the agent calls
 * receipt_audit; the user says "update the weather plugin", the agent calls
 * capability_update. Deterministic execution, no hallucination.
 */

import { z } from 'zod';
import type { ToolDefinition } from '../../../../domain/providers/domain/ports/ILanguageModelProvider.ts';
import { ReceiptAuditQueryService } from '../../../../domain/governance/infrastructure/audit/ReceiptAuditQueryService.js';
import { CapabilityUpdateService } from '../../../../domain/ecosystem/capability/CapabilityUpdateService.js';

export const RECEIPT_AUDIT_TOOL_NAME = 'receipt_audit';
export const CAPABILITY_UPDATE_TOOL_NAME = 'capability_update';

const ReceiptAuditArgsZod = z.object({
  since: z.string().min(1).describe('ISO date or relative (yesterday, today)'),
  until: z.string().min(1).describe('ISO date or relative (now)'),
  capabilityId: z.string().optional().describe('Filter by capability (e.g. google-mail)'),
  actorId: z.string().optional().describe('Filter by actor'),
  limit: z.number().int().min(1).max(100).optional().describe('Max receipts (default 50)'),
});

const CapabilityUpdateArgsZod = z.object({
  action: z.enum(['preview', 'update', 'rollback']),
  capabilityId: z.string().min(1),
  reason: z.string().optional().describe('Why the operator wants this change'),
});

export function createReceiptAuditToolDefinition(): ToolDefinition {
  return {
    name: RECEIPT_AUDIT_TOOL_NAME,
    description: 'Query approval receipts to answer questions about what the agent did. Every answer cites receipt IDs.',
    category: 'governance',
    dangerLevel: 'info',
    requiresPermission: false,
    parameters: {
      type: 'object',
      properties: {
        since: { type: 'string', description: 'When to start looking (ISO date or "yesterday", "today")' },
        until: { type: 'string', description: 'When to stop looking (ISO date or "now")' },
        capabilityId: { type: 'string', description: 'Optional filter by capability namespace' },
        actorId: { type: 'string', description: 'Optional filter by who triggered the action' },
        limit: { type: 'number', description: 'Max receipts to return (1-100, default 50)' },
      },
      required: ['since', 'until'],
    },
  };
}

export function createCapabilityUpdateToolDefinition(): ToolDefinition {
  return {
    name: CAPABILITY_UPDATE_TOOL_NAME,
    description: 'Preview, update, or rollback an installed capability/plugin. Update creates a backup first (fail-closed).',
    category: 'governance',
    dangerLevel: 'info',
    requiresPermission: false,
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', description: 'preview | update | rollback' },
        capabilityId: { type: 'string', description: 'The installed capability/plugin id' },
        reason: { type: 'string', description: 'Why the operator wants this change' },
      },
      required: ['action', 'capabilityId'],
    },
  };
}

export function executeReceiptAudit(rawArgs: unknown): string {
  const parsed = ReceiptAuditArgsZod.safeParse(rawArgs);
  if (!parsed.success) {
    return JSON.stringify({ error: `Invalid audit query: ${parsed.error.issues.map((i) => i.message).join('; ')}` });
  }
  const service = new ReceiptAuditQueryService();
  const result = service.query(parsed.data);
  return JSON.stringify(result);
}

export function executeCapabilityUpdate(rawArgs: unknown): string {
  const parsed = CapabilityUpdateArgsZod.safeParse(rawArgs);
  if (!parsed.success) {
    const issues = parsed.error.issues as ReadonlyArray<{ message: string }>;
    return JSON.stringify({ error: `Invalid capability update: ${issues.map((i) => i.message).join('; ')}` });
  }
  const service = new CapabilityUpdateService();
  if (parsed.data.action === 'preview') {
    const preview = service.getUpdatePreview(parsed.data.capabilityId);
    return JSON.stringify(preview);
  }
  if (parsed.data.action === 'rollback') {
    const rollback = service.rollback(parsed.data.capabilityId);
    return JSON.stringify(rollback);
  }
  const update = service.update({
    capabilityId: parsed.data.capabilityId,
    reason: parsed.data.reason ?? 'Operator requested update',
  });
  return JSON.stringify(update);
}
