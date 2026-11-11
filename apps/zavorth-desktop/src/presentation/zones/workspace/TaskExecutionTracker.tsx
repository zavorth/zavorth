import React from 'react';
import { IconCheck } from '@tabler/icons-react';

export interface TaskItem {
  readonly id: string;
  readonly label: string;
  readonly status: 'completed' | 'in_progress' | 'pending';
}

export interface TaskExecutionTrackerProps {
  readonly tasks: readonly TaskItem[];
}

export const TaskExecutionTracker: React.FC<TaskExecutionTrackerProps> = ({ tasks }) => {
  return (
    <div className="flex flex-col gap-1.5 py-1 select-none">
      {tasks.map((task) => {
        return (
          <div key={task.id} className="flex items-center gap-2 text-[12.5px] leading-snug">
            {task.status === 'completed' && (
              <div className="w-3.5 h-3.5 rounded-full bg-zv-success-soft border border-zv-line-success flex items-center justify-center shrink-0">
                <IconCheck size={9} className="text-zv-success stroke-[2.5]" />
              </div>
            )}

            {task.status === 'in_progress' && (
              <div className="w-3.5 h-3.5 rounded-full border border-zv-line-warning flex items-center justify-center shrink-0">
                <span className="w-1 h-1 rounded-full bg-zv-warning-solid animate-pulse" />
              </div>
            )}

            {task.status === 'pending' && (
              <div className="w-3.5 h-3.5 rounded-full border border-zv-line-strong bg-transparent shrink-0" />
            )}

            <span
              className={`transition-colors ${
                task.status === 'completed'
                  ? 'text-zv-secondary'
                  : task.status === 'in_progress'
                  ? 'text-zv-primary'
                  : 'text-zv-muted'
              }`}
            >
              {task.label}
            </span>
          </div>
        );
      })}
    </div>
  );
};
