/**
 * Deterministic node-id normalization for the knowledge graph store.
 * Single source shared by the consolidator, persistence adapters, and query tools.
 * Normalizes Unicode via NFKD and diacritic stripping so that accented and unaccented spellings
 * map to the exact same canonical identifier, with backward compatibility support for legacy IDs.
 */

import { normalizeText } from './normalizeText.js';

export function toSafeNodeId(raw: string): string {
  const normalized = normalizeText(raw);
  let result = '';
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if ((ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch === '-' || ch === '_') {
      result += ch;
    } else {
      result += '_';
    }
  }
  return result;
}

/**
 * Generates both the canonical Unicode-normalized ID and the legacy un-decomposed ID
 * to ensure seamless backward compatibility with older persisted graph snapshots.
 */
export function getEquivalentNodeIds(raw: string): string[] {
  const canonical = toSafeNodeId(raw);
  const trimmed = raw.trim().toLowerCase();
  let legacy = '';
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if ((ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch === '-' || ch === '_') {
      legacy += ch;
    } else {
      legacy += '_';
    }
  }
  if (legacy === canonical) {
    return [canonical];
  }
  return [canonical, legacy];
}
