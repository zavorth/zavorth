/**
 * Receipt audit query contract.
 *
 * Structured queries over the receipt stores with receipt-grounded answers.
 * Every fact in the response cites the receipt that produced it — the LLM
 * can translate the user's natural-language question into this query shape,
 * but the answer is deterministic and always traceable.
 */

import { CONTRACTS } from '../registry.js';
import { z } from 'zod';

export const RECEIPT_AUDIT_CONTRACT_VERSION = CONTRACTS.RECEIPT_AUDIT;

export const ReceiptAuditQueryZod = z.object({
  /** ISO date or relative expression parsed by the caller (agent). */
  since: z.string().min(1),
  until: z.string().min(1),
  /** Filter by capability namespace (e.g. 'google-mail', 'workspace'). */
  capabilityId: z.string().optional(),
  /** Filter by provider id. */
  providerId: z.string().optional(),
  /** Filter by actor (who triggered the action). */
  actorId: z.string().optional(),
  /** Maximum receipts to return. Default 50, hard cap 500. */
  limit: z.number().int().min(1).max(500).optional(),
});

export type ReceiptAuditQuery = z.infer<typeof ReceiptAuditQueryZod>;

export type ReceiptAuditEntry = {
  receiptId: string;
  actionName: string;
  resolvedBy: string;
  resolvedAt: string;
  reason: string | null;
  actorId: string | null;
  scope: string | null;
};

export type ReceiptAuditSummary = {
  totalReceipts: number;
  allowed: number;
  denied: number;
  uniqueActions: number;
  uniqueActors: number;
  timeRange: { since: string; until: string };
};

export type ReceiptAuditResult = {
  contractVersion: typeof RECEIPT_AUDIT_CONTRACT_VERSION;
  query: ReceiptAuditQuery;
  summary: ReceiptAuditSummary;
  receipts: ReceiptAuditEntry[];
};
