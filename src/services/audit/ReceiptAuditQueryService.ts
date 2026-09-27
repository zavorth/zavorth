/**
 * Receipt audit query service (F26 restos, item 2).
 *
 * Queries the ApprovalReceiptJournal (the canonical receipt store) with
 * structured filters. Every result entry carries the receipt's own fields —
 * nothing is synthesized or hallucinated. The caller (agent or CLI) translates
 * natural-language questions into the structured ReceiptAuditQuery; this
 * service is the deterministic execution engine.
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  RECEIPT_AUDIT_CONTRACT_VERSION,
  ReceiptAuditQueryZod,
  type ReceiptAuditQuery,
  type ReceiptAuditResult,
  type ReceiptAuditEntry,
  type ReceiptAuditSummary,
} from '../../contracts/audit/ReceiptAuditContract.js';

export interface ReceiptAuditDeps {
  /** Override the receipt journal file path (tests). Default: ZAVORTH_HOME/.zavorth/approval-receipts.jsonl */
  journalPath?: string;
  now?: () => Date;
}

type RawReceipt = {
  receiptId?: unknown;
  actionName?: unknown;
  resolvedBy?: unknown;
  resolvedAt?: unknown;
  reason?: unknown;
  actorId?: unknown;
  scope?: unknown;
  choice?: unknown;
};

function defaultJournalPath(): string {
  const home = process.env.ZAVORTH_HOME || os.homedir();
  return path.join(home, '.zavorth', 'approval-receipts.jsonl');
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

export class ReceiptAuditQueryService {
  private readonly journalPath: string;
  private readonly now: () => Date;

  constructor(deps: ReceiptAuditDeps = {}) {
    this.journalPath = deps.journalPath ?? defaultJournalPath();
    this.now = deps.now ?? (() => new Date());
  }

  public query(rawQuery: unknown): ReceiptAuditResult {
    const parsed = ReceiptAuditQueryZod.safeParse(rawQuery);
    if (!parsed.success) {
      throw new Error(
        `Invalid audit query: ${parsed.error.issues
          .map((issue: { path: ReadonlyArray<string | number | symbol>; message: string }) =>
            `${String(issue.path.join('.'))}: ${issue.message}`)
          .join('; ')}`,
      );
    }
    const query = parsed.data;
    const sinceMs = this.parseDate(query.since);
    const untilMs = this.parseDate(query.until);
    const limit = query.limit ?? 50;

    const receipts = this.readReceipts(sinceMs, untilMs, query, limit);

    const allowed = receipts.filter((r) => r.resolvedBy === 'allow' || r.resolvedBy === 'approved').length;
    const denied = receipts.filter((r) => r.resolvedBy === 'deny' || r.resolvedBy === 'denied').length;
    const uniqueActions = new Set(receipts.map((r) => r.actionName)).size;
    const uniqueActors = new Set(receipts.filter((r) => r.actorId).map((r) => r.actorId)).size;

    const summary: ReceiptAuditSummary = {
      totalReceipts: receipts.length,
      allowed,
      denied,
      uniqueActions,
      uniqueActors,
      timeRange: { since: query.since, until: query.until },
    };

    return {
      contractVersion: RECEIPT_AUDIT_CONTRACT_VERSION,
      query,
      summary,
      receipts,
    };
  }

  private parseDate(input: string): number {
    const direct = Date.parse(input);
    if (!Number.isNaN(direct)) {
      return direct;
    }
    const relative = input.trim().toLowerCase();
    const now = this.now().getTime();
    if (relative === 'yesterday') {
      const d = new Date(now);
      d.setDate(d.getDate() - 1);
      d.setHours(0, 0, 0, 0);
      return d.getTime();
    }
    if (relative === 'today') {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      return d.getTime();
    }
    if (relative === 'now') {
      return now;
    }
    throw new Error(`Cannot parse date "${input}"`);
  }

  private readReceipts(
    sinceMs: number,
    untilMs: number,
    query: ReceiptAuditQuery,
    limit: number,
  ): ReceiptAuditEntry[] {
    if (!fs.existsSync(this.journalPath)) {
      return [];
    }
    const raw = fs.readFileSync(this.journalPath, 'utf8');
    const lines = raw.split('\n').filter((line) => line.trim().length > 0);
    const entries: ReceiptAuditEntry[] = [];

    for (const line of lines) {
      if (entries.length >= limit) {
        break;
      }
      let receipt: RawReceipt;
      try {
        receipt = JSON.parse(line) as RawReceipt;
      } catch {
        continue;
      }

      const resolvedAtMs = asString(receipt.resolvedAt) ? Date.parse(asString(receipt.resolvedAt)!) : NaN;
      if (Number.isNaN(resolvedAtMs) || resolvedAtMs < sinceMs || resolvedAtMs > untilMs) {
        continue;
      }

      const actionName = asString(receipt.actionName) ?? '(unknown)';
      if (query.capabilityId && !actionName.toLowerCase().includes(query.capabilityId.toLowerCase())) {
        continue;
      }
      if (query.providerId) {
        const provider = asString(receipt.actionName) ?? '';
        if (!provider.toLowerCase().includes(query.providerId.toLowerCase())) {
          continue;
        }
      }
      const actorId = asString(receipt.actorId);
      if (query.actorId && actorId !== query.actorId) {
        continue;
      }

      entries.push({
        receiptId: asString(receipt.receiptId) ?? '(no-id)',
        actionName,
        resolvedBy: asString(receipt.resolvedBy) ?? asString(receipt.choice) ?? '(unknown)',
        resolvedAt: asString(receipt.resolvedAt) ?? '',
        reason: asString(receipt.reason),
        actorId,
        scope: asString(receipt.scope),
      });
    }

    return entries;
  }
}
