/**
 * Bridge: when durable memory is written for a user, also record governed provenance memory.
 */

import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';
import type { AgentMemoryRecord, AgentMemoryWriteInput } from '../../../contracts/runtime/AgentRuntimeGovernanceContract.js';
import { AgentProvenanceMemoryService } from './AgentProvenanceMemoryService.js';

export type GovernedMemoryProvenanceResult = {
  ok: boolean;
  record?: AgentMemoryRecord;
  errorCode?: string;
  repairQueued?: boolean;
};

type ProvenanceRepairQueueEntry = {
  queuedAt: string;
  errorCode: string;
  record: AgentMemoryWriteInput;
};

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function workspaceIdFromRoot(root = process.cwd()): string {
  const digest = sha256Hex(path.resolve(root)).slice(0, 16);
  return `workspace-${digest}`;
}

/**
 * The identity of the receipt of one memory.
 *
 * The scope belongs to the identity: the same key written in two scopes is
 * two facts, and each one owns its receipt. Without the scope in the id, the
 * receipt of the last write would overwrite the receipt of the other scope
 * and the provenance of the first fact would be lost.
 */
export function memoryReceiptId(userId: string, key: string, scopeId: string): string {
  return sha256Hex(`${userId}::${key}::${scopeId}`).slice(0, 32);
}

function repairQueueFile(root: string): string {
  return path.join(path.resolve(root), 'data', 'runtime', 'memory', 'provenance-repair.jsonl');
}

export function writeGovernedMemoryProvenance(input: {
  userId: string;
  key: string;
  value: string;
  category?: string;
  sessionId?: string | null;
  surface?: string | null;
  eventId?: string | null;
  confidence?: number;
  projectRoot?: string;
  /** The scope the memory belongs to. A receipt without a scope proves nothing. */
  scopeId?: string | null;
}): GovernedMemoryProvenanceResult {
  const userId = String(input.userId || '').trim();
  const key = String(input.key || '').trim();
  const value = String(input.value || '').trim();
  if (!userId || !key || !value) {
    return { ok: false, errorCode: 'EMPTY_INPUT', repairQueued: false };
  }

  const root = path.resolve(input.projectRoot || process.cwd());
  const service = new AgentProvenanceMemoryService({ workspaceRoot: root });
  const eventId = String(input.eventId || `mem-${Date.now()}`).slice(0, 64);
  const contentHash = sha256Hex(`${key}::${value}`);
  const userHash = sha256Hex(userId).slice(0, 16);
  const sessionRaw = String(input.sessionId || input.surface || userId);
  const sessionHash = `session-${sha256Hex(sessionRaw).slice(0, 16)}`;
  const scopeId = String(input.scopeId || '').trim();
  // A write outside a conversation has no session: the receipt then names the
  // actor, not a session. The marker tells the doctor which of the two it is,
  // so a synthetic session never looks like a session that drifted.
  const sessionKind = input.sessionId ? 'real' : 'synthetic';

  const writePayload: AgentMemoryWriteInput = {
    workspaceId: workspaceIdFromRoot(root),
    memoryId: memoryReceiptId(userId, key, scopeId),
    kind: input.category === 'preference' ? 'preference' : 'fact',
    text: `memory-content-sha256:${contentHash}`,
    confidence: typeof input.confidence === 'number' ? input.confidence : 0.55,
    source: {
      runtimeId: 'zavorth-memory-service',
      sessionId: sessionHash,
      eventIds: [eventId],
      references: [
        `user-sha256:${userHash}`,
        `category:${String(input.category || 'general')}`,
        `surface:${String(input.surface || 'memory')}`,
        `session-kind:${sessionKind}`,
        ...(scopeId ? [`scope:${scopeId}`] : []),
      ],
    },
    expiresAt: null,
  };

  try {
    const record = service.write(writePayload);
    return { ok: true, record };
  } catch (error: unknown) {
    const errorCode = String((error as NodeJS.ErrnoException)?.code || 'WRITE_FAILED');
    try {
      const queuePath = repairQueueFile(root);
      fs.mkdirSync(path.dirname(queuePath), { recursive: true });
      const entry: ProvenanceRepairQueueEntry = {
        queuedAt: new Date().toISOString(),
        errorCode,
        record: writePayload,
      };
      fs.appendFileSync(queuePath, `${JSON.stringify(entry)}\n`, { encoding: 'utf8', mode: 0o600 });
      return { ok: false, errorCode, repairQueued: true };
    } catch {
      return { ok: false, errorCode, repairQueued: false };
    }
  }
}

export function retryGovernedMemoryProvenanceRepairs(
  projectRoot = process.cwd(),
): { attempted: number; repaired: number; remaining: number } {
  const root = path.resolve(projectRoot);
  const queuePath = repairQueueFile(root);
  if (!fs.existsSync(queuePath)) {
    return { attempted: 0, repaired: 0, remaining: 0 };
  }

  const expectedWorkspaceId = workspaceIdFromRoot(root);
  const service = new AgentProvenanceMemoryService({ workspaceRoot: root });
  const lines = fs.readFileSync(queuePath, 'utf8')
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);

  let attempted = 0;
  let repaired = 0;
  const remainingEntries: string[] = [];

  for (const line of lines) {
    let parsed: ProvenanceRepairQueueEntry | null = null;
    try {
      parsed = JSON.parse(line) as ProvenanceRepairQueueEntry;
    } catch {
      continue;
    }
    if (!parsed?.record || parsed.record.workspaceId !== expectedWorkspaceId) {
      continue;
    }
    attempted += 1;
    try {
      service.write(parsed.record);
      repaired += 1;
    } catch {
      remainingEntries.push(JSON.stringify(parsed));
    }
  }

  if (remainingEntries.length === 0) {
    fs.rmSync(queuePath, { force: true });
  } else {
    fs.writeFileSync(queuePath, `${remainingEntries.join('\n')}\n`, { encoding: 'utf8', mode: 0o600 });
  }

  return {
    attempted,
    repaired,
    remaining: remainingEntries.length,
  };
}
