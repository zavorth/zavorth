import type { JSX } from "solid-js";
import { For } from "solid-js";
import { SovereignIcon, type IconName } from "../ui/SovereignIcon.tsx";
import { SovereignTaskCard, type WorkboardTask } from "./SovereignTaskCard.tsx";

export interface KanbanColumnDef {
  id: "backlog" | "in_flight" | "review" | "completed";
  title: string;
  icon: IconName;
  tasks: WorkboardTask[];
}

export interface SovereignKanbanColumnProps {
  column: KanbanColumnDef;
  onAddTask?: (status: WorkboardTask["status"]) => void;
  onCardClick?: (task: WorkboardTask) => void;
}

export function SovereignKanbanColumn(props: SovereignKanbanColumnProps): JSX.Element {
  return (
    <div class="sv-kanban-col">
      <div class="sv-kanban-col-header">
        <div class="sv-kanban-col-title-group">
          <SovereignIcon name={props.column.icon} size={14} />
          <span class="sv-kanban-col-title">{props.column.title}</span>
          <span class="sv-kanban-col-count">{props.column.tasks.length}</span>
        </div>

        <button
          type="button"
          class="sv-icon-btn"
          onClick={() => props.onAddTask?.(props.column.id)}
          title={`Add task to ${props.column.title}`}
        >
          <SovereignIcon name="plus" size={13} />
        </button>
      </div>

      <div class="sv-kanban-col-tasks">
        <For each={props.column.tasks}>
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
