/**
 * ModeRepository — persistence port for custom modes (PLAN §17).
 *
 * Built-ins live in code; custom modes live as versioned records on disk.
 * Every record carries a checksum so hand-edited files are detected, and an
 * invalid spec never breaks the boot — it loads as disabled (§17.5).
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ModeErrorCode, ModeSpecError, type ModeSpec } from './ModeSpec.js';
import { parseModeSpec } from './ModeSpecValidator.js';
// Unsubscribe lives in ModeEventBus — one shared handle type, no duplicate.
import type { Unsubscribe } from './ModeEventBus.js';

export interface ModeRecord {
  readonly id: string;
  readonly version: number;
  readonly schemaVersion: string;
  readonly status: ModeSpec['status'];
  readonly spec: ModeSpec;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly checksum: string;
}

export type ModeRepositoryChange =
  | { readonly kind: 'saved'; readonly record: ModeRecord }
  | { readonly kind: 'deleted'; readonly id: string };

export interface ModeRepository {
  list(): Promise<ModeRecord[]>;
  get(id: string, version?: number): Promise<ModeRecord | undefined>;
  save(record: ModeRecord): Promise<ModeRecord>;
  delete(id: string): Promise<void>;
  watch(handler: (change: ModeRepositoryChange) => void): Unsubscribe;
}

export function specChecksum(spec: ModeSpec): string {
  const canonical = JSON.stringify(spec, Object.keys(spec).sort());
  return `sha256:${createHash('sha256').update(canonical).digest('hex')}`;
}

export function buildModeRecord(
  spec: ModeSpec,
  createdBy: string,
  now: string = new Date().toISOString(),
): ModeRecord {
  return {
    id: spec.id,
    version: spec.version,
    schemaVersion: spec.schemaVersion,
    status: spec.status,
    spec,
    createdBy,
    createdAt: now,
    updatedAt: now,
    checksum: specChecksum(spec),
  };
}

interface ModeFile {
  readonly id: string;
  readonly records: Record<string, ModeRecord>;
}

/**
 * JSON-file repository (§17.2 v1): one file per mode, all versions inside,
 * checksums verified on read. The directory is injected so tests and hosts
 * choose the location (~/.zavorth/modes or .zavorth/modes).
 */
export class JsonFileModeRepository implements ModeRepository {
  private readonly watchers = new Set<(change: ModeRepositoryChange) => void>();
  private readonly problems: string[] = [];

  constructor(private readonly directory: string) {}

  /** Files that failed checksum/spec verification, for boot diagnostics. */
  loadProblems(): readonly string[] {
    return this.problems;
  }

  async list(): Promise<ModeRecord[]> {
    const out: ModeRecord[] = [];
    for (const file of this.modeFiles()) {
      const parsed = this.loadFile(file);
      if (!parsed) continue;
      out.push(...Object.values(parsed.records));
    }
    return out.sort((a, b) => a.id.localeCompare(b.id) || a.version - b.version);
  }

  async get(id: string, version?: number): Promise<ModeRecord | undefined> {
    const parsed = this.loadFile(this.fileFor(id));
    if (!parsed) return undefined;
    if (version !== undefined) return parsed.records[String(version)];
    const versions = Object.values(parsed.records).sort((a, b) => b.version - a.version);
    return versions[0];
  }

  async save(record: ModeRecord): Promise<ModeRecord> {
    fs.mkdirSync(this.directory, { recursive: true });
    const file = this.fileFor(record.id);
    const parsed = this.loadFile(file) ?? { id: record.id, records: {} };
    const stamped: ModeRecord = { ...record, checksum: specChecksum(record.spec) };
    parsed.records[String(stamped.version)] = stamped;
    fs.writeFileSync(file, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
    this.notify({ kind: 'saved', record: stamped });
    return stamped;
  }

  async delete(id: string): Promise<void> {
    const file = this.fileFor(id);
    if (fs.existsSync(file)) {
      fs.rmSync(file);
      this.notify({ kind: 'deleted', id });
    }
  }

  watch(handler: (change: ModeRepositoryChange) => void): Unsubscribe {
    this.watchers.add(handler);
    return () => this.watchers.delete(handler);
  }

  private notify(change: ModeRepositoryChange): void {
    for (const watcher of this.watchers) watcher(change);
  }

  private modeFiles(): string[] {
    if (!fs.existsSync(this.directory)) return [];
    return fs
      .readdirSync(this.directory)
      .filter((name) => name.endsWith('.json'))
      .map((name) => path.join(this.directory, name));
  }

  private fileFor(id: string): string {
    const safe = id.replace(/[^a-z0-9-]/gi, '_');
    return path.join(this.directory, `${safe}.json`);
  }

  /**
   * Fail-closed file load (§17.5): a checksum mismatch or an invalid spec
   * disables the whole file for this boot and records why — it never breaks
   * the registry, and it never silently trusts tampered bytes.
   */
  private loadFile(file: string): ModeFile | undefined {
    if (!fs.existsSync(file)) return undefined;
    let raw: string;
    try {
      raw = fs.readFileSync(file, 'utf8');
    } catch {
      this.problems.push(`${file}: unreadable`);
      return undefined;
    }
    let parsed: ModeFile;
    try {
      parsed = JSON.parse(raw) as ModeFile;
    } catch {
      this.problems.push(`${file}: invalid JSON`);
      return undefined;
    }
    if (!parsed.id || typeof parsed.records !== 'object') {
      this.problems.push(`${file}: not a mode file`);
      return undefined;
    }
    for (const record of Object.values(parsed.records)) {
      if (record.checksum !== specChecksum(record.spec)) {
        this.problems.push(`${file}: checksum mismatch on ${record.id}@${record.version} — tampered or hand-edited`);
        return undefined;
      }
    }
    return parsed;
  }
}

/**
 * Boot bridge: load every persisted record into the registry. Invalid specs
 * become disabled registrations (§17.5) — the boot continues, the problem is
 * visible in the returned report.
 */
export interface RepositoryLoadReport {
  readonly loaded: number;
  readonly disabled: readonly string[];
  readonly failed: readonly string[];
}

export async function loadRepositoryIntoRegistry(
  repository: ModeRepository,
  registry: import('./ModeRegistry.js').ModeRegistry,
): Promise<RepositoryLoadReport> {
  const records = await repository.list();
  let loaded = 0;
  const disabled: string[] = [];
  const failed: string[] = [];
  for (const record of records) {
    try {
      const spec = parseModeSpec(record.spec);
      registry.register(spec, {
        creatorCeiling: undefined,
        allowCoreRegistration: false,
      });
      loaded++;
    } catch (error) {
      const message = error instanceof ModeSpecError ? `${error.code}: ${error.message}` : String(error);
      // A record that no longer validates is preserved as disabled — it never
      // enters the active catalog, and it never blocks the boot.
      if (error instanceof ModeSpecError && error.code === ModeErrorCode.ModeIdConflict) {
        failed.push(`${record.id}@${record.version}: ${message}`);
      } else {
        disabled.push(`${record.id}@${record.version}: ${message}`);
      }
    }
  }
  return { loaded, disabled, failed };
}
