import type { JSX } from "solid-js";
import { For, Show } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignBadge, type BadgeTone } from "../ui/SovereignBadge.tsx";

export type TaskPriority = "critical" | "high" | "medium" | "low";

export interface WorkboardTask {
  id: string;
  title: string;
  description: string;
  priority: TaskPriority;
  status: "backlog" | "in_flight" | "review" | "completed";
  assignedAgent: string;
  agentAvatarTone: BadgeTone;
  progressPercent: number;
  subtasksCompleted: number;
  subtasksTotal: number;
  tags: string[];
  dueDate?: string;
}

export interface SovereignTaskCardProps {
  task: WorkboardTask;
  onClick?: () => void;
}

export function SovereignTaskCard(props: SovereignTaskCardProps): JSX.Element {
  const priorityConfig: Record<TaskPriority, { tone: BadgeTone; label: string }> = {
    critical: { tone: "rose", label: "Critical" },
    high: { tone: "amber", label: "High" },
    medium: { tone: "teal", label: "Medium" },
    low: { tone: "glass", label: "Low" },
  };

  const priority = () => priorityConfig[props.task.priority];

  return (
    <div
      onClick={props.onClick}
      class="sovereign-glass-panel p-4 mb-3 rounded-2xl bg-[rgba(15,23,36,0.7)] hover:bg-[rgba(22,33,51,0.8)] border border-[rgba(255,255,255,0.07)] hover:border-emerald-500/35 hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgba(16,185,129,0.12)] transition-all duration-200 cursor-pointer select-none group"
    >
      {/* Top Meta: Priority + Assignee */}
      <div class="flex items-center justify-between mb-2.5">
        <SovereignBadge tone={priority().tone} pulse={props.task.priority === "critical"}>
          {priority().label}
        </SovereignBadge>

        <div class="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/5 text-[11px] text-slate-300">
          <span class="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          <span class="truncate max-w-[100px]">{props.task.assignedAgent}</span>
        </div>
      </div>

      {/* Task Title & Summary */}
      <h4 class="text-sm font-semibold text-white group-hover:text-emerald-300 transition-colors tracking-tight mb-1.5">
        {props.task.title}
      </h4>
      <p class="text-xs text-slate-400 leading-relaxed mb-3 line-clamp-2">
        {props.task.description}
      </p>

      {/* Progress Bar */}
      <div class="w-full bg-slate-800/80 rounded-full h-1.5 mb-3 overflow-hidden">
        <div
          class="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-300 rounded-full"
          style={{ width: `${props.task.progressPercent}%` }}
        />
      </div>

      {/* Footer Meta: Tags + Subtask Checklist */}
      <div class="flex items-center justify-between pt-2 border-t border-[rgba(255,255,255,0.04)] text-[11px] text-slate-400">
        <div class="flex items-center gap-1.5 overflow-hidden">
          <For each={props.task.tags.slice(0, 2)}>
            {(tag) => (
              <span class="px-1.5 py-0.5 rounded bg-white/[0.03] text-slate-400 font-mono text-[10px]">
                {tag}
              </span>
            )}
          </For>
        </div>

        <div class="flex items-center gap-1 font-mono text-[10px] text-slate-400">
          <SovereignIcon name="check" size={12} class="text-emerald-400" />
          <span>
            {props.task.subtasksCompleted}/{props.task.subtasksTotal}
          </span>
        </div>
      </div>
    </div>
  );
}
