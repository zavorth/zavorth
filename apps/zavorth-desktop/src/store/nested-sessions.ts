import { atom } from 'nanostores';

import { $subagentsBySession, upsertSubagent } from './subagents';

export type NestedSessionStatus = 'queued' | 'running' | 'completed' | 'failed' | 'interrupted';

export interface NestedSession {
  id: string;
  parentSessionId: string;
  childSessionId: string;
  specialistRole: string;
  goal: string;
  status: NestedSessionStatus;
  startedAt: number;
  completedAt?: number;
  summary?: string;
  tokensUsed: number;
  toolCallsCount: number;
}

export const $nestedSessionsByParent = atom<Record<string, NestedSession[]>>({});

export function getNestedSessionsForParent(parentSessionId: string): NestedSession[] {
  const map = $nestedSessionsByParent.get();
  return map[parentSessionId] ?? [];
}

export function spawnNestedSession(
  parentSessionId: string,
  specialistRole: string,
  goal: string
): NestedSession {
  const now = Date.now();
  const slug = specialistRole.toLowerCase().replace(/[^a-z0-9_]+/g, '_') || 'specialist';
  const id = `nested_${slug}_${now.toString(36)}`;
  const childSessionId = `child_sess_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  const newSession: NestedSession = {
    id,
    parentSessionId,
    childSessionId,
    specialistRole,
    goal,
    status: 'running',
    startedAt: now,
    tokensUsed: 0,
    toolCallsCount: 0,
  };

  const currentMap = $nestedSessionsByParent.get();
  const parentList = currentMap[parentSessionId] ?? [];

  $nestedSessionsByParent.set({
    ...currentMap,
    [parentSessionId]: [...parentList, newSession],
  });

  upsertSubagent(
    parentSessionId,
    {
      subagent_id: id,
      parent_id: parentSessionId,
      child_session_id: childSessionId,
      goal: `[${specialistRole}] ${goal}`,
      status: 'running',
      task_count: 1,
      task_index: parentList.length,
    },
    true,
    'subagent.start'
  );

  return newSession;
}

export function completeNestedSession(
  parentSessionId: string,
  nestedId: string,
  summary: string,
  tokensUsed = 0,
  toolCallsCount = 0
): boolean {
  const currentMap = $nestedSessionsByParent.get();
  const list = currentMap[parentSessionId] ?? [];
  const idx = list.findIndex((item) => item.id === nestedId);

  if (idx < 0) {
    return false;
  }

  const existing = list[idx]!;
  const updated: NestedSession = {
    ...existing,
    status: 'completed',
    completedAt: Date.now(),
    summary,
    tokensUsed: tokensUsed || existing.tokensUsed,
    toolCallsCount: toolCallsCount || existing.toolCallsCount,
  };

  const nextList = [...list];
  nextList[idx] = updated;

  $nestedSessionsByParent.set({
    ...currentMap,
    [parentSessionId]: nextList,
  });

  upsertSubagent(
    parentSessionId,
    {
      subagent_id: nestedId,
      status: 'completed',
      summary,
      input_tokens: tokensUsed,
      tool_count: toolCallsCount,
    },
    false,
    'subagent.complete'
  );

  return true;
}

export function cancelNestedSession(parentSessionId: string, nestedId: string): boolean {
  const currentMap = $nestedSessionsByParent.get();
  const list = currentMap[parentSessionId] ?? [];
  const idx = list.findIndex((item) => item.id === nestedId);

  if (idx < 0) {
    return false;
  }

  const existing = list[idx]!;
  const updated: NestedSession = {
    ...existing,
    status: 'interrupted',
    completedAt: Date.now(),
  };

  const nextList = [...list];
  nextList[idx] = updated;

  $nestedSessionsByParent.set({
    ...currentMap,
    [parentSessionId]: nextList,
  });

  upsertSubagent(
    parentSessionId,
    {
      subagent_id: nestedId,
      status: 'interrupted',
    },
    false,
    'subagent.complete'
  );

  return true;
}

export function clearNestedSessions(parentSessionId: string): void {
  const currentMap = $nestedSessionsByParent.get();
  if (!(parentSessionId in currentMap)) {
    return;
  }

  const { [parentSessionId]: _removed, ...rest } = currentMap;
  $nestedSessionsByParent.set(rest);
}

export function formatNestedSessionSummary(session: NestedSession): string {
  const header = `### Specialized Analysis (${session.specialistRole})\n**Objective:** ${session.goal}`;
  const body = session.summary ? `\n\n**Findings:**\n${session.summary}` : '\n\n*Task completed with no detailed summary provided.*';
  return `${header}${body}`;
}
