/**
 * Voice dictation receipt file storage — the only artifact that outlives a
 * dictation.
 *
 * A receipt is an **event**, not a state: it proves what was consented, which
 * recognizer listened, which language was detected, which project the
 * vocabulary came from and where the text landed. Rewriting the whole file on
 * every dictation would open a window in which a process that dies loses the
 * proof, so the receipts are appended one JSON line at a time.
 *
 * The file lives beside the consent grants, under the runtime data of the
 * machine, and it stays out of version control.
 */

import fs from 'node:fs';
import path from 'node:path';

import { config } from '../../../../../shared/config/index.js';
import type {
  VoiceDictationReceipt,
  VoiceDictationReceiptPort,
} from '../../../../../contracts/voice/VoiceDictationContract.js';

export const VOICE_DICTATION_RECEIPT_STORAGE_VERSION = 'voice-dictation-receipts/v1' as const;

export class VoiceDictationReceiptFileStorage implements VoiceDictationReceiptPort {
  constructor(private readonly filePath: string) {}

  public getFilePath(): string {
    return this.filePath;
  }

  /** Appends one receipt. A single append is one line: the proof survives. */
  public async write(receipt: VoiceDictationReceipt): Promise<void> {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.appendFileSync(this.filePath, `${JSON.stringify(receipt)}\n`, 'utf8');
  }

  /** Reads the receipts, oldest first. A damaged line is skipped, not fatal. */
  public read(limit?: number): VoiceDictationReceipt[] {
    if (!fs.existsSync(this.filePath)) {
      return [];
    }
    let raw: string;
    try {
      raw = fs.readFileSync(this.filePath, 'utf8');
    } catch {
      return [];
    }
    const receipts = raw
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((line) => parseReceipt(line))
      .filter((receipt): receipt is VoiceDictationReceipt => receipt !== null);
    if (limit === undefined || limit <= 0) {
      return receipts;
    }
    return receipts.slice(-limit);
  }

  /** How many receipts the file holds. */
  public count(): number {
    return this.read().length;
  }
}

const parseReceipt = (line: string): VoiceDictationReceipt | null => {
  try {
    const parsed = JSON.parse(line) as Partial<VoiceDictationReceipt>;
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }
    if (typeof parsed.id !== 'string' || parsed.id.length === 0) {
      return null;
    }
    if (typeof parsed.createdAt !== 'string' || parsed.createdAt.length === 0) {
      return null;
    }
    return parsed as VoiceDictationReceipt;
  } catch {
    return null;
  }
};

/** The storage of the receipts, in the runtime data of the machine. */
export function createVoiceDictationReceiptFileStorage(
  projectRoot?: string,
): VoiceDictationReceiptFileStorage {
  const root = path.resolve(projectRoot || config.projectRoot || process.cwd());
  return new VoiceDictationReceiptFileStorage(
    path.join(root, 'data', 'runtime', 'voice', 'receipts.jsonl'),
  );
}
