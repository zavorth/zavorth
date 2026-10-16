/**
 * Persistent role library for Zavorth Ensemble official swarms.
 *
 * Owns the on-disk role library contract: seeded defaults on first read,
 * JSON read/write with fail-closed reseed on parse errors, entry
 * normalization/validation and upsert semantics. The ensemble service
 * facade delegates every library access here.
 */

import * as fs from 'fs';
import * as path from 'path';
import { defaultRoleLibrary, normalizeKey } from './ZavorthEnsembleHelpers.js';
import { logger } from '../../../logger.js';
import type { ZavorthEnsembleRoleLibraryEntry } from './ZavorthEnsembleTypes.js';

const ROLE_LIBRARY_KINDS = ['planner', 'researcher', 'implementer', 'verifier', 'critic', 'synthesizer', 'operator', 'custom'] as const;
const ROLE_LIBRARY_RISKS = ['safe', 'attention', 'danger', 'unknown'] as const;
const ROLE_LIBRARY_SCOPES = ['read_only', 'tool_limited', 'workspace_patch'] as const;

export function normalizeRoleLibraryEntry(raw: Record<string, unknown>): ZavorthEnsembleRoleLibraryEntry | null {
  const id = normalizeKey(raw?.id, '');
  const systemPrompt = String(raw?.systemPrompt || '').trim();
  if (!id || !systemPrompt) {
    return null;
  }
  const now = new Date().toISOString();
  const kind = String(raw?.kind || '');
  const risk = String(raw?.risk || '');
  const scope = String(raw?.scope || '');
  return {
    id,
    label: String(raw?.label || id).trim(),
    kind: (ROLE_LIBRARY_KINDS as readonly string[]).includes(kind)
      ? (kind as ZavorthEnsembleRoleLibraryEntry['kind'])
      : 'custom',
    systemPrompt,
    defaultTools: Array.isArray(raw?.defaultTools) ? raw.defaultTools.map(String) : [],
    risk: (ROLE_LIBRARY_RISKS as readonly string[]).includes(risk)
      ? (risk as ZavorthEnsembleRoleLibraryEntry['risk'])
      : 'unknown',
    scope: (ROLE_LIBRARY_SCOPES as readonly string[]).includes(scope)
      ? (scope as ZavorthEnsembleRoleLibraryEntry['scope'])
      : 'tool_limited',
    tags: Array.isArray(raw?.tags) ? raw.tags.map(String) : [],
    createdAt: String(raw?.createdAt || now),
    updatedAt: String(raw?.updatedAt || now),
  };
}

export class ZavorthEnsembleRoleLibraryStore {
  constructor(private readonly roleLibraryPath?: string) {}

  public list(): ZavorthEnsembleRoleLibraryEntry[] {
    return this.read();
  }

  public upsert(
    entry: Partial<ZavorthEnsembleRoleLibraryEntry> & { id: string; label: string; systemPrompt: string },
  ): ZavorthEnsembleRoleLibraryEntry {
    const now = new Date().toISOString();
    const current = this.read();
    const index = current.findIndex((item) => item.id === entry.id);
    const next: ZavorthEnsembleRoleLibraryEntry = {
      id: normalizeKey(entry.id, 'custom-role'),
      label: String(entry.label || '').trim() || entry.id,
      kind: entry.kind || 'custom',
      systemPrompt: String(entry.systemPrompt || '').trim(),
      defaultTools: Array.isArray(entry.defaultTools) ? entry.defaultTools.map(String) : [],
      risk: entry.risk || 'unknown',
      scope: entry.scope || 'tool_limited',
      tags: Array.isArray(entry.tags) ? entry.tags.map(String) : [],
      createdAt: index >= 0 ? current[index].createdAt : now,
      updatedAt: now,
    };
    if (!next.systemPrompt) {
      throw new Error('systemPrompt is required for role library.');
    }
    if (index >= 0) {
      current[index] = next;
    } else {
      current.push(next);
    }
    this.write(current);
    return next;
  }

  public read(): ZavorthEnsembleRoleLibraryEntry[] {
    const filePath = this.resolvePath();
    if (!fs.existsSync(filePath)) {
      const seeded = defaultRoleLibrary();
      this.write(seeded);
      return seeded;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (Array.isArray(parsed)) {
        return parsed
          .map((entry: unknown) => normalizeRoleLibraryEntry(entry as Record<string, unknown>))
          .filter(Boolean) as ZavorthEnsembleRoleLibraryEntry[];
      }
    } catch (error: unknown) {
      // fall through to defaults
      logger.warn('[Zavorth Ensemble] JSON parse failed', error);
    }
    const seeded = defaultRoleLibrary();
    this.write(seeded);
    return seeded;
  }

  public write(entries: ZavorthEnsembleRoleLibraryEntry[]): void {
    const filePath = this.resolvePath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(entries, null, 2), 'utf8');
  }

  private resolvePath(): string {
    return this.roleLibraryPath || path.resolve(process.cwd(), 'data', 'runtime', 'swarm-role-library.json');
  }
}
