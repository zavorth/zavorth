import fs from 'node:fs';
import path from 'node:path';
import { config } from '../../../../shared/config/index.js';
import { logger } from '../../../../logger.js';

/**
 * SandboxProvisioningLedger (P8/S7) — the persistent record of governed
 * sandbox provisioning. Every provisioned sibling box (image + probe receipt
 * + who approved it) and every teardown lands here, so rollback and
 * introspection read ONE truth. Plain JSON on the data volume — the same
 * durability pattern as the approval receipt journal.
 */

export interface SandboxProvisioningReceipt {
  readonly image: string;
  readonly language: string;
  readonly provisionedAt: string;
  readonly probe: { readonly ok: boolean; readonly detail: string };
  readonly decidedBy: string;
}

export interface SandboxProvisioningLedgerStore {
  list(): readonly SandboxProvisioningReceipt[];
  append(receipt: SandboxProvisioningReceipt): void;
  remove(image: string): SandboxProvisioningReceipt | null;
}

export interface SandboxProvisioningLedgerOptions {
  /** Directory of the ledger file (defaults to <projectRoot>/data/sandbox). */
  directory?: string;
  /** Injectable fs seams for tests. */
  exists?: (p: string) => boolean;
  read?: (p: string) => string;
  write?: (p: string, contents: string) => void;
  now?: () => Date;
}

const LEDGER_FILE = 'sandbox-provisioning-ledger.json';

export function parseSandboxProvisioningReceipt(
  value: unknown,
): SandboxProvisioningReceipt | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const image = typeof record['image'] === 'string' ? record['image'].trim() : '';
  const language = typeof record['language'] === 'string' ? record['language'].trim() : '';
  const provisionedAt = typeof record['provisionedAt'] === 'string'
    ? record['provisionedAt']
    : '';
  const decidedBy = typeof record['decidedBy'] === 'string' ? record['decidedBy'].trim() : '';
  const probe = record['probe'];
  if (
    !image
    || !language
    || !provisionedAt
    || !decidedBy
    || typeof probe !== 'object'
    || probe === null
    || Array.isArray(probe)
  ) {
    return null;
  }
  const probeRecord = probe as Record<string, unknown>;
  if (
    typeof probeRecord['ok'] !== 'boolean'
    || typeof probeRecord['detail'] !== 'string'
  ) {
    return null;
  }
  return {
    image,
    language,
    provisionedAt,
    probe: {
      ok: probeRecord['ok'],
      detail: probeRecord['detail'],
    },
    decidedBy,
  };
}

export class SandboxProvisioningLedger implements SandboxProvisioningLedgerStore {
  private readonly filePath: string;
  private readonly existsImpl: (p: string) => boolean;
  private readonly readImpl: (p: string) => string;
  private readonly writeImpl: (p: string, contents: string) => void;

  constructor(options: SandboxProvisioningLedgerOptions = {}) {
    const directory = options.directory
      || path.join(config.projectRoot || process.cwd(), 'data', 'sandbox');
    this.filePath = path.join(directory, LEDGER_FILE);
    this.existsImpl = options.exists ?? fs.existsSync.bind(fs);
    this.readImpl = options.read ?? ((p) => fs.readFileSync(p, 'utf8'));
    this.writeImpl = options.write ?? fs.writeFileSync.bind(fs);
  }

  public list(): readonly SandboxProvisioningReceipt[] {
    try {
      if (!this.existsImpl(this.filePath)) {
        return [];
      }
      const parsed = JSON.parse(this.readImpl(this.filePath)) as unknown;
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new Error('ledger root must be an object');
      }
      const rawReceipts = (parsed as Record<string, unknown>)['receipts'];
      if (!Array.isArray(rawReceipts)) {
        throw new Error('ledger receipts must be an array');
      }
      return rawReceipts.map((rawReceipt) => {
        const receipt = parseSandboxProvisioningReceipt(rawReceipt);
        if (!receipt) {
          throw new Error('ledger contains an invalid provisioning receipt');
        }
        return receipt;
      });
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : String(error);
      logger.error('[SandboxProvisioningLedger] unreadable ledger; refusing to fabricate state.', {
        error: detail,
      });
      throw new Error(`Sandbox provisioning ledger is unreadable: ${detail}`);
    }
  }

  public append(receipt: SandboxProvisioningReceipt): void {
    const receipts = [...this.list().filter((entry) => entry.image !== receipt.image), receipt];
    this.persist(receipts);
  }

  public remove(image: string): SandboxProvisioningReceipt | null {
    const receipts = [...this.list()];
    const index = receipts.findIndex((entry) => entry.image === image);
    if (index === -1) {
      return null;
    }
    const [removed] = receipts.splice(index, 1);
    this.persist(receipts);
    return removed;
  }

  private persist(receipts: readonly SandboxProvisioningReceipt[]): void {
    const payload = `${JSON.stringify({ version: 1, receipts }, null, 2)}\n`;
    try {
      const directory = path.dirname(this.filePath);
      if (!this.existsImpl(directory)) {
        fs.mkdirSync(directory, { recursive: true });
      }
      this.writeImpl(this.filePath, payload);
    } catch (error: unknown) {
      throw new Error(
        `sandbox provisioning ledger is unwritable at "${this.filePath}": ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
