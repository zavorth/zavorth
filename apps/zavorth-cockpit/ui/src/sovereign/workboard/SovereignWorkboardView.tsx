import type { JSX } from "solid-js";
import { createSignal, For } from "solid-js";
import { SovereignShellLayout } from "../shell/SovereignShellLayout.tsx";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignKanbanColumn, type KanbanColumnDef } from "./SovereignKanbanColumn.tsx";
import { SovereignTaskModal } from "./SovereignTaskModal.tsx";
import type { WorkboardTask } from "./SovereignTaskCard.tsx";

export function SovereignWorkboardView(): JSX.Element {
  const [activeFilter, setActiveFilter] = createSignal<"all" | "active" | "completed">("all");
  const [modalOpen, setModalOpen] = createSignal(false);
  const [selectedColumnForAdd, setSelectedColumnForAdd] = createSignal<WorkboardTask["status"]>("backlog");

  // Refined, spacious, uncluttered task set (1 card per column)
  const [tasks, setTasks] = createSignal<WorkboardTask[]>([
    {
      id: "task-1",
      title: "Clean-Room Phase 0: Foundation Architecture",
      description: "Establish refined obsidian palette, collapsible dual sidebar, and clean typography contracts.",
      priority: "high",
      status: "completed",
      assignedAgent: "Zavorth Arch",
      progressPercent: 100,
      subtasksCompleted: 4,
      subtasksTotal: 4,
      tags: ["#architecture", "#foundation"],
    },
    {
      id: "task-2",
      title: "Clean-Room Phase 1: Sovereign Chat & Workboard",
      description: "Implement high-fidelity minimal chat with floating composer and unbloated Kanban matrix.",
      priority: "critical",
      status: "in_flight",
      assignedAgent: "Zavorth Arch",
      progressPercent: 90,
      subtasksCompleted: 5,
      subtasksTotal: 6,
      tags: ["#chat", "#workboard"],
    },
    {
      id: "task-3",
      title: "Domain Model Event Bus & Audit Pipeline",
      description: "Persist domain events into atomic transactional audit trails with cryptographic hash verification.",
      priority: "high",
      status: "review",
      assignedAgent: "Refactor Bot",
      progressPercent: 95,
      subtasksCompleted: 4,
      subtasksTotal: 4,
      tags: ["#ddd", "#event-bus"],
    },
    {
      id: "task-4",
      title: "Autonomous Agent Fleet Discovery Service",
      description: "Multi-agent task distribution queue with real-time capability matrix and backpressure monitoring.",
      priority: "medium",
      status: "backlog",
      assignedAgent: "Fleet Coordinator",
      progressPercent: 20,
      subtasksCompleted: 1,
      subtasksTotal: 5,
      tags: ["#fleet", "#orchestration"],
    },
  ]);

  const filteredTasks = () => {
    const f = activeFilter();
    if (f === "active") {
      return tasks().filter((t) => t.status === "in_flight" || t.status === "review");
    }
    if (f === "completed") {
      return tasks().filter((t) => t.status === "completed");
    }
    return tasks();
  };

  const columns = (): KanbanColumnDef[] => [
    {
      id: "backlog",
      title: "Backlog",
      icon: "clock",
      tasks: filteredTasks().filter((t) => t.status === "backlog"),
    },
    {
      id: "in_flight",
      title: "In Flight",
      icon: "zap",
      tasks: filteredTasks().filter((t) => t.status === "in_flight"),
    },
    {
      id: "review",
      title: "In Review",
      icon: "shield",
      tasks: filteredTasks().filter((t) => t.status === "review"),
    },
    {
      id: "completed",
      title: "Completed",
      icon: "check",
      tasks: filteredTasks().filter((t) => t.status === "completed"),
    },
  ];

  const handleOpenAddModal = (status: WorkboardTask["status"] = "backlog") => {
    setSelectedColumnForAdd(status);
    setModalOpen(true);
  };

  const handleCreateTask = (newTask: Omit<WorkboardTask, "id">) => {
    const created: WorkboardTask = {
      ...newTask,
      id: `task-${Date.now()}`,
    };
    setTasks((prev) => [...prev, created]);
  };

  const handleNavigate = (path: string) => {
    if (path === "/" || path === "/workboard") {
      window.history.pushState({}, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
    } else {
      window.location.assign(path);
    }
  };

  return (
    <SovereignShellLayout
      currentPath="/workboard"
      onNavigate={handleNavigate}
    >
      <div class="sv-workboard-page">
        {/* Header */}
        <header class="sv-workboard-header">
          <div class="sv-workboard-title-group">
            <span class="sv-workboard-title">Prism Workboard</span>

            <div class="sv-filter-group">
              <button
                type="button"
                class={`sv-filter-btn ${activeFilter() === "all" ? "sv-active" : ""}`}
                onClick={() => setActiveFilter("all")}
              >
                All Tasks
              </button>
              <button
                type="button"
                class={`sv-filter-btn ${activeFilter() === "active" ? "sv-active" : ""}`}
                onClick={() => setActiveFilter("active")}
              >
                Active
              </button>
              <button
                type="button"
                class={`sv-filter-btn ${activeFilter() === "completed" ? "sv-active" : ""}`}
                onClick={() => setActiveFilter("completed")}
              >
                Completed
              </button>
            </div>
          </div>

          <div>
            <button
              type="button"
              class="sv-btn-new-task"
              onClick={() => handleOpenAddModal("backlog")}
            >
              <SovereignIcon name="plus" size={13} />
              <span>New Task</span>
            </button>
          </div>
        </header>

        {/* Kanban Board (Spacious, Uncluttered) */}
        <div class="sv-workboard-scroll">
          <For each={columns()}>
            {(col) => (
              <SovereignKanbanColumn
                column={col}
                onAddTask={handleOpenAddModal}
              />
            )}
          </For>
        </div>
      </div>

      <SovereignTaskModal
        isOpen={modalOpen()}
        onClose={() => setModalOpen(false)}
        onSubmit={handleCreateTask}
        initialStatus={selectedColumnForAdd()}
      />
    </SovereignShellLayout>
  );
}
