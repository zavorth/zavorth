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
    <div class="sv-kanban-lane">
      <div class="sv-lane-header">
        <div class="sv-lane-title-group">
          <SovereignIcon name={props.column.icon} size={15} color="#94a3b8" />
          <span>{props.column.title}</span>
          <SovereignBadge tone={props.column.tone}>
            {props.column.tasks.length}
          </SovereignBadge>
        </div>

        <button
          type="button"
          onClick={() => props.onAddTask?.(props.column.id)}
          title={`Add task to ${props.column.title}`}
          style={{
            background: "transparent",
            border: "none",
            color: "#64748b",
            cursor: "pointer",
            padding: "2px",
            display: "flex",
          }}
        >
          <SovereignIcon name="plus" size={14} />
        </button>
      </div>

      <div class="sv-lane-cards-scroll">
        <For
          each={props.column.tasks}
          fallback={
            <div style={{ height: "100px", display: "flex", "flex-direction": "column", "align-items": "center", "justify-content": "center", border: "1px dashed rgba(255,255,255,0.08)", "border-radius": "12px", color: "#64748b", "font-size": "12px" }}>
              <span>No tasks in this lane</span>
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
