import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ApprovalReceiptJournal } from '../../../../../src/domain/governance/infrastructure/approvals/ApprovalReceiptJournal.js';
import type { ApprovalReceipt } from '../../../../../src/contracts/approval/UnifiedApprovalContract.js';

function makeReceipt(approvalId: string): ApprovalReceipt {
  return {
    receiptId: `receipt-${approvalId}`,
    approvalId,
    target: 'config:llm-routes:set',
    choice: 'allow',
    scope: 'session',
    resolvedBy: 'operator:test',
    resolvedAt: new Date().toISOString(),
  };
}

describe('ApprovalReceiptJournal', () => {
  let tmp: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-receipt-journal-'));
  });

  it('appends receipts as durable JSONL lines under .zavorth/approvals', () => {
    const journal = new ApprovalReceiptJournal({ directory: path.join(tmp, 'approvals') });

    journal.append(makeReceipt('appr-1'));
    journal.append(makeReceipt('appr-2'));
    journal.append(makeReceipt('appr-3'));

    const lines = fs
      .readFileSync(journal.path(), 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as ApprovalReceipt);

    expect(lines).toHaveLength(3);
    expect(lines.map((l) => l.approvalId)).toEqual(['appr-1', 'appr-2', 'appr-3']);
    expect(lines[0].choice).toBe('allow');
    expect(lines[0].scope).toBe('session');
  });

  it('isolated failure to persist never throws back into the decision flow', () => {
    const journal = new ApprovalReceiptJournal({
      directory: path.join(tmp, 'approvals', 'nested', 'deep'),
    });

    expect(() => journal.append(makeReceipt('appr-x'))).not.toThrow();
  });
});
