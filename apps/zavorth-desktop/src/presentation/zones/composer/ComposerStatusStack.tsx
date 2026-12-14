import React, { useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconTarget,
  IconUsers,
  IconChecklist,
  IconActivity,
  IconChevronDown,
  IconChevronUp,
} from '@tabler/icons-react';
import { useTranslator, type MessageKey } from '@zavorth/ui';
import {
  sessionStatusUpdatesStore,
  sessionSubagentsStore,
  sessionTasksStore,
} from '../../../core/gateway/GatewayStores';
import { PRIMARY_SESSION_VIEW } from '../../../core/session/sessionSliceStore';
import { $goalsBySession, type GoalStatus } from '../../../core/session/goals';

const GOAL_STATUS_LABEL_KEYS: Readonly<Record<GoalStatus, MessageKey>> = {
  active: 'composer.status.goalActive',
  done: 'composer.status.goalDone',
  paused: 'composer.status.goalPaused',
  waiting: 'composer.status.goalWaiting',
};

export interface ComposerStatusStackProps {
  readonly sessionId?: string | null;
}

export const ComposerStatusStack: React.FC<ComposerStatusStackProps> = ({ sessionId }) => {
  const t = useTranslator();
  const [isExpanded, setIsExpanded] = useState(false);

  const subagentsMap = useStore(sessionSubagentsStore);
  const tasksMap = useStore(sessionTasksStore);
  const statusUpdatesMap = useStore(sessionStatusUpdatesStore);
  const goalsMap = useStore($goalsBySession);
  const sliceSubagents = useStore(PRIMARY_SESSION_VIEW.$subagents);
  const sliceTasks = useStore(PRIMARY_SESSION_VIEW.$activeTasks);
  const sliceStatusMessage = useStore(PRIMARY_SESSION_VIEW.$statusMessage);

  const activeSessionId = sessionId ?? '';
  const subagents = (activeSessionId ? subagentsMap[activeSessionId] : undefined) ?? sliceSubagents ?? [];
  const tasks = (activeSessionId ? tasksMap[activeSessionId] : undefined) ?? sliceTasks ?? [];
  const statusUpdate = activeSessionId ? statusUpdatesMap[activeSessionId] : undefined;

  const runningSubagents = subagents.filter(
    (item) => item.status === 'running' || item.status === 'spawning' || item.status === 'waiting_approval',
  );
  const runningTasks = tasks.filter((item) => item.status === 'running');
  const goalUpdate = statusUpdate?.kind === 'goal' ? statusUpdate : null;
  const parsedGoal = activeSessionId ? goalsMap[activeSessionId] : undefined;
  const hasActiveContent =
    runningSubagents.length > 0 ||
    runningTasks.length > 0 ||
    goalUpdate !== null ||
    parsedGoal !== undefined ||
    Boolean(sliceStatusMessage);

  if (!hasActiveContent) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label={t('composer.status.title')}
      data-testid="composer-status-stack"
      className="modal-surface border border-zv-line rounded-xl px-2.5 py-1.5 select-none shadow-zv-sm animate-in fade-in duration-150 flex flex-col gap-1 text-[11px]"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3 overflow-hidden">
          {(parsedGoal || goalUpdate) && (
            <div className="flex items-center gap-1.5 text-zv-primary truncate font-medium">
              <IconTarget size={13} className="text-zv-secondary shrink-0" />
              <span className="truncate">{parsedGoal?.title ?? goalUpdate?.message}</span>
              {parsedGoal && (
                <span className="font-mono text-[10px] text-zv-muted uppercase shrink-0">
                  {t(GOAL_STATUS_LABEL_KEYS[parsedGoal.status])}
                </span>
              )}
              {typeof goalUpdate?.progress === 'number' && (
                <span className="font-mono text-[10px] text-zv-muted">
                  {Math.round(goalUpdate.progress * 100)}%
                </span>
              )}
            </div>
          )}

          {runningTasks.length > 0 && (
            <div className="flex items-center gap-1 text-zv-secondary font-mono text-[10.5px]">
              <IconChecklist size={12} className="text-zv-muted shrink-0" />
              <span>
                {t('composer.status.todos')}: {runningTasks.length}
              </span>
            </div>
          )}

          {runningSubagents.length > 0 && (
            <div className="flex items-center gap-1 text-zv-secondary font-mono text-[10.5px]">
              <IconUsers size={12} className="text-zv-muted shrink-0" />
              <span>
                {t('composer.status.subagents')}: {runningSubagents.length}
              </span>
            </div>
          )}

          {!goalUpdate && sliceStatusMessage && (
            <div className="flex items-center gap-1.5 text-zv-muted truncate text-[10.5px]">
              <IconActivity size={12} className="shrink-0" />
              <span className="truncate">{sliceStatusMessage}</span>
            </div>
          )}
        </div>

        <button
          type="button"
          data-testid="status-stack-toggle"
          onClick={() => setIsExpanded(!isExpanded)}
          aria-label={isExpanded ? t('action.collapseResponse') : t('action.expandResponse')}
          className="w-5 h-5 rounded flex items-center justify-center text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors shrink-0"
        >
          {isExpanded ? <IconChevronUp size={12} /> : <IconChevronDown size={12} />}
        </button>
      </div>

      {isExpanded && (
        <div className="pt-1 border-t border-zv-line flex flex-col gap-1 text-[11px] animate-in fade-in duration-100">
          {runningSubagents.map((subagent) => (
            <div key={subagent.id} className="flex items-center justify-between text-zv-secondary py-0.5">
              <div className="flex items-center gap-1.5 truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-zv-accent-solid shrink-0" />
                <span className="font-medium text-zv-primary">{subagent.name}</span>
                <span className="text-zv-muted truncate">({subagent.role})</span>
              </div>
              <span className="font-mono text-[10px] text-zv-muted uppercase">{subagent.status}</span>
            </div>
          ))}

          {runningTasks.map((task) => (
            <div key={task.id} className="flex items-center justify-between text-zv-secondary py-0.5">
              <div className="flex items-center gap-1.5 truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-zv-success-solid shrink-0" />
                <span className="text-zv-primary truncate">{task.title}</span>
              </div>
              <span className="font-mono text-[10px] text-zv-muted uppercase">{task.type}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
