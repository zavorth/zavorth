import React, { useMemo } from 'react';
import { IconGitBranch, IconX, IconCheck } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';

export interface SessionBranchSummary {
  readonly id: string;
  readonly title: string;
  readonly parentSessionId?: string | null;
  readonly messageCount: number;
}

export interface SessionBranchTreePopoverProps {
  readonly sessions: readonly SessionBranchSummary[];
  readonly activeSessionId: string;
  readonly onSelectSession: (sessionId: string) => void;
  readonly onClose: () => void;
}

interface TreeRow {
  readonly session: SessionBranchSummary;
  readonly depth: number;
}

export function buildSessionBranchTreeRows(
  sessions: readonly SessionBranchSummary[],
  activeSessionId: string,
): readonly TreeRow[] {
  if (sessions.length === 0) return [];
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const childrenByParent = new Map<string, SessionBranchSummary[]>();

  for (const s of sessions) {
    const parentId = s.parentSessionId?.trim();
    if (parentId && byId.has(parentId) && parentId !== s.id) {
      const list = childrenByParent.get(parentId) ?? [];
      list.push(s);
      childrenByParent.set(parentId, list);
    }
  }

  // Find root of the active session's lineage; if standalone, show recent sessions as roots
  let rootId = activeSessionId;
  const seenUp = new Set<string>();
  while (byId.has(rootId) && !seenUp.has(rootId)) {
    seenUp.add(rootId);
    const parentId = byId.get(rootId)?.parentSessionId?.trim();
    if (parentId && byId.has(parentId)) {
      rootId = parentId;
    } else {
      break;
    }
  }

  const roots: SessionBranchSummary[] = [];
  if (byId.has(rootId)) {
    roots.push(byId.get(rootId)!);
  } else {
    for (const s of sessions.slice(0, 8)) {
      if (!s.parentSessionId || !byId.has(s.parentSessionId)) {
        roots.push(s);
      }
    }
  }

  const rows: TreeRow[] = [];
  const visited = new Set<string>();
  const walk = (node: SessionBranchSummary, depth: number): void => {
    if (visited.has(node.id)) return;
    visited.add(node.id);
    rows.push({ session: node, depth });
    const children = childrenByParent.get(node.id) ?? [];
    for (const child of children) {
      walk(child, depth + 1);
    }
  };

  for (const root of roots) {
    walk(root, 0);
  }
  return rows;
}

export const SessionBranchTreePopover: React.FC<SessionBranchTreePopoverProps> = ({
  sessions,
  activeSessionId,
  onSelectSession,
  onClose,
}) => {
  const t = useTranslator();
  const rows = useMemo(
    () => buildSessionBranchTreeRows(sessions, activeSessionId),
    [sessions, activeSessionId],
  );

  return (
    <div
      data-testid="session-branch-tree-popover"
      className="absolute bottom-full left-0 mb-2 w-[340px] rounded-xl border border-zv-line bg-zv-overlay shadow-zv-xl overflow-hidden z-50"
    >
      <div className="flex items-center justify-between px-3 py-2 border-b border-zv-line/60">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-zv-primary">
          <IconGitBranch size={13} className="text-zv-accent" />
          <span>/tree</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-0.5 rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary cursor-pointer"
          aria-label={t('action.close')}
        >
          <IconX size={12} />
        </button>
      </div>
      <div className="max-h-[220px] overflow-y-auto p-1 flex flex-col gap-0.5">
        {rows.map(({ session, depth }) => {
          const isActive = session.id === activeSessionId;
          return (
            <button
              key={session.id}
              type="button"
              data-testid={`session-tree-node-${session.id}`}
              onClick={() => {
                onSelectSession(session.id);
                onClose();
              }}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left text-[11.5px] transition-colors cursor-pointer ${
                isActive
                  ? 'bg-zv-raised text-zv-primary font-medium'
                  : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
              }`}
            >
              <span className="truncate font-mono">
                {depth > 0 ? `${'  '.repeat(depth)}└─ ` : ''}
                {session.title}
              </span>
              <span className="flex items-center gap-1.5 shrink-0 text-[10px] font-mono text-zv-muted">
                <span>{session.messageCount}</span>
                {isActive && <IconCheck size={11} className="text-zv-success" />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
