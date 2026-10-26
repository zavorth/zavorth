/**
 * Behavior contracts for the receipt audit query service (F26 restos, item 2).
 *
 * Receipts are written to a real journal file (the effect is real); the
 * service queries with structured filters and every result must cite the
 * receipt that produced it.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { ReceiptAuditQueryService } from '../../../../../src/domain/governance/infrastructure/audit/ReceiptAuditQueryService.js';

function makeJournal(entries: Array<Record<string, unknown>>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-audit-'));
  const journalPath = path.join(dir, 'approval-receipts.jsonl');
  const lines = entries.map((e) => JSON.stringify(e)).join('\n');
  fs.writeFileSync(journalPath, lines, 'utf8');
  return journalPath;
}

const NOW = new Date('2026-09-27T12:00:00.000Z');
const YESTERDAY = new Date('2026-09-26T12:00:00.000Z');

function receipt(overrides: Record<string, unknown>): Record<string, unknown> {
  return {
    receiptId: `receipt-${Math.random().toString(36).slice(2, 8)}`,
    actionName: 'google-mail.readRecent',
    resolvedBy: 'allow',
    resolvedAt: NOW.toISOString(),
    reason: 'User approved batch read',
    actorId: 'operator',
    scope: 'once',
    ...overrides,
  };
}

describe('ReceiptAuditQueryService', () => {
  it('queries receipts by time range with summary', () => {
    const journalPath = makeJournal([
      receipt({ receiptId: 'r1', actionName: 'google-mail.readRecent', resolvedAt: NOW.toISOString() }),
      receipt({ receiptId: 'r2', actionName: 'workspace.write', resolvedBy: 'deny', resolvedAt: NOW.toISOString() }),
      receipt({ receiptId: 'r3', actionName: 'google-mail.send', resolvedAt: '2020-01-01T00:00:00.000Z' }),
    ]);
    const service = new ReceiptAuditQueryService({ journalPath });

    const result = service.query({
      since: '2026-09-26T00:00:00.000Z',
      until: '2026-09-28T00:00:00.000Z',
    });

    expect(result.summary.totalReceipts).toBe(2);
    expect(result.summary.allowed).toBe(1);
    expect(result.summary.denied).toBe(1);
    expect(result.receipts).toHaveLength(2);
    expect(result.receipts.map((r) => r.receiptId)).toContain('r1');
    expect(result.receipts.map((r) => r.receiptId)).not.toContain('r3');
  });

  it('filters by capability id (case-insensitive substring match)', () => {
    const journalPath = makeJournal([
      receipt({ receiptId: 'g1', actionName: 'google-mail.readRecent' }),
      receipt({ receiptId: 'g2', actionName: 'google-mail.send' }),
      receipt({ receiptId: 'w1', actionName: 'workspace.write' }),
    ]);
    const service = new ReceiptAuditQueryService({ journalPath });

    const result = service.query({
      since: '2020-01-01T00:00:00.000Z',
      until: '2030-01-01T00:00:00.000Z',
      capabilityId: 'google-mail',
    });

    expect(result.summary.totalReceipts).toBe(2);
    expect(result.receipts.every((r) => r.actionName.includes('google-mail'))).toBe(true);
  });

  it('filters by actor id', () => {
    const journalPath = makeJournal([
      receipt({ receiptId: 'op1', actorId: 'operator' }),
      receipt({ receiptId: 'ag1', actorId: 'agent' }),
    ]);
    const service = new ReceiptAuditQueryService({ journalPath });

    const result = service.query({
      since: '2020-01-01T00:00:00.000Z',
      until: '2030-01-01T00:00:00.000Z',
      actorId: 'operator',
    });

    expect(result.summary.totalReceipts).toBe(1);
    expect(result.receipts[0].receiptId).toBe('op1');
  });

  it('respects the limit (default 50, hard cap 500)', () => {
    const entries = Array.from({ length: 80 }, (_, i) =>
      receipt({ receiptId: `r${i}`, resolvedAt: NOW.toISOString() }),
    );
    const journalPath = makeJournal(entries);
    const service = new ReceiptAuditQueryService({ journalPath });

    const result = service.query({
      since: '2020-01-01T00:00:00.000Z',
      until: '2030-01-01T00:00:00.000Z',
    });

    expect(result.receipts.length).toBeLessThanOrEqual(50);
    expect(result.summary.totalReceipts).toBe(result.receipts.length);
  });

  it('returns empty when journal file does not exist', () => {
    const service = new ReceiptAuditQueryService({
      journalPath: path.join(os.tmpdir(), `nonexistent-${Date.now()}`, 'receipts.jsonl'),
    });

    const result = service.query({
      since: '2020-01-01T00:00:00.000Z',
      until: '2030-01-01T00:00:00.000Z',
    });

    expect(result.summary.totalReceipts).toBe(0);
    expect(result.receipts).toHaveLength(0);
  });

  it('throws typed error on invalid query', () => {
    const service = new ReceiptAuditQueryService({ journalPath: '/dev/null' });
    expect(() =>
      service.query({ since: '' }),
    ).toThrow('Invalid audit query');
  });

  it('parses relative date expressions (yesterday) with injected clock', () => {
    const yesterdayIso = YESTERDAY.toISOString();
    const journalPath = makeJournal([
      receipt({ receiptId: 'r-yesterday', resolvedAt: yesterdayIso }),
      receipt({ receiptId: 'r-old', resolvedAt: '2020-01-01T00:00:00.000Z' }),
    ]);
    const service = new ReceiptAuditQueryService({
      journalPath,
      now: () => new Date('2026-09-27T12:00:00.000Z'),
    });

    const result = service.query({
      since: 'yesterday',
      until: 'now',
    });

    expect(result.receipts.map((r) => r.receiptId)).toContain('r-yesterday');
    expect(result.receipts.map((r) => r.receiptId)).not.toContain('r-old');
  });

  it('filters by providerId (substring match on actionName)', () => {
    const journalPath = makeJournal([
      receipt({ receiptId: 'p1', actionName: 'google-mail.readRecent' }),
      receipt({ receiptId: 'p2', actionName: 'workspace.writeFiles' }),
    ]);
    const service = new ReceiptAuditQueryService({ journalPath });

    const result = service.query({
      since: '2020-01-01T00:00:00.000Z',
      until: '2030-01-01T00:00:00.000Z',
      providerId: 'google-mail',
    });

    expect(result.summary.totalReceipts).toBe(1);
    expect(result.receipts[0].receiptId).toBe('p1');
  });

  it('respects custom limit', () => {
    const entries = Array.from({ length: 30 }, (_, i) =>
      receipt({ receiptId: `r${i}`, resolvedAt: NOW.toISOString() }),
    );
    const journalPath = makeJournal(entries);
    const service = new ReceiptAuditQueryService({ journalPath });

    const result = service.query({
      since: '2020-01-01T00:00:00.000Z',
      until: '2030-01-01T00:00:00.000Z',
      limit: 5,
    });

    expect(result.receipts).toHaveLength(5);
  });

  it('returns empty when capabilityId does not match anything', () => {
    const journalPath = makeJournal([
      receipt({ receiptId: 'x1', actionName: 'google-mail.readRecent' }),
    ]);
    const service = new ReceiptAuditQueryService({ journalPath });

    const result = service.query({
      since: '2020-01-01T00:00:00.000Z',
      until: '2030-01-01T00:00:00.000Z',
      capabilityId: 'nonexistent-capability',
    });

    expect(result.summary.totalReceipts).toBe(0);
    expect(result.receipts).toHaveLength(0);
  });

  it('skips malformed JSON lines without crashing', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-audit-'));
    const journalPath = path.join(dir, 'receipts.jsonl');
    fs.writeFileSync(journalPath, [
      JSON.stringify(receipt({ receiptId: 'good1', resolvedAt: NOW.toISOString() })),
      '{invalid json',
      JSON.stringify(receipt({ receiptId: 'good2', resolvedAt: NOW.toISOString() })),
    ].join('\n'), 'utf8');
    const service = new ReceiptAuditQueryService({ journalPath });

    const result = service.query({
      since: '2020-01-01T00:00:00.000Z',
      until: '2030-01-01T00:00:00.000Z',
    });

    expect(result.summary.totalReceipts).toBe(2);
    expect(result.receipts.map((r) => r.receiptId)).toContain('good1');
    expect(result.receipts.map((r) => r.receiptId)).toContain('good2');
  });
});
