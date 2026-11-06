/**
 * Doctor of the memory plane — the vault catalog.
 *
 * The vector vault holds one collection per scope. The doctor asks the vault
 * itself which collections exist, through the MCP runtime, and reads the
 * answer: the naming of a collection belongs to the vault, and the doctor
 * never duplicates that rule on its side.
 */

import type { MnemosScopeCatalogPort } from '../../application/doctor/MemoryDoctorPorts.js';

export type MnemosVaultScope = {
  readonly scopeId: string;
  readonly collection: string;
  readonly documents: number;
};

export class MnemosScopeCatalog implements MnemosScopeCatalogPort {
  constructor(private readonly status: () => Promise<unknown>) {}

  public async collections(): Promise<MnemosVaultScope[]> {
    const payload = await this.status();
    return parseVaultScopes(payload);
  }
}

/**
 * Reads the scopes of a vault status answer. The answer travels as text
 * inside the MCP result, but the doctor accepts the parsed shape too: the
 * point is the scopes, not the transport.
 */
export const parseVaultScopes = (payload: unknown): MnemosVaultScope[] => {
  const root = unwrapPayload(payload);
  if (!root || typeof root !== 'object') {
    return [];
  }
  const scopes = (root as { scopes?: unknown }).scopes;
  if (!Array.isArray(scopes)) {
    return [];
  }

  const parsed: MnemosVaultScope[] = [];
  for (const entry of scopes) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const record = entry as Record<string, unknown>;
    const scopeId = String(record.scope_id ?? record.scopeId ?? '').trim();
    if (!scopeId) {
      continue;
    }
    if (record.exists === false) {
      // The vault knows the scope but holds no collection for it: a scope
      // without a collection is exactly what the doctor has to report.
      continue;
    }
    parsed.push({
      scopeId,
      collection: String(record.collection ?? ''),
      documents: Number(record.documents ?? 0),
    });
  }
  return parsed;
};

const unwrapPayload = (payload: unknown): unknown => {
  if (typeof payload === 'string') {
    return parseJson(payload);
  }
  if (!payload || typeof payload !== 'object') {
    return null;
  }

  const record = payload as Record<string, unknown>;
  if (Array.isArray(record.content)) {
    for (const entry of record.content) {
      if (entry && typeof entry === 'object') {
        const text = (entry as { text?: unknown }).text;
        if (typeof text === 'string') {
          const parsed = parseJson(text);
          if (parsed) {
            return parsed;
          }
        }
      }
    }
  }
  if (record.result !== undefined) {
    return unwrapPayload(record.result);
  }
  return record;
};

const parseJson = (raw: string): unknown => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};
