import type { JSX } from "solid-js";
import { For, Show } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";

export type TaskPriority = "critical" | "high" | "medium" | "low";

export interface WorkboardTask {
  id: string;
  title: string;
  description: string;
  priority: TaskPriority;
  status: "backlog" | "in_flight" | "review" | "completed";
  assignedAgent: string;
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
  return (
    <div onClick={props.onClick} class="sv-task-card">
      <div class="sv-task-card-title">{props.task.title}</div>
      <div class="sv-task-card-desc">{props.task.description}</div>

      <div class="sv-task-card-footer">
        <div class="sv-task-tags">
          <For each={props.task.tags.slice(0, 2)}>
            {(tag) => <span class="sv-task-tag">{tag}</span>}
          </For>
        </div>

        <div class="sv-task-assignee">
          <span>{props.task.assignedAgent}</span>
        </div>
      </div>
    </div>
  );
}
