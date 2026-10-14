import fs from 'node:fs';
import path from 'node:path';
import type { ApprovalReceipt } from '../../../../contracts/approval/UnifiedApprovalContract.js';
import { logger } from '../../../../logger.js';

export class ApprovalReceiptJournal {
  private readonly filePath: string;

  public constructor(options: { readonly directory: string } | string) {
    const dir = typeof options === 'string' ? options : options.directory;
    this.filePath = path.join(dir, 'receipts.jsonl');
  }

  public append(receipt: ApprovalReceipt): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.appendFileSync(this.filePath, `${JSON.stringify(receipt)}\n`, 'utf8');
    } catch (error: unknown) {
      logger.warn('[ApprovalReceiptJournal] Failed to persist approval receipt:', error);
    }
  }

  public path(): string {
    return this.filePath;
  }
}
