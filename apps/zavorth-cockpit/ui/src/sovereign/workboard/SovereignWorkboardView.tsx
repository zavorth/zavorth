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

  const [tasks, setTasks] = createSignal<WorkboardTask[]>([
    {
      id: "task-1",
      title: "Clean-Room Phase 0: Sovereign Foundation & Shell Layout",
      description: "Establish refined obsidian palette, collapsible sidebar, desktop layout, and clean typography.",
      priority: "critical",
      status: "completed",
      assignedAgent: "Zavorth Sovereign Arch",
      progressPercent: 100,
      subtasksCompleted: 4,
      subtasksTotal: 4,
      tags: ["#clean-room", "#foundation", "#shell"],
    },
    {
      id: "task-2",
      title: "Clean-Room Phase 1: Sovereign Mission Chat & Workboard",
      description: "Implement high-fidelity Mission Chat with tool execution accordions, floating composer, and Prism Workboard matrix.",
      priority: "critical",
      status: "in_flight",
      assignedAgent: "Zavorth Sovereign Arch",
      progressPercent: 85,
      subtasksCompleted: 5,
      subtasksTotal: 6,
      tags: ["#chat", "#workboard", "#kanban"],
    },
    {
      id: "task-3",
      title: "WebSocket Gateway RPC Streaming Adapter",
      description: "Wire reactive telemetry streams from @zavorth/gateway-protocol into the sovereign live status indicators.",
      priority: "high",
      status: "in_flight",
      assignedAgent: "Refactor Bot",
      progressPercent: 60,
      subtasksCompleted: 3,
      subtasksTotal: 5,
      tags: ["#gateway", "#rpc", "#telemetry"],
    },
    {
      id: "task-4",
      title: "Domain Model Event Bus & Audit Logging",
      description: "Persist domain events into atomic transactional audit trails with cryptographic hash verification.",
      priority: "high",
      status: "review",
      assignedAgent: "Refactor Bot",
      progressPercent: 95,
      subtasksCompleted: 4,
      subtasksTotal: 4,
      tags: ["#ddd", "#event-bus", "#audit"],
    },
    {
      id: "task-5",
      title: "Playwright Headless UI Visual Verification",
      description: "Automated 1440x900 viewport visual capture and benchmark verification.",
      priority: "critical",
      status: "in_flight",
      assignedAgent: "Playwright Verifier",
      progressPercent: 75,
      subtasksCompleted: 3,
      subtasksTotal: 4,
      tags: ["#playwright", "#visual-qa", "#e2e"],
    },
    {
      id: "task-6",
      title: "Autonomous Agent Fleet Discovery & Load Balancing",
      description: "Multi-agent task distribution queue with real-time capability matrix and backpressure monitoring.",
      priority: "medium",
      status: "backlog",
      assignedAgent: "Zavorth Sovereign Arch",
      progressPercent: 20,
      subtasksCompleted: 1,
      subtasksTotal: 5,
      tags: ["#agents", "#fleet", "#orchestration"],
    },
    {
      id: "task-7",
      title: "Zero-Knowledge Local Key Vault & Encryption",
      description: "AES-GCM encryption adapter for agent secrets, token rotation, and hardware security enclave integration.",
      priority: "medium",
      status: "backlog",
      assignedAgent: "Refactor Bot",
      progressPercent: 0,
      subtasksCompleted: 0,
      subtasksTotal: 3,
      tags: ["#security", "#vault", "#crypto"],
    },
    {
      id: "task-8",
      title: "Dynamic Subagent Spawn & Tree Narration View",
      description: "Visual hierarchical tree graph displaying live subagent delegations and intermediate progress telemetry.",
      priority: "low",
      status: "backlog",
      assignedAgent: "Playwright Verifier",
      progressPercent: 0,
      subtasksCompleted: 0,
      subtasksTotal: 4,
      tags: ["#subagents", "#tree-view"],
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
        {/* Board Header */}
        <header class="sv-workboard-header">
          <div class="sv-workboard-header-left">
            <span class="sv-workboard-title">Prism Workboard</span>

            <div class="sv-workboard-filter-tabs">
              <button
                type="button"
                class={`sv-filter-tab ${activeFilter() === "all" ? "sv-active" : ""}`}
                onClick={() => setActiveFilter("all")}
              >
                All Tasks
              </button>
              <button
                type="button"
                class={`sv-filter-tab ${activeFilter() === "active" ? "sv-active" : ""}`}
                onClick={() => setActiveFilter("active")}
              >
                Active
              </button>
              <button
                type="button"
                class={`sv-filter-tab ${activeFilter() === "completed" ? "sv-active" : ""}`}
                onClick={() => setActiveFilter("completed")}
              >
                Completed
              </button>
            </div>
          </div>

          <div>
            <button
              type="button"
              class="sv-btn sv-btn-primary"
              onClick={() => handleOpenAddModal("backlog")}
            >
              <SovereignIcon name="plus" size={13} />
              <span>New Task</span>
            </button>
          </div>
        </header>

        {/* Kanban Board Content */}
        <div class="sv-workboard-content">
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
