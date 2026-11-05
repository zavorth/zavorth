/**
 * Doctor of the memory plane — the receipt catalog.
 *
 * The receipts of the memory writes live in the runtime state of the memory
 * service: one file per workspace, one record per memory. The catalog reads
 * them and writes back through the service that owns the format, so the
 * doctor never invents a second way of storing provenance.
 */

import fs from 'node:fs';
import path from 'node:path';

import { writeGovernedMemoryProvenance } from '../../application/AgentProvenanceMemoryBridge.js';
import type {
  MemoryReceiptPort,
  MemoryReceiptRecord,
} from '../../application/doctor/MemoryDoctorPorts.js';

type ReceiptState = {
  version: 1;
  records: Record<string, ReceiptRecord>;
};

type ReceiptRecord = {
  memoryId?: string;
  source?: {
    sessionId?: string;
    references?: string[];
  };
  confidence?: number;
};

const SCOPE_REFERENCE_PREFIX = 'scope:';
const SESSION_KIND_REFERENCE_PREFIX = 'session-kind:';

export class MemoryReceiptCatalog implements MemoryReceiptPort {
  constructor(private readonly roots: readonly string[] = [process.cwd()]) {}

  public async findReceipt(input: { memoryId: string }): Promise<MemoryReceiptRecord | null> {
    for (const root of this.roots) {
      const record = this.readRecord(root, input.memoryId);
      if (record) {
        return record;
      }
    }
    return null;
  }

  public async writeReceipt(input: {
    memoryId: string;
    userId: string;
    key: string;
    value: string;
    category: string;
    scopeId: string;
    sessionId?: string | null;
    confidence?: number | null;
  }): Promise<void> {
    const root = this.roots[0] ?? process.cwd();
    const result = writeGovernedMemoryProvenance({
      userId: input.userId,
      key: input.key,
      value: input.value,
      category: input.category,
      scopeId: input.scopeId,
      sessionId: input.sessionId ?? null,
      surface: 'memory-doctor-repair',
      confidence: typeof input.confidence === 'number' ? input.confidence : undefined,
      projectRoot: root,
    });
    if (!result.ok) {
      throw new Error(`the receipt of the memory could not be written: ${result.errorCode ?? 'unknown'}`);
    }
  }

  private readRecord(root: string, memoryId: string): MemoryReceiptRecord | null {
    const directory = path.join(path.resolve(root), 'data', 'runtime', 'memory');
    if (!fs.existsSync(directory)) {
      return null;
    }

    for (const entry of fs.readdirSync(directory)) {
      if (!entry.endsWith('.json')) {
        continue;
      }
      const state = this.readState(path.join(directory, entry));
      const record = state?.records?.[memoryId];
      if (!record) {
        continue;
      }
      const references = Array.isArray(record.source?.references) ? record.source.references : [];
      const scopeReference = references.find((reference) =>
        String(reference).startsWith(SCOPE_REFERENCE_PREFIX),
      );
      const sessionKind = references.find((reference) =>
        String(reference).startsWith(SESSION_KIND_REFERENCE_PREFIX),
      );
      return {
        memoryId,
        scopeId: scopeReference
          ? String(scopeReference).slice(SCOPE_REFERENCE_PREFIX.length)
          : null,
        // Only a real session counts as a session: a write outside a
        // conversation names the actor, and an actor is not a session that
        // could have drifted.
        sessionId:
          sessionKind && String(sessionKind).slice(SESSION_KIND_REFERENCE_PREFIX.length) === 'real'
            ? record.source?.sessionId ?? null
            : null,
        confidence: typeof record.confidence === 'number' ? record.confidence : null,
        references,
      };
    }

    return null;
  }

  private readState(file: string): ReceiptState | null {
    try {
      const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return null;
      }
      const state = parsed as Partial<ReceiptState>;
      if (!state.records || typeof state.records !== 'object') {
        return null;
      }
      return { version: 1, records: state.records };
    } catch {
      return null;
    }
  }
}
