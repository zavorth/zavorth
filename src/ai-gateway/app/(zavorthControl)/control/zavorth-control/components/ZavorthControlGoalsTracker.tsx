import React, { useState } from 'react';
import { IconCheck, IconCircle, IconLoader2, IconX } from '@tabler/icons-react';

/** The subtask's status mark from the icon library - never a raw glyph
 *  character (the front's no-emoji doctrine). */
function subtaskStatusIcon(status: string): React.ComponentType<{ size?: number }> {
  if (status === 'done') return IconCheck;
  if (status === 'running') return IconLoader2;
  if (status === 'failed') return IconX;
  return IconCircle;
}

export interface ZavorthSubtaskItem {
  id: string;
  title: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  duration?: string;
  agentRole?: string;
}

export interface ZavorthGoalModel {
  id: string;
  title: string;
  description?: string;
  status: 'planning' | 'executing' | 'completed' | 'blocked';
  progressPercentage: number;
  elapsedMs?: number;
  subtasks: ZavorthSubtaskItem[];
}

export function ZavorthControlGoalsTracker({
  goal,
  onPause,
  onResume,
}: {
  goal?: ZavorthGoalModel | null;
  onPause?: () => void;
  onResume?: () => void;
}) {
  const [collapsed, setCollapsed] = useState(false);

  if (!goal) {
    return null;
  }

  const completedCount = goal.subtasks.filter((t) => t.status === 'done').length;
  const totalCount = goal.subtasks.length;
  const isRunning = goal.status === 'executing';

  return (
    <section
      className={`zv-goals-tracker ${isRunning ? 'zv-goals-tracker--active' : ''}`}
      data-testid="zv-goals-tracker"
      aria-label="Active Mission Goals"
    >
      <header className="zv-goals-tracker__header" onClick={() => setCollapsed(!collapsed)}>
        <div className="zv-goals-tracker__title-wrap">
          <span className={`zv-goals-tracker__status-dot zv-goals-tracker__status-dot--${goal.status}`} />
          <h3 className="zv-goals-tracker__title">{goal.title}</h3>
          <span className="zv-goals-tracker__counter">
            {completedCount}/{totalCount} completed ({goal.progressPercentage}%)
          </span>
        </div>
        <div className="zv-goals-tracker__actions" onClick={(e) => e.stopPropagation()}>
          {isRunning && onPause ? (
            <button type="button" className="zv-btn zv-btn--xs" onClick={onPause}>
              Pause
            </button>
          ) : null}
          {!isRunning && onResume ? (
            <button type="button" className="zv-btn zv-btn--xs zv-btn--primary" onClick={onResume}>
              Resume
            </button>
          ) : null}
          <button
            type="button"
            className="zv-btn zv-btn--ghost zv-btn--xs"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? 'Expand goals' : 'Collapse goals'}
          >
            {collapsed ? '▼' : '▲'}
          </button>
        </div>
      </header>

      {/* Live Animated Progress Bar */}
      <div className="zv-goals-tracker__progress-track">
        <div
          className={`zv-goals-tracker__progress-fill ${isRunning ? 'zv-goals-tracker__progress-fill--animated' : ''}`}
          style={{ width: `${Math.max(0, Math.min(100, goal.progressPercentage))}%` }}
        />
      </div>

      {/* Subtasks Checklist */}
      {!collapsed && goal.subtasks.length > 0 ? (
        <ul className="zv-goals-tracker__subtask-list" role="list">
          {goal.subtasks.map((task) => (
            <li
              key={task.id}
              className={`zv-goals-tracker__subtask-item zv-goals-tracker__subtask-item--${task.status}`}
              role="listitem"
            >
              <span className={`zv-subtask-status-icon zv-subtask-status-icon--${task.status}`}>
                {(() => {
                  const StatusIcon = subtaskStatusIcon(task.status);
                  return <StatusIcon size={13} />;
                })()}
              </span>
              <span className="zv-goals-tracker__subtask-title">{task.title}</span>
              {task.agentRole ? (
                <span className="zv-badge zv-badge--subagent">{task.agentRole}</span>
              ) : null}
              {task.duration ? (
                <span className="zv-goals-tracker__subtask-duration">{task.duration}</span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
