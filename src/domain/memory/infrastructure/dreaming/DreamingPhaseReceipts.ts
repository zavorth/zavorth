/**
 * Dreaming phases (light / deep / REM) last-run receipts (scheduler surface).
 * Preview metadata only — never a durable promote.
 * Isolated module to avoid circular imports with KnowledgeFactsRecall.
 */

import fs from 'node:fs';
import path from 'node:path';
import { logger } from '../../../../logger.js';
import { asErrorLike } from '../../../../utils/errorLike.js';
import { DREAMING_PHASE_NAMES, type DreamingPhaseName } from '../../domain/ports/MnemosDreamingPorts.js';

const DREAM_PHASES_LAST_REL = path.join('data', 'runtime', 'learned-knowledge', 'dream-phases-last.json');

export { DREAMING_PHASE_NAMES, type DreamingPhaseName };

export type DreamingPhaseReceiptEntry = {
  phase: DreamingPhaseName;
  lastRunAt: string;
  status: string;
  candidateCount: number;
  quarantineCount: number;
  actionCount: number;
  mode: 'preview';
};

export type DreamingPhaseReceipts = {
  version: 'dream-phases-last/1';
  mode: 'preview';
  durableMutation: false;
  phases: {
    light: DreamingPhaseReceiptEntry | null;
    deep: DreamingPhaseReceiptEntry | null;
    rem: DreamingPhaseReceiptEntry | null;
  };
};

function isPathInside(child: string, parent: string): boolean {
  const c = path.resolve(child);
  const p = path.resolve(parent);
  if (c === p) return true;
  const prefix = p.endsWith(path.sep) ? p : `${p}${path.sep}`;
  return c.startsWith(prefix);
}

export function dreamingPhaseReceiptsPath(projectRoot: string): string {
  const root = path.resolve(projectRoot);
  const file = path.join(root, DREAM_PHASES_LAST_REL);
  if (!isPathInside(file, root)) {
    throw new Error('dreaming phase receipts path escaped project root');
  }
  return file;
}

function emptyDreamingPhaseReceipts(): DreamingPhaseReceipts {
  return {
    version: 'dream-phases-last/1',
    mode: 'preview',
    durableMutation: false,
    phases: {
      light: null,
      deep: null,
      rem: null,
    },
  };
}

function sanitizePhaseEntry(raw: unknown, expectedPhase: DreamingPhaseName): DreamingPhaseReceiptEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Partial<DreamingPhaseReceiptEntry> & Record<string, unknown>;
  if (record.phase !== undefined && record.phase !== expectedPhase) return null;
  if (typeof record.lastRunAt !== 'string' || record.lastRunAt.length === 0) return null;
  return {
    phase: expectedPhase,
    // Drop free-form fields that could carry untrusted session text.
    lastRunAt: record.lastRunAt.slice(0, 40),
    status: String(record.status || 'unknown').slice(0, 64),
    candidateCount: Math.max(0, Math.floor(Number(record.candidateCount || 0) || 0)),
    quarantineCount: Math.max(0, Math.floor(Number(record.quarantineCount || 0) || 0)),
    actionCount: Math.max(0, Math.floor(Number(record.actionCount || 0) || 0)),
    mode: 'preview',
  };
}

export function readDreamingPhaseReceipts(projectRoot: string): DreamingPhaseReceipts {
  try {
    const file = dreamingPhaseReceiptsPath(projectRoot);
    if (!fs.existsSync(file)) return emptyDreamingPhaseReceipts();
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!raw || typeof raw !== 'object') return emptyDreamingPhaseReceipts();
    const rawRecord = raw as { phases?: unknown };
    const rawPhases = rawRecord.phases && typeof rawRecord.phases === 'object'
      ? (rawRecord.phases as Record<string, unknown>)
      : {};
    return {
      version: 'dream-phases-last/1',
      mode: 'preview',
      durableMutation: false,
      phases: {
        light: sanitizePhaseEntry(rawPhases.light, 'light'),
        deep: sanitizePhaseEntry(rawPhases.deep, 'deep'),
        rem: sanitizePhaseEntry(rawPhases.rem, 'rem'),
      },
    };
  } catch (err) {
    logger.debug(`Failed to read dreaming phase receipts: ${asErrorLike(err).message}`);
    return emptyDreamingPhaseReceipts();
  }
}

export function writeDreamingPhaseReceipt(
  projectRoot: string,
  receipt: Omit<DreamingPhaseReceiptEntry, 'mode'>,
): void {
  try {
    const phase = receipt.phase;
    if (!DREAMING_PHASE_NAMES.includes(phase)) {
      logger.debug(`Failed to write dreaming phase receipt: unknown phase ${String(phase)}`);
      return;
    }
    const file = dreamingPhaseReceiptsPath(projectRoot);
    const current = readDreamingPhaseReceipts(projectRoot);
    const entry: DreamingPhaseReceiptEntry = {
      phase,
      lastRunAt: String(receipt.lastRunAt || new Date().toISOString()).slice(0, 40),
      status: String(receipt.status || 'unknown').slice(0, 64),
      candidateCount: Math.max(0, Math.floor(Number(receipt.candidateCount || 0) || 0)),
      quarantineCount: Math.max(0, Math.floor(Number(receipt.quarantineCount || 0) || 0)),
      actionCount: Math.max(0, Math.floor(Number(receipt.actionCount || 0) || 0)),
      mode: 'preview',
    };
    const phases = { ...current.phases };
    if (phase === 'light') {
      phases.light = entry;
    } else if (phase === 'deep') {
      phases.deep = entry;
    } else {
      phases.rem = entry;
    }
    const body: DreamingPhaseReceipts = {
      version: 'dream-phases-last/1',
      mode: 'preview',
      durableMutation: false,
      phases,
    };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(body, null, 2)}\n`, 'utf8');
  } catch (err) {
    logger.debug(`Failed to write dreaming phase receipt: ${asErrorLike(err).message}`);
  }
}
