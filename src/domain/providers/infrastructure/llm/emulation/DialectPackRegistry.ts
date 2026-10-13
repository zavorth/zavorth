/**
 * User-editable tool-call dialect packs.
 *
 * New model output formats are taught to the extractor by dropping a JSON
 * pack in the dialect directory instead of shipping a code release. Packs
 * are hot-loaded (mtime tracked), and extraction keys contributed by packs
 * are never automatically trusted: a pack-declared name key still requires
 * grounding against the offered tools of the turn unless the pack is
 * explicitly marked trusted.
 *
 * Pack file format (one object per file, *.json):
 * {
 *   "id": "vendor-new-format",
 *   "nameKeys": ["tool_name", "func"],
 *   "argsKeys": ["params"],
 *   "markers": ["\"func\""],
 *   "trusted": false
 * }
 */

import fs from 'fs';
import path from 'path';
import { logger } from '../../../../../logger.js';

export interface DialectPack {
  readonly id: string;
  readonly nameKeys: readonly string[];
  readonly argsKeys: readonly string[];
  readonly markers: readonly string[];
  readonly trusted: boolean;
}

type PackFile = {
  id?: unknown;
  nameKeys?: unknown;
  argsKeys?: unknown;
  markers?: unknown;
  trusted?: unknown;
};

const DEFAULT_STATE_DIR_SEGMENTS = ['data', 'config', 'tool-dialects'];
const DIR_SCAN_INTERVAL_MS = 1_000;

function findProjectRootCwd(): string {
  return process.cwd();
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);
}

export class DialectPackRegistry {
  private static instance: DialectPackRegistry | null = null;

  private readonly packsDir: string | null;
  private readonly learnedDir: string | null;
  private packs: DialectPack[] = [];
  private readonly fileMtimes = new Map<string, number>();
  private lastDirScanAtMs = 0;

  private constructor(runtime: { packsDir?: string | null; learnedDir?: string | null } = {}) {
    if (runtime.packsDir === null) {
      this.packsDir = null;
    } else if (runtime.packsDir) {
      this.packsDir = path.resolve(runtime.packsDir);
    } else {
      const envDir = process.env.ZAVORTH_TOOL_DIALECTS_DIR?.trim();
      this.packsDir = envDir
        ? path.resolve(envDir)
        : path.join(findProjectRootCwd(), ...DEFAULT_STATE_DIR_SEGMENTS);
    }
    if (runtime.learnedDir === null) {
      this.learnedDir = null;
    } else if (runtime.learnedDir) {
      this.learnedDir = path.resolve(runtime.learnedDir);
    } else {
      const envLearned = process.env.ZAVORTH_TOOL_DIALECTS_LEARNED_DIR?.trim();
      this.learnedDir = envLearned
        ? path.resolve(envLearned)
        : path.join(findProjectRootCwd(), 'data', 'runtime', 'tool-dialects-learned');
    }
  }

  public static getInstance(runtime?: { packsDir?: string | null; learnedDir?: string | null }): DialectPackRegistry {
    if (!DialectPackRegistry.instance) {
      DialectPackRegistry.instance = new DialectPackRegistry(runtime);
    }
    return DialectPackRegistry.instance;
  }

  public static resetForTests(): void {
    DialectPackRegistry.instance = null;
  }

  public getPacks(): readonly DialectPack[] {
    this.refreshIfDue();
    return this.packs;
  }

  private refreshIfDue(): void {
    const dirs = [this.packsDir, this.learnedDir].filter((dir): dir is string => Boolean(dir));
    if (dirs.length === 0) {
      return;
    }
    const now = Date.now();
    if (now - this.lastDirScanAtMs < DIR_SCAN_INTERVAL_MS) {
      return;
    }
    this.lastDirScanAtMs = now;

    const seen = new Set<string>();
    for (const dir of dirs) {
      let fileNames: string[];
      try {
        fileNames = fs.readdirSync(dir).filter((name) => name.endsWith('.json'));
      } catch {
        continue;
      }
      for (const fileName of fileNames) {
        const filePath = path.join(dir, fileName);
        seen.add(filePath);
        let mtimeMs: number;
        try {
          mtimeMs = fs.statSync(filePath).mtimeMs;
        } catch {
          continue;
        }
        if (this.fileMtimes.get(filePath) === mtimeMs) {
          continue;
        }
        this.loadPackFile(filePath, fileName, mtimeMs);
      }
    }

    for (const cachedPath of [...this.fileMtimes.keys()]) {
      if (!seen.has(cachedPath)) {
        this.fileMtimes.delete(cachedPath);
        const removedId = path.basename(cachedPath, '.json');
        this.packs = this.packs.filter((pack) => pack.id !== removedId);
      }
    }
  }

  private loadPackFile(filePath: string, fileName: string, mtimeMs: number): void {
    let raw: string;
    try {
      raw = fs.readFileSync(filePath, 'utf8');
    } catch (err: unknown) {
      logger.warn(`[DialectPackRegistry] Cannot read dialect pack ${filePath}:`, err);
      return;
    }

    let parsed: PackFile;
    try {
      parsed = JSON.parse(raw) as PackFile;
    } catch {
      logger.warn(`[DialectPackRegistry] Dialect pack ${filePath} is not valid JSON; skipped.`);
      return;
    }

    if (typeof parsed.id !== 'string' || parsed.id.trim().length === 0) {
      logger.warn(`[DialectPackRegistry] Dialect pack ${filePath} misses a string id; skipped.`);
      return;
    }

    const nameKeys = asStringList(parsed.nameKeys);
    const argsKeys = asStringList(parsed.argsKeys);
    if (nameKeys.length === 0) {
      logger.warn(`[DialectPackRegistry] Dialect pack ${filePath} declares no nameKeys; skipped.`);
      return;
    }

    this.fileMtimes.set(filePath, mtimeMs);
    const next: DialectPack = {
      id: parsed.id.trim(),
      nameKeys,
      argsKeys,
      markers: asStringList(parsed.markers),
      trusted: parsed.trusted === true,
    };
    this.packs = this.packs.filter((pack) => pack.id !== next.id);
    this.packs.push(next);
  }
}
