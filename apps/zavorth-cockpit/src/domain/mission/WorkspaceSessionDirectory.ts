import type { MissionId } from './MissionId';

export type SessionTemporalGroup = 'today' | 'yesterday' | 'previous_week' | 'archived';

export interface WorkspaceSessionEntry {
  readonly id: MissionId;
  readonly title: string;
  readonly createdAt: number;
  readonly lastActiveAt: number;
  readonly turnCount: number;
  readonly modelId?: string;
  readonly hasPendingApprovals: boolean;
  readonly group: SessionTemporalGroup;
}

export interface WorkspaceSessionDirectory {
  readonly sessions: readonly WorkspaceSessionEntry[];
  readonly collapsedGroups: readonly SessionTemporalGroup[];
  readonly filterQuery: string;
}

export function classifySessionGroup(timestamp: number, now: number = Date.now()): SessionTemporalGroup {
  const oneDayMs = 86_400_000;
  const elapsed = now - timestamp;
  if (elapsed < oneDayMs) {
    return 'today';
  }
  if (elapsed < oneDayMs * 2) {
    return 'yesterday';
  }
  if (elapsed < oneDayMs * 7) {
    return 'previous_week';
  }
  return 'archived';
}

export function createEmptyDirectory(): WorkspaceSessionDirectory {
  return {
    sessions: [],
    collapsedGroups: [],
    filterQuery: '',
  };
}

export function filterSessionEntries(
  sessions: readonly WorkspaceSessionEntry[],
  query: string,
): readonly WorkspaceSessionEntry[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return sessions;
  return sessions.filter(
    (s) => s.title.toLowerCase().includes(clean) || (s.modelId && s.modelId.toLowerCase().includes(clean)),
  );
}
