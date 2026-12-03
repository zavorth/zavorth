/**
 * Domain engine for Marginalia (inline margin annotations on files, diffs, and turns).
 */

export type MarginaliaTargetKind = 'file' | 'diff' | 'turn';

export interface MarginaliaAnnotation {
  readonly id: string;
  readonly targetKind: MarginaliaTargetKind;
  readonly targetId: string;
  readonly line?: number;
  readonly author: string;
  readonly body: string;
  readonly resolved: boolean;
  readonly createdAt: number;
}

export interface MarginaliaSummary {
  readonly total: number;
  readonly open: number;
  readonly resolved: number;
}

export interface MarginaliaEngine {
  add(input: Omit<MarginaliaAnnotation, 'id' | 'resolved' | 'createdAt'>): MarginaliaAnnotation;
  resolve(id: string): boolean;
  reopen(id: string): boolean;
  remove(id: string): boolean;
  list(filter?: { targetKind?: MarginaliaTargetKind; targetId?: string; includeResolved?: boolean }): readonly MarginaliaAnnotation[];
  summary(): MarginaliaSummary;
}

export function createMarginaliaEngine(
  initial: readonly MarginaliaAnnotation[] = [],
): MarginaliaEngine {
  const entries: MarginaliaAnnotation[] = [...initial];
  let seq = entries.length;

  return {
    add(input): MarginaliaAnnotation {
      seq += 1;
      const item: MarginaliaAnnotation = {
        ...input,
        id: `marg-${seq}-${Date.now()}`,
        resolved: false,
        createdAt: Date.now(),
      };
      entries.push(item);
      return item;
    },

    resolve(id: string): boolean {
      const idx = entries.findIndex((entry) => entry.id === id);
      const existing = idx !== -1 ? entries[idx] : undefined;
      if (!existing) return false;
      entries[idx] = { ...existing, resolved: true };
      return true;
    },

    reopen(id: string): boolean {
      const idx = entries.findIndex((entry) => entry.id === id);
      const existing = idx !== -1 ? entries[idx] : undefined;
      if (!existing) return false;
      entries[idx] = { ...existing, resolved: false };
      return true;
    },

    remove(id: string): boolean {
      const idx = entries.findIndex((entry) => entry.id === id);
      if (idx === -1) return false;
      entries.splice(idx, 1);
      return true;
    },

    list(filter): readonly MarginaliaAnnotation[] {
      return entries.filter((entry) => {
        if (filter?.targetKind && entry.targetKind !== filter.targetKind) return false;
        if (filter?.targetId && entry.targetId !== filter.targetId) return false;
        if (filter?.includeResolved === false && entry.resolved) return false;
        return true;
      });
    },

    summary(): MarginaliaSummary {
      const resolved = entries.filter((entry) => entry.resolved).length;
      return {
        total: entries.length,
        open: entries.length - resolved,
        resolved,
      };
    },
  };
}
