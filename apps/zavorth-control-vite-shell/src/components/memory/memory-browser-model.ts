/**
 * Pure memory-browser domain helpers. No DOM, no fetch — safe for any runtime.
 */

export type MemoryFact = {
  id: string;
  key: string;
  type: string;
  content: string;
  contentPreview: string;
  sessionId: string;
  metadata: Record<string, unknown>;
  editable: boolean;
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
};

export type MemoryStats = {
  total: number;
  persisted: number;
  sourceTotal: number;
};

export type MemoryQueryResult = {
  facts: MemoryFact[];
  stats: MemoryStats;
};

export const MEMORY_TYPE_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'preference', label: 'Preferences' },
  { id: 'procedural', label: 'Procedural' },
  { id: 'semantic', label: 'Semantic' },
  { id: 'episodic', label: 'Episodic' },
  { id: 'working', label: 'Working' },
] as const;

export function normalizeMemoryFact(raw: unknown): MemoryFact | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const id = typeof record.id === 'string' ? record.id.trim() : '';
  if (!id) return null;
  const readString = (value: unknown, fallback = '') =>
    typeof value === 'string' ? value : fallback;
  return {
    id,
    key: readString(record.key, id),
    type: readString(record.type, 'unknown'),
    content: readString(record.content),
    contentPreview: readString(record.contentPreview, readString(record.content).slice(0, 120)),
    sessionId: readString(record.sessionId),
    metadata:
      record.metadata && typeof record.metadata === 'object' && !Array.isArray(record.metadata)
        ? (record.metadata as Record<string, unknown>)
        : {},
    editable: record.editable === true,
    createdAt: readString(record.createdAt),
    updatedAt: readString(record.updatedAt),
    expiresAt: readString(record.expiresAt) || null,
  };
}

export function parseMemoryResponse(payload: unknown): MemoryQueryResult {
  const record = payload && typeof payload === 'object' ? payload as Record<string, unknown> : {};
  const rawFacts = Array.isArray(record.facts) ? record.facts : [];
  const facts = rawFacts
    .map(normalizeMemoryFact)
    .filter((fact): fact is MemoryFact => fact !== null);
  const stats = record.stats && typeof record.stats === 'object'
    ? record.stats as Record<string, unknown>
    : {};
  return {
    facts,
    stats: {
      total: Number(stats.total ?? facts.length) || facts.length,
      persisted: Number(stats.persisted ?? facts.length) || facts.length,
      sourceTotal: Number(stats.sourceTotal ?? facts.length) || facts.length,
    },
  };
}

export function memoryMatchesQuery(fact: MemoryFact, query: string): boolean {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;
  const haystack = [
    fact.id,
    fact.key,
    fact.type,
    fact.content,
    JSON.stringify(fact.metadata),
  ].join(' ').toLowerCase();
  return trimmed
    .split(/\s+/)
    .every((token) => haystack.includes(token));
}

export function groupFactsByType(facts: MemoryFact[]): Array<{ type: string; count: number }> {
  const counts = new Map<string, number>();
  for (const fact of facts) {
    counts.set(fact.type, (counts.get(fact.type) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count);
}

export function memoryAgeLabel(value: string): string {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return '—';
  const delta = Date.now() - parsed;
  if (delta < 60_000) return 'just now';
  if (delta < 3_600_000) return `${Math.floor(delta / 60_000)}m ago`;
  if (delta < 86_400_000) return `${Math.floor(delta / 3_600_000)}h ago`;
  if (delta < 30 * 86_400_000) return `${Math.floor(delta / 86_400_000)}d ago`;
  return new Date(parsed).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}
