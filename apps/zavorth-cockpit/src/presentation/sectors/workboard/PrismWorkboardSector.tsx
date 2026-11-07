import React, { useState } from 'react';
import {
  IconPlus,
  IconArrowRight,
  IconArrowLeft,
  IconTrash,
  IconColumns,
  IconTag,
} from '@tabler/icons-react';
import type { TaskOrchestrationStore } from '@application/state/useTaskOrchestrationStore';
import type { TaskLifecycleStage, TaskPriorityLevel } from '@domain/workboard/PrismWorkboard';

interface PrismWorkboardSectorProps {
  readonly taskStore: TaskOrchestrationStore;
}

const STAGES: readonly TaskLifecycleStage[] = [
  'backlog',
  'planning',
  'in_progress',
  'review',
  'completed',
];

const PRIORITY_COLORS: Record<TaskPriorityLevel, string> = {
  low: 'text-slate-400 bg-slate-500/10 border-slate-500/20',
  medium: 'text-blue-400 bg-blue-500/10 border-blue-500/20',
  high: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
  critical: 'text-red-400 bg-red-500/10 border-red-500/20',
};

export const PrismWorkboardSector: React.FC<PrismWorkboardSectorProps> = ({ taskStore }) => {
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newPriority, setNewPriority] = useState<TaskPriorityLevel>('medium');
  const [newTags, setNewTags] = useState('core');

  const { columns, moveTask, addTask, removeTask, setFilterTag, state } = taskStore;

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    addTask({
      title: newTitle.trim(),
      description: newDesc.trim(),
      stage: 'backlog',
      priority: newPriority,
      tags: newTags.split(',').map((t) => t.trim()).filter(Boolean),
      dependencies: [],
    });
    setNewTitle('');
    setNewDesc('');
    setIsAddModalOpen(false);
  };

  const getNextStage = (current: TaskLifecycleStage): TaskLifecycleStage | null => {
    const idx = STAGES.indexOf(current);
    if (idx < STAGES.length - 1) return STAGES[idx + 1];
    return null;
  };

  const getPrevStage = (current: TaskLifecycleStage): TaskLifecycleStage | null => {
    const idx = STAGES.indexOf(current);
    if (idx > 0) return STAGES[idx - 1];
    return null;
  };

  return (
    <div className="h-full flex flex-col space-y-4 max-w-7xl mx-auto">
      {/* Top Controls Header */}
      <div className="flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/30">
            <IconColumns size={20} />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-100">Prism Task Orchestration</h1>
            <p className="text-xs text-slate-400">Autonomous multi-agent task sequencing and dependency graph</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Tag Filter */}
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0c1017] border border-white/6 text-xs text-slate-300">
            <IconTag size={14} className="text-slate-400" />
            <select
              value={state.filterTag ?? ''}
              onChange={(e) => setFilterTag(e.target.value ? e.target.value : undefined)}
              className="bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer"
            >
              <option value="" className="bg-[#0c1017]">All Tags</option>
              <option value="architecture" className="bg-[#0c1017]">Architecture</option>
              <option value="ddd" className="bg-[#0c1017]">DDD</option>
              <option value="presentation" className="bg-[#0c1017]">Presentation</option>
              <option value="harness" className="bg-[#0c1017]">Harness</option>
              <option value="e2e" className="bg-[#0c1017]">E2E</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors flex items-center gap-1.5 shadow-[0_0_12px_rgba(16,185,129,0.2)]"
          >
            <IconPlus size={15} stroke={2.5} />
            Add Task
          </button>
        </div>
      </div>

      {/* Kanban Board Columns Viewport */}
      <div className="flex-1 flex gap-4 overflow-x-auto pb-4 custom-scrollbar">
        {columns.map((col) => (
          <div
            key={col.stage}
            className="w-72 min-w-[280px] rounded-2xl bg-[#0c1017] border border-white/6 flex flex-col overflow-hidden"
          >
            {/* Column Header */}
            <div className="px-3.5 py-2.5 border-b border-white/6 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: col.color }} />
                <span className="text-xs font-bold text-slate-200">{col.label}</span>
              </div>
              <span className="text-[11px] font-mono text-slate-400 bg-white/4 px-1.5 py-0.5 rounded">
                {col.items.length}
              </span>
            </div>

            {/* Task Cards List */}
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 custom-scrollbar">
              {col.items.map((task) => {
                const prev = getPrevStage(task.stage);
                const next = getNextStage(task.stage);

                return (
                  <div
                    key={task.id}
                    className="p-3 rounded-xl bg-[#07090e] border border-white/6 hover:border-emerald-500/30 transition-all space-y-2 group"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-xs font-semibold text-slate-100 leading-snug">{task.title}</h4>
                      <span
                        className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border shrink-0 ${
                          PRIORITY_COLORS[task.priority]
                        }`}
                      >
                        {task.priority}
                      </span>
                    </div>

                    {task.description && (
                      <p className="text-[11px] text-slate-400 leading-relaxed line-clamp-3">
                        {task.description}
                      </p>
                    )}

                    <div className="flex items-center justify-between pt-1 border-t border-white/4 text-[10px]">
                      <div className="flex items-center gap-1 flex-wrap">
                        {task.tags.map((t) => (
                          <span key={t} className="px-1.5 py-0.5 rounded bg-white/4 text-slate-400 font-mono">
                            #{t}
                          </span>
                        ))}
                      </div>

                      <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
                        {prev && (
                          <button
                            type="button"
                            onClick={() => moveTask(task.id, prev)}
                            title={`Move to ${prev}`}
                            className="p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-white/5"
                          >
                            <IconArrowLeft size={13} />
                          </button>
                        )}
                        {next && (
                          <button
                            type="button"
                            onClick={() => moveTask(task.id, next)}
                            title={`Move to ${next}`}
                            className="p-1 rounded text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10"
                          >
                            <IconArrowRight size={13} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => removeTask(task.id)}
                          title="Delete Task"
                          className="p-1 rounded text-slate-400 hover:text-red-400 hover:bg-red-500/10"
                        >
                          <IconTrash size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              {col.items.length === 0 && (
                <div className="p-6 text-center text-xs text-slate-600 border border-dashed border-white/4 rounded-xl">
                  No tasks
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Add Task Modal */}
      {isAddModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setIsAddModalOpen(false)}
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[#0c1017] border border-white/10 p-5 shadow-2xl space-y-4"
          >
            <h3 className="text-sm font-bold text-slate-100">Add Autonomous Task</h3>
            <form onSubmit={handleCreateTask} className="space-y-3">
              <div>
                <label className="text-xs text-slate-400 block mb-1">Task Title</label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Integrate Epistemic Memory Vector Store"
                  required
                  className="w-full bg-[#07090e] border border-white/8 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500/50"
                />
              </div>

              <div>
                <label className="text-xs text-slate-400 block mb-1">Description</label>
                <textarea
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Task requirements and invariants..."
                  rows={3}
                  className="w-full bg-[#07090e] border border-white/8 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500/50 resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Priority</label>
                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as TaskPriorityLevel)}
                    className="w-full bg-[#07090e] border border-white/8 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs text-slate-400 block mb-1">Tags (comma separated)</label>
                  <input
                    type="text"
                    value={newTags}
                    onChange={(e) => setNewTags(e.target.value)}
                    placeholder="core, ddd, api"
                    className="w-full bg-[#07090e] border border-white/8 rounded-xl px-3 py-1.5 text-xs text-slate-100 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-3 py-1.5 text-xs rounded-xl bg-white/5 hover:bg-white/10 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                >
                  Create Task
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
