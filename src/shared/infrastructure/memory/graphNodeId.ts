/**
 * Deterministic node-id normalization for the knowledge graph store.
 * Single source shared by the consolidator and persistence adapters.
 */
export function toSafeNodeId(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  let result = '';
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if ((ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch === '-' || ch === '_') {
      result += ch;
    } else {
      result += '_';
    }
  }
  return result;
}
