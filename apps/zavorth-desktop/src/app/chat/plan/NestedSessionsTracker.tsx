import { useStore } from '@nanostores/react';
import type { FC } from 'react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { AlertCircle, Check, ChevronDown, GitFork, Loader2, StopFilled } from '@/lib/icons';
import { cn } from '@/lib/utils';
import {
  $nestedSessionsByParent,
  cancelNestedSession,
  formatNestedSessionSummary,
  type NestedSession,
} from '@/store/nested-sessions';
import { insertConclusionIntoMainChat } from '@/store/side-chat';

export interface NestedSessionsTrackerProps {
  sessionId: string;
  className?: string;
}

export const NestedSessionsTracker: FC<NestedSessionsTrackerProps> = ({ sessionId, className }) => {
  const allByParent = useStore($nestedSessionsByParent);
  const sessions = allByParent[sessionId] ?? [];

  const [expanded, setExpanded] = useState(true);
  const [insertedId, setInsertedId] = useState<string | null>(null);

  if (!sessions.length) {
    return null;
  }

  const activeCount = sessions.filter((s) => s.status === 'running' || s.status === 'queued').length;
  const completedCount = sessions.filter((s) => s.status === 'completed').length;

  const handleInsert = (session: NestedSession) => {
    const textToInsert = formatNestedSessionSummary(session);
    insertConclusionIntoMainChat(textToInsert);
    setInsertedId(session.id);
    setTimeout(() => {
      setInsertedId(null);
    }, 2000);
  };

  const handleCancel = (session: NestedSession) => {
    cancelNestedSession(sessionId, session.id);
  };

  return (
    <div
      aria-label="Nested Sessions Tracker"
      className={cn(
        'group relative my-2 overflow-hidden rounded-lg border border-white/5 bg-white/[0.02] text-xs transition-colors hover:border-white/10',
        className
      )}
    >
      <header
        aria-expanded={expanded}
        className="flex cursor-pointer items-center justify-between px-3 py-2 text-foreground/80 select-none hover:text-foreground"
        onClick={() => setExpanded(!expanded)}
        role="button"
        tabIndex={0}
      >
        <div className="flex items-center gap-2">
          <GitFork aria-hidden="true" className="size-3.5 text-emerald-400 shrink-0" />
          <span className="font-medium tracking-tight">Nested Sessions Coordinator</span>
          <span className="rounded bg-white/5 px-1.5 py-0.5 text-[0.625rem] text-muted-foreground">
            {completedCount}/{sessions.length} done
            {activeCount > 0 && ` (${activeCount} active)`}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {activeCount > 0 && <Loader2 aria-hidden="true" className="size-3 text-emerald-400 animate-spin" />}
          <ChevronDown
            aria-hidden="true"
            className={cn('size-3.5 text-muted-foreground transition-transform duration-200', expanded && 'rotate-180')}
          />
        </div>
      </header>

      {expanded && (
        <div className="border-t border-white/5 px-3 py-2 space-y-2">
          {sessions.map((session) => {
            const isDone = session.status === 'completed';
            const isRunning = session.status === 'running' || session.status === 'queued';
            const isFailed = session.status === 'failed' || session.status === 'interrupted';

            return (
              <div
                className="group/item flex flex-col gap-1 rounded bg-white/[0.015] p-2 border border-white/5 hover:border-white/10 transition-colors"
                key={session.id}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {isRunning && <Loader2 className="size-3 text-emerald-400 animate-spin shrink-0" />}
                    {isDone && <Check className="size-3 text-emerald-400 shrink-0" />}
                    {isFailed && <AlertCircle className="size-3 text-rose-400 shrink-0" />}
                    <span className="font-semibold text-foreground truncate">{session.specialistRole}</span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isDone && session.summary && (
                      <Button
                        className={cn(
                          'h-5 px-2 text-[0.6875rem] font-medium transition-all opacity-0 group-hover/item:opacity-100 focus:opacity-100',
                          insertedId === session.id
                            ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                            : 'bg-white/5 hover:bg-white/10 text-foreground border border-white/10'
                        )}
                        onClick={() => handleInsert(session)}
                        size="sm"
                        variant="ghost"
                      >
                        {insertedId === session.id ? 'Inserted' : 'Insert into Main Chat'}
                      </Button>
                    )}

                    {isRunning && (
                      <Button
                        className="h-5 px-1.5 text-[0.6875rem] text-rose-400 hover:text-rose-300 hover:bg-rose-500/10"
                        onClick={() => handleCancel(session)}
                        size="sm"
                        title="Cancel nested session"
                        variant="ghost"
                      >
                        <StopFilled className="size-2.5 mr-1" />
                        Stop
                      </Button>
                    )}
                  </div>
                </div>

                <p className="text-muted-foreground text-[0.6875rem] line-clamp-2">{session.goal}</p>

                {session.summary && (
                  <div className="mt-1 rounded bg-black/20 p-1.5 text-[0.6875rem] text-muted-foreground/90 font-mono">
                    <p className="line-clamp-2">{session.summary}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
