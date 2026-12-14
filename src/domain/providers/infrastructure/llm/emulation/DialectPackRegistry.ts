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
 * Pack file format (one object per file, *.json), legacy key-based view:
 * {
 *   "id": "vendor-new-format",
 *   "nameKeys": ["tool_name", "func"],
 *   "argsKeys": ["params"],
 *   "markers": ["\"func\""],
 *   "trusted": false
 * }
 *
 * Manifest DSL (F8): the same files may additionally declare structured
 * `sections` describing delimited tool-call shapes (see ToolDialectSection).
 * Files are validated by validateToolDialectManifest; sections-only
 * manifests are exposed via getManifests() and stay invisible to the legacy
 * getPacks() key-based view (kept for compatibility; the extraction pipeline
 * consumes getManifests()).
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

export type ToolDialectSectionMode =
  | 'name-tag-json-args'
  | 'name-tag-kv-args'
  | 'function-json-body'
  | 'invoke-attr-kv-args'
  | 'json-scan';

export interface ToolDialectSection {
  readonly open: string;
  readonly close: string;
  /** Additional accepted opening spellings (first match in the text wins). */
  readonly openAlternatives?: readonly string[];
  /** Additional accepted closing spellings (earliest after the opening wins). */
  readonly closeAlternatives?: readonly string[];
  readonly mode: ToolDialectSectionMode;
  readonly nameTag?: string;
  readonly argsTag?: string;
  readonly argKeyTag?: string;
  readonly argValueTag?: string;
  readonly valueCoercion?: 'typed' | 'string';
  readonly allowNesting?: boolean;
}

export interface ToolDialectManifest {
  readonly id: string;
  readonly trusted: boolean;
  readonly priority: number;
  /** Fallback tier: only attempted when earlier dialects extracted nothing. */
  readonly gated: boolean;
  readonly markers: readonly string[];
  readonly nameKeys: readonly string[];
  readonly argsKeys: readonly string[];
  readonly sections: readonly ToolDialectSection[];
}

const SECTION_MODES: readonly ToolDialectSectionMode[] = [
  'name-tag-json-args',
  'name-tag-kv-args',
  'function-json-body',
  'invoke-attr-kv-args',
  'json-scan',
];

const DEFAULT_STATE_DIR_SEGMENTS = ['data', 'config', 'tool-dialects'];
const DIR_SCAN_INTERVAL_MS = 1_000;

// Manifest tiers for getManifests() precedence: builtin < learned < config.
type ManifestTier = 'builtin' | 'config' | 'learned';

function manifestTierRank(tier: ManifestTier): number {
  if (tier === 'config') {
    return 2;
  }
  return tier === 'learned' ? 1 : 0;
}

function findProjectRootCwd(): string {
  return process.cwd();
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);
}

function readStringListField(record: Record<string, unknown>, field: string, errors: string[]): string[] {
  const raw = record[field];
  if (raw === undefined) {
    return [];
  }
  if (!Array.isArray(raw)) {
    errors.push(`${field} must be a string array`);
    return [];
  }
  return asStringList(raw);
}

function readSections(record: Record<string, unknown>, errors: string[]): ToolDialectSection[] {
  const raw = record.sections;
  if (raw === undefined) {
    return [];
  }
  if (!Array.isArray(raw)) {
    errors.push('sections must be an array');
    return [];
  }
  const sections: ToolDialectSection[] = [];
  raw.forEach((entry, index) => {
    const section = readSection(entry, index, errors);
    if (section !== null) {
      sections.push(section);
    }
  });
  return sections;
}

function readSection(value: unknown, index: number, errors: string[]): ToolDialectSection | null {
  const label = `section[${index}]`;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    errors.push(`${label}: not an object`);
    return null;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.mode !== 'string' || !(SECTION_MODES as readonly string[]).includes(record.mode)) {
    errors.push(`${label}: unknown mode`);
    return null;
  }
  const mode = record.mode as ToolDialectSectionMode;
  const inlineScan = mode === 'json-scan';

  let failed = false;
  const fail = (message: string): void => {
    errors.push(`${label}: ${message}`);
    failed = true;
  };

  const open = readDelimiter(record.open, inlineScan, 'open', fail);
  const close = readDelimiter(record.close, inlineScan, 'close', fail);
  const nameTag = readSectionTag(record.nameTag, mode === 'name-tag-json-args', 'nameTag', fail);
  const argsTag = readSectionTag(record.argsTag, mode === 'name-tag-json-args', 'argsTag', fail);
  const argKeyTag = readSectionTag(record.argKeyTag, mode === 'name-tag-kv-args', 'argKeyTag', fail);
  const argValueTag = readSectionTag(record.argValueTag, mode === 'name-tag-kv-args', 'argValueTag', fail);

  let valueCoercion: 'typed' | 'string' = 'typed';
  const rawCoercion = record.valueCoercion;
  if (rawCoercion !== undefined) {
    if (rawCoercion !== 'typed' && rawCoercion !== 'string') {
      fail(`valueCoercion must be 'typed' or 'string'`);
    } else {
      valueCoercion = rawCoercion;
    }
  }
  let allowNesting = true;
  const rawNesting = record.allowNesting;
  if (rawNesting !== undefined) {
    if (typeof rawNesting !== 'boolean') {
      fail('allowNesting must be a boolean');
    } else {
      allowNesting = rawNesting;
    }
  }

  if (failed) {
    return null;
  }

  return {
    open,
    close,
    mode,
    ...(nameTag !== undefined ? { nameTag } : {}),
    ...(argsTag !== undefined ? { argsTag } : {}),
    ...(argKeyTag !== undefined ? { argKeyTag } : {}),
    ...(argValueTag !== undefined ? { argValueTag } : {}),
    valueCoercion,
    allowNesting,
  };
}

function readDelimiter(
  value: unknown,
  allowEmpty: boolean,
  field: string,
  fail: (message: string) => void,
): string {
  if (value === undefined) {
    if (allowEmpty) {
      return '';
    }
    fail(`${field} must be a non-empty string`);
    return '';
  }
  if (typeof value !== 'string') {
    fail(allowEmpty ? `${field} must be a string` : `${field} must be a non-empty string`);
    return '';
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 && !allowEmpty) {
    fail(`${field} must be a non-empty string`);
    return '';
  }
  return trimmed;
}

function readSectionTag(
  value: unknown,
  required: boolean,
  field: string,
  fail: (message: string) => void,
): string | undefined {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (trimmed.length > 0) {
    return trimmed;
  }
  if (required) {
    fail(`missing ${field}`);
  }
  return undefined;
}

export function validateToolDialectManifest(
  value: unknown,
): { ok: true; manifest: ToolDialectManifest; errors?: undefined } | { ok: false; errors: readonly string[] } {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ok: false, errors: ['not an object'] };
  }
  const record = value as Record<string, unknown>;
  const errors: string[] = [];

  let id = '';
  if (typeof record.id !== 'string' || record.id.trim().length === 0) {
    errors.push('missing string id');
  } else {
    id = record.id.trim();
  }

  let trusted = false;
  if (record.trusted !== undefined) {
    if (typeof record.trusted !== 'boolean') {
      errors.push('trusted must be a boolean');
    } else {
      trusted = record.trusted;
    }
  }

  let priority = 0;
  if (record.priority !== undefined) {
    if (typeof record.priority !== 'number' || !Number.isFinite(record.priority)) {
      errors.push('priority must be a finite number');
    } else {
      priority = record.priority;
    }
  }

  let gated = false;
  if (record.gated !== undefined) {
    if (typeof record.gated !== 'boolean') {
      errors.push('gated must be a boolean');
    } else {
      gated = record.gated;
    }
  }

  const markers = readStringListField(record, 'markers', errors);
  const nameKeys = readStringListField(record, 'nameKeys', errors);
  const argsKeys = readStringListField(record, 'argsKeys', errors);
  const sections = readSections(record, errors);

  if (nameKeys.length === 0 && sections.length === 0) {
    errors.push('declares neither nameKeys nor sections');
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, manifest: { id, trusted, priority, gated, markers, nameKeys, argsKeys, sections } };
}

export class DialectPackRegistry {
  private static instance: DialectPackRegistry | null = null;

  private readonly packsDir: string | null;
  private readonly learnedDir: string | null;
  private packs: DialectPack[] = [];
  private readonly fileMtimes = new Map<string, number>();
  private readonly loadedManifests = new Map<
    string /* filePath */,
    { manifest: ToolDialectManifest; tier: 'config' | 'learned' }
  >();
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

  public getManifests(): readonly ToolDialectManifest[] {
    this.refreshIfDue();
    const winners = new Map<string, { manifest: ToolDialectManifest; tier: 'config' | 'learned' }>();
    const order: string[] = [];
    for (const entry of this.loadedManifests.values()) {
      const { manifest, tier } = entry;
      if (!winners.has(manifest.id)) {
        order.push(manifest.id);
      }
      const current = winners.get(manifest.id);
      // Higher tier wins; within the same tier the later-loaded file wins.
      if (!current || manifestTierRank(tier) >= manifestTierRank(current.tier)) {
        winners.set(manifest.id, entry);
      }
    }
    const manifests: ToolDialectManifest[] = [];
    for (const id of order) {
      const winner = winners.get(id);
      if (winner) {
        manifests.push(winner.manifest);
      }
    }
    return manifests;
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
      const tier: 'config' | 'learned' = dir === this.packsDir ? 'config' : 'learned';
      let fileNames: string[];
      try {
        fileNames = fs.readdirSync(dir).filter((name) => name.endsWith('.json')).sort();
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
        this.loadPackFile(filePath, fileName, mtimeMs, tier);
      }
    }

    for (const cachedPath of [...this.fileMtimes.keys()]) {
      if (!seen.has(cachedPath)) {
        this.fileMtimes.delete(cachedPath);
        this.loadedManifests.delete(cachedPath);
        const removedId = path.basename(cachedPath, '.json');
        this.packs = this.packs.filter((pack) => pack.id !== removedId);
      }
    }
  }

  private loadPackFile(filePath: string, fileName: string, mtimeMs: number, tier: 'config' | 'learned'): void {
    let raw: string;
    try {
      raw = fs.readFileSync(filePath, 'utf8');
    } catch (err: unknown) {
      logger.warn(`[DialectPackRegistry] Cannot read dialect pack ${filePath}:`, err);
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch {
      logger.warn(`[DialectPackRegistry] Dialect pack ${filePath} is not valid JSON; skipped.`);
      return;
    }

    const result = validateToolDialectManifest(parsed);
    if (!result.ok) {
      logger.warn(`[DialectPackRegistry] Dialect pack ${filePath} invalid: ${result.errors.join('; ')}; skipped.`);
      return;
    }

    this.fileMtimes.set(filePath, mtimeMs);
    this.loadedManifests.set(filePath, { manifest: result.manifest, tier });

    // Legacy pack view: key-based packs only; sections-only manifests stay invisible here.
    if (result.manifest.nameKeys.length === 0) {
      return;
    }
    const next: DialectPack = {
      id: result.manifest.id,
      nameKeys: result.manifest.nameKeys,
      argsKeys: result.manifest.argsKeys,
      markers: result.manifest.markers,
      trusted: result.manifest.trusted,
    };
    this.packs = this.packs.filter((pack) => pack.id !== next.id);
    this.packs.push(next);
  }
}
