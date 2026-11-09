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
    <div onClick={props.onClick} class="sv-task-card">
      <div style={{ display: "flex", "align-items": "center", "justify-content": "space-between" }}>
        <SovereignBadge tone={priority().tone} pulse={props.task.priority === "critical"}>
          {priority().label}
        </SovereignBadge>

        <div style={{ display: "flex", "align-items": "center", gap: "6px", "font-size": "11px", color: "#94a3b8" }}>
          <span style={{ width: "6px", height: "6px", "border-radius": "50%", background: "#10b981" }} />
          <span>{props.task.assignedAgent}</span>
        </div>
      </div>

      <h4 class="sv-task-title">{props.task.title}</h4>
      <p class="sv-task-desc">{props.task.description}</p>

      <div class="sv-progress-track">
        <div class="sv-progress-fill" style={{ width: `${props.task.progressPercent}%` }} />
      </div>

      <div class="sv-task-footer">
        <div style={{ display: "flex", gap: "6px" }}>
          <For each={props.task.tags.slice(0, 2)}>
            {(tag) => (
              <span style={{ padding: "2px 6px", "border-radius": "4px", background: "rgba(255,255,255,0.04)", "font-size": "10px", "font-family": "monospace", color: "#64748b" }}>
                {tag}
              </span>
            )}
          </For>
        </div>

        <div style={{ display: "flex", "align-items": "center", gap: "4px", "font-family": "monospace", "font-size": "11px" }}>
          <SovereignIcon name="check" size={12} color="#10b981" />
          <span>{props.task.subtasksCompleted}/{props.task.subtasksTotal}</span>
        </div>
      </div>
    </div>
  );
}
