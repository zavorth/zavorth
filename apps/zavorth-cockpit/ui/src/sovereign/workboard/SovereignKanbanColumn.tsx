import type { JSX } from "solid-js";
import { For, Show } from "solid-js";
import { SovereignIcon, type IconName } from "../ui/SovereignIcon.tsx";
import { SovereignBadge, type BadgeTone } from "../ui/SovereignBadge.tsx";
import { SovereignTaskCard, type WorkboardTask } from "./SovereignTaskCard.tsx";

export interface KanbanColumnDef {
  id: "backlog" | "in_flight" | "review" | "completed";
  title: string;
  icon: IconName;
  tone: BadgeTone;
  tasks: WorkboardTask[];
}

export interface SovereignKanbanColumnProps {
  column: KanbanColumnDef;
  onAddTask?: (status: WorkboardTask["status"]) => void;
  onCardClick?: (task: WorkboardTask) => void;
}

export function SovereignKanbanColumn(props: SovereignKanbanColumnProps): JSX.Element {
  return (
    <div class="flex-1 min-w-[280px] max-w-[340px] flex flex-col rounded-2xl bg-[rgba(10,16,26,0.6)] backdrop-blur-xl border border-[rgba(255,255,255,0.06)] p-3.5 h-full">
      {/* Column Header */}
      <div class="flex items-center justify-between pb-3 mb-3 border-b border-white/5 select-none">
        <div class="flex items-center gap-2">
          <div class="text-slate-300">
            <SovereignIcon name={props.column.icon} size={16} />
          </div>
          <span class="text-xs font-bold uppercase tracking-wider text-slate-200">
            {props.column.title}
          </span>
          <SovereignBadge tone={props.column.tone}>
            {props.column.tasks.length}
          </SovereignBadge>
        </div>

        <button
          type="button"
          onClick={() => props.onAddTask?.(props.column.id)}
          title={`Add task to ${props.column.title}`}
          class="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
        >
          <SovereignIcon name="plus" size={14} />
        </button>
      </div>

      {/* Column Cards Stream */}
      <div class="flex-1 overflow-y-auto pr-1 space-y-2">
        <For
          each={props.column.tasks}
          fallback={
            <div class="h-32 flex flex-col items-center justify-center text-center p-4 border border-dashed border-white/5 rounded-xl">
              <span class="text-xs text-slate-500 font-medium">No tasks in this lane</span>
              <span class="text-[10px] text-slate-600 mt-0.5">Click + to add a mission task</span>
            </div>
          }
        >
          {(task) => (
            <SovereignTaskCard
              task={task}
              onClick={() => props.onCardClick?.(task)}
            />
          )}
        </For>
      </div>
    </div>
  );
}
