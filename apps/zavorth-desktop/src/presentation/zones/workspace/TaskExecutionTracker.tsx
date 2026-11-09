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
    <div className="flex flex-col gap-2 py-1 select-none">
      {tasks.map((task) => {
        return (
          <div key={task.id} className="flex items-center gap-2.5 text-[13px] leading-snug">
            {task.status === 'completed' && (
              <div className="w-4 h-4 rounded-full bg-[#1e231e] border border-[#2d402e] flex items-center justify-center shrink-0">
                <IconCheck size={11} className="text-[#4ade80] stroke-[2.5]" />
              </div>
            )}

            {task.status === 'in_progress' && (
              <div className="w-4 h-4 rounded-full border border-[#e5a93c] flex items-center justify-center shrink-0 relative">
                <span className="w-1.5 h-1.5 rounded-full bg-[#e5a93c] animate-pulse" />
              </div>
            )}

            {task.status === 'pending' && (
              <div className="w-4 h-4 rounded-full border border-[#484554] bg-transparent shrink-0" />
            )}

            <span
              className={`transition-colors ${
                task.status === 'completed'
                  ? 'text-[#d4d1de]'
                  : task.status === 'in_progress'
                  ? 'text-[#f0edf5] font-medium'
                  : 'text-[#827f8e]'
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
