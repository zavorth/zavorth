/**
 * Local, privacy-preserving dialect learning.
 *
 * When a model repeatedly tries to invoke tools in a format the extractor
 * does not know, this service records ONLY the structural signature of the
 * attempted call (which JSON keys carry the name/arguments) ÔÇö never the
 * argument values, the surrounding text, or any user content. Once a
 * signature crosses the promotion threshold, it is written as a learned
 * dialect pack into the learned-packs directory; the DialectPackRegistry
 * hot-loads it, so the extractor understands the new dialect from then on
 * without a code change or release.
 *
 * Everything stays on disk next to the runtime state; nothing is transmitted
 * anywhere. Federation across machines is deliberately out of scope here:
 * learned packs are plain JSON files the user can inspect, share, or delete.
 */

import fs from 'fs';
import path from 'path';
import crypto from 'node:crypto';
import { logger } from '../../../../../logger.js';

export interface DialectObservationInput {
  readonly providerName: string;
  readonly modelName: string | null;
  readonly rawText: string;
}

export interface DialectLearningStats {
  readonly observedSignatures: number;
  readonly promotedSignatures: number;
  readonly observationsTotal: number;
}

type LearningEntry = {
  /** e.g. 'name=tool_name;args=parameters' ÔÇö keys only, never values. */
  signature: string;
  count: number;
  firstSeenAt: number;
  lastSeenAt: number;
  promoted: boolean;
};

type PersistedLearningState = Record<string, LearningEntry>;

const DEFAULT_PROMOTION_THRESHOLD = 3;
const MAX_SCAN_CHARS = 4_000;
const NAME_KEY_HINT = /tool|name|function|func|action|call/i;
const IDENT_SHAPED = /^[a-zA-Z_][a-zA-Z0-9_.-]{0,59}$/;

function findProjectRootCwd(): string {
  const cwd = process.cwd();
  return fs.existsSync(path.join(cwd, 'data')) ? cwd : path.resolve(cwd);
}

function extractBalancedJsonObjects(text: string): string[] {
  const objects: string[] = [];
  let i = 0;
  while (i < text.length) {
    const start = text.indexOf('{', i);
    if (start < 0) break;
    let depth = 0;
    let inString = false;
    let escaped = false;
    let end = -1;
    for (let j = start; j < text.length; j += 1) {
      const char = text[j];
      if (escaped) { escaped = false; continue; }
      if (char === '\\' && inString) { escaped = true; continue; }
      if (char === '"') { inString = !inString; continue; }
      if (inString) continue;
      if (char === '{') depth += 1;
      else if (char === '}') {
        depth -= 1;
        if (depth === 0) { end = j; break; }
      }
    }
    if (end < 0) break;
    objects.push(text.slice(start, end + 1));
    i = end + 1;
  }
  return objects;
}

/**
 * Extracts the key-shape signature of the first object that looks like a
 * tool invocation. A name-carrying key is preferably one whose own name
 * hints a tool call ('tool', 'name', 'function', ...); when none matches ÔÇö
 * dialects are by definition unknown and may use any language and key ÔÇö
 * fall back to the first string value that is identifier-shaped plus an
 * object/array args key. Returns null when no candidate shape exists.
 * Values are never read into the signature.
 */
export function extractDialectSignature(rawText: string): { nameKey: string; argsKey: string | null } | null {
  const window = rawText.slice(0, MAX_SCAN_CHARS);
  for (const candidate of extractBalancedJsonObjects(window)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(candidate);
    } catch {
      continue;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
    const record = parsed as Record<string, unknown>;
    const stringEntries = Object.entries(record).filter(
      ([, value]) => typeof value === 'string' && value.trim().length > 0,
    );

    let nameKeyEntry = stringEntries.find(([key]) => NAME_KEY_HINT.test(key));
    if (!nameKeyEntry) {
      nameKeyEntry = stringEntries.find(([, value]) => IDENT_SHAPED.test(value as string));
    }
    if (!nameKeyEntry) continue;

    const argsEntry = Object.entries(record).find(
      ([key, value]) => key !== nameKeyEntry![0]
        && value !== null
        && typeof value === 'object',
    );
    return { nameKey: nameKeyEntry[0], argsKey: argsEntry ? argsEntry[0] : null };
  }
  return null;
}

export class DialectLearningService {
  private static instance: DialectLearningService | null = null;

  private readonly stateFilePath: string | null;
  private readonly learnedDir: string | null;
  private readonly promotionThreshold: number;
  private readonly entries = new Map<string, LearningEntry>();
  private loaded = false;
  private observationsTotal = 0;

  private constructor(runtime: { stateFilePath?: string | null; learnedDir?: string | null; promotionThreshold?: number } = {}) {
    this.promotionThreshold = Math.max(1, runtime.promotionThreshold
      ?? Number(process.env.ZAVORTH_DIALECT_LEARNING_THRESHOLD || DEFAULT_PROMOTION_THRESHOLD));
    if (runtime.stateFilePath === null) {
      this.stateFilePath = null;
    } else {
      this.stateFilePath = runtime.stateFilePath
        || path.join(findProjectRootCwd(), 'data', 'runtime', 'tool-dialect-learning.json');
    }
    if (runtime.learnedDir === null) {
      this.learnedDir = null;
    } else {
      this.learnedDir = runtime.learnedDir
        || (process.env.ZAVORTH_TOOL_DIALECTS_LEARNED_DIR?.trim()
          ? path.resolve(process.env.ZAVORTH_TOOL_DIALECTS_LEARNED_DIR)
          : path.join(findProjectRootCwd(), 'data', 'runtime', 'tool-dialects-learned'));
    }
  }

  public static getInstance(runtime?: { stateFilePath?: string | null; learnedDir?: string | null; promotionThreshold?: number }): DialectLearningService {
    if (!DialectLearningService.instance) {
      DialectLearningService.instance = new DialectLearningService(runtime);
    }
    return DialectLearningService.instance;
  }

  public static resetForTests(): void {
    DialectLearningService.instance = null;
  }

  private signatureKey(sig: { nameKey: string; argsKey: string | null }): string {
    return `name=${sig.nameKey.toLowerCase()};args=${(sig.argsKey || '(none)').toLowerCase()}`;
  }

  /**
   * Records an attempted-but-unrecognized tool invocation. Derives the key
   * shape, updates the counter, and promotes to a learned pack once the
   * signature crosses the threshold. Returns the promoted pack id on the
   * promotion observation, otherwise null.
   */
  public recordObservation(input: DialectObservationInput): string | null {
    this.ensureLoaded();
    const signature = extractDialectSignature(input.rawText);
    if (!signature) {
      return null;
    }
    const key = this.signatureKey(signature);
    const now = Date.now();
    const existing = this.entries.get(key);
    const next: LearningEntry = existing
      ? { ...existing, count: existing.count + 1, lastSeenAt: now }
      : { signature: key, count: 1, firstSeenAt: now, lastSeenAt: now, promoted: false };
    this.entries.set(key, next);
    this.observationsTotal += 1;
    this.persist();

    if (!next.promoted && next.count >= this.promotionThreshold) {
      const packId = this.promote(signature);
      if (packId) {
        this.entries.set(key, { ...next, promoted: true });
        this.persist();
        return packId;
      }
    }
    return null;
  }

  private promote(signature: { nameKey: string; argsKey: string | null }): string | null {
    if (!this.learnedDir) {
      return null;
    }
    const hash = crypto.createHash('sha256').update(this.signatureKey(signature)).digest('hex').slice(0, 12);
    const packId = `learned-${hash}`;
    const pack = {
      id: packId,
      nameKeys: [signature.nameKey],
      argsKeys: signature.argsKey ? [signature.argsKey] : [],
      trusted: false,
      learned: true,
      promotedAt: new Date().toISOString(),
    };
    try {
      fs.mkdirSync(this.learnedDir, { recursive: true });
      fs.writeFileSync(path.join(this.learnedDir, `${packId}.json`), JSON.stringify(pack, null, 2), 'utf8');
      logger.info(`[DialectLearningService] Promoted learned dialect pack ${packId} (${this.signatureKey(signature)})`);
      return packId;
    } catch (err: unknown) {
      logger.warn('[DialectLearningService] Failed to write learned dialect pack:', err);
      return null;
    }
  }

  public getStats(): DialectLearningStats {
    this.ensureLoaded();
    let promoted = 0;
    for (const entry of this.entries.values()) {
      if (entry.promoted) promoted += 1;
    }
    return {
      observedSignatures: this.entries.size,
      promotedSignatures: promoted,
      observationsTotal: this.observationsTotal,
    };
  }

  private ensureLoaded(): void {
    if (this.loaded) return;
    this.loaded = true;
    if (!this.stateFilePath || !fs.existsSync(this.stateFilePath)) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.stateFilePath, 'utf8')) as PersistedLearningState;
      for (const [key, entry] of Object.entries(parsed)) {
        if (entry && typeof entry.count === 'number') {
          this.entries.set(key, {
            signature: entry.signature,
            count: entry.count,
            firstSeenAt: entry.firstSeenAt || Date.now(),
            lastSeenAt: entry.lastSeenAt || Date.now(),
            promoted: entry.promoted === true,
          });
        }
      }
    } catch (err: unknown) {
      logger.warn('[DialectLearningService] Corrupt learning state ignored; starting fresh.', err);
    }
  }

  private persist(): void {
    if (!this.stateFilePath) return;
    try {
      const payload: PersistedLearningState = {};
      for (const [key, entry] of this.entries.entries()) {
        payload[key] = entry;
      }
      fs.mkdirSync(path.dirname(this.stateFilePath), { recursive: true });
      const temp = `${this.stateFilePath}.tmp`;
      fs.writeFileSync(temp, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(temp, this.stateFilePath);
    } catch (err: unknown) {
      logger.warn('[DialectLearningService] Failed to persist learning state:', err);
    }
  }
}
