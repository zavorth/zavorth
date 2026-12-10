import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { logger } from '../../logger.js';

export type AcpApprovalStatus = 'pending' | 'approved' | 'denied' | 'reoffered';

export type AcpApprovalRecord = {
  id: string;
  sessionId: string;
  type: string;
  message: string;
  metadata: Record<string, unknown>;
  toolName?: string | null;
  createdAt: string;
  status: AcpApprovalStatus;
  decidedAt?: string;
};

export type AcpApprovalQueueOptions = {
  now?: () => Date;
  /**
   * Durable state file. When set, every mutation is written through and a
   * restarted process rehydrates the exact queue — a crash never loses a
   * pending approval. When null, the queue stays in memory.
   */
  statePath?: string | null;
};

export function defaultAcpApprovalStatePath(): string {
  const base = process.env.ZAVORTH_HOME || os.homedir();
  return path.join(base, '.zavorth', 'acp-approvals.json');
}

export class AcpApprovalQueue {
  private readonly records = new Map<string, AcpApprovalRecord>();
  private readonly now: () => Date;
  private readonly statePath: string | null;
  private sequence = 0;

  constructor(options: AcpApprovalQueueOptions = {}) {
    this.now = options.now || (() => new Date());
    this.statePath = options.statePath === undefined ? null : options.statePath;
    this.load();
  }

  public request(input: {
    sessionId: string;
    type: string;
    message: string;
    metadata: Record<string, unknown>;
    toolName?: string | null;
  }): AcpApprovalRecord {
    this.sequence += 1;
    const id = `approval-${this.now().getTime().toString(36)}-${this.sequence}`;
    const record: AcpApprovalRecord = {
      id,
      sessionId: input.sessionId,
      type: input.type,
      message: input.message,
      metadata: input.metadata,
      toolName: input.toolName ?? null,
      createdAt: this.now().toISOString(),
      status: 'pending',
    };
    this.records.set(id, record);
    this.persist();
    return { ...record };
  }

  public decide(approvalId: string, approved: boolean): AcpApprovalRecord | null {
    const record = this.records.get(approvalId);
    if (!record) return null;
    record.status = approved ? 'approved' : 'denied';
    record.decidedAt = this.now().toISOString();
    this.persist();
    return { ...record };
  }

  public pendingForSession(sessionId: string): AcpApprovalRecord[] {
    return [...this.records.values()].filter(
      (record) =>
        record.sessionId === sessionId &&
        (record.status === 'pending' || record.status === 'reoffered'),
    );
  }

  public markReoffered(approvalId: string): void {
    const record = this.records.get(approvalId);
    if (!record) return;
    record.status = 'reoffered';
    this.persist();
  }

  public byId(approvalId: string): AcpApprovalRecord | null {
    const record = this.records.get(approvalId);
    return record ? { ...record } : null;
  }

  public clearSession(sessionId: string): void {
    let changed = false;
    for (const [id, record] of this.records.entries()) {
      if (record.sessionId === sessionId) {
        this.records.delete(id);
        changed = true;
      }
    }
    if (changed) this.persist();
  }

  private load(): void {
    if (!this.statePath || !fs.existsSync(this.statePath)) {
      return;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.statePath, 'utf-8')) as {
        records?: AcpApprovalRecord[];
        sequence?: number;
      };
      if (Array.isArray(parsed.records)) {
        for (const record of parsed.records) {
          if (record && typeof record.id === 'string') {
            this.records.set(record.id, record);
          }
        }
      }
      if (typeof parsed.sequence === 'number') {
        this.sequence = parsed.sequence;
      }
    } catch (error) { logger.debug('A corrupt state file never blocks the queue: start empty.', error); }
  }

  private persist(): void {
    if (!this.statePath) {
      return;
    }
    try {
      fs.mkdirSync(path.dirname(this.statePath), { recursive: true });
      fs.writeFileSync(
        this.statePath,
        JSON.stringify({ sequence: this.sequence, records: [...this.records.values()] }, null, 2),
        'utf-8',
      );
    } catch (error) { logger.debug('Persistence failure never blocks an approval decision.', error); }
  }
}
