import type { JSX } from "solid-js";
import { createSignal, For } from "solid-js";
import { SovereignShellLayout } from "../shell/SovereignShellLayout.tsx";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignButton } from "../ui/SovereignButton.tsx";
import { SovereignKanbanColumn, type KanbanColumnDef } from "./SovereignKanbanColumn.tsx";
import { SovereignTaskModal } from "./SovereignTaskModal.tsx";
import type { WorkboardTask } from "./SovereignTaskCard.tsx";

export function SovereignWorkboardView(): JSX.Element {
  const [searchQuery, setSearchQuery] = createSignal("");
  const [modalOpen, setModalOpen] = createSignal(false);
  const [selectedColumnForAdd, setSelectedColumnForAdd] = createSignal<WorkboardTask["status"]>("backlog");

  const [tasks, setTasks] = createSignal<WorkboardTask[]>([
    {
      id: "task-1",
      title: "Clean-Room Phase 0: Sovereign Foundation & Shell Layout",
      description: "Establish Apple Liquid Glass tokens, deep obsidian palette, responsive collapsible sidebar, topbar HUD, and micro-animations.",
      priority: "critical",
      status: "completed",
      assignedAgent: "Zavorth Sovereign Arch",
      agentAvatarTone: "emerald",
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
      agentAvatarTone: "emerald",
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
      assignedAgent: "Clean-Room Refactor Bot",
      agentAvatarTone: "teal",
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
      assignedAgent: "Clean-Room Refactor Bot",
      agentAvatarTone: "teal",
      progressPercent: 95,
      subtasksCompleted: 4,
      subtasksTotal: 4,
      tags: ["#ddd", "#event-bus", "#audit"],
    },
    {
      id: "task-5",
      title: "Playwright Headless UI Visual Regression Verification",
      description: "Automated 1440x900 viewport visual capture and similarity verification against design benchmarks.",
      priority: "critical",
      status: "in_flight",
      assignedAgent: "Playwright Verifier",
      agentAvatarTone: "emerald",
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
      agentAvatarTone: "emerald",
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
      assignedAgent: "Clean-Room Refactor Bot",
      agentAvatarTone: "teal",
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
      agentAvatarTone: "emerald",
      progressPercent: 0,
      subtasksCompleted: 0,
      subtasksTotal: 4,
      tags: ["#subagents", "#tree-view"],
    },
  ]);

  const filteredTasks = () => {
    const q = searchQuery().toLowerCase().trim();
    if (!q) return tasks();
    return tasks().filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.tags.some((tag) => tag.toLowerCase().includes(q)),
    );
  };

  const columns = (): KanbanColumnDef[] => [
    {
      id: "backlog",
      title: "Backlog / Queued",
      icon: "clock",
      tone: "glass",
      tasks: filteredTasks().filter((t) => t.status === "backlog"),
    },
    {
      id: "in_flight",
      title: "In Flight / Active",
      icon: "zap",
      tone: "teal",
      tasks: filteredTasks().filter((t) => t.status === "in_flight"),
    },
    {
      id: "review",
      title: "Review / Verification",
      icon: "shield",
      tone: "amber",
      tasks: filteredTasks().filter((t) => t.status === "review"),
    },
    {
      id: "completed",
      title: "Completed / Deployed",
      icon: "check",
      tone: "emerald",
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

  const totalCount = () => tasks().length;
  const inFlightCount = () => tasks().filter((t) => t.status === "in_flight").length;
  const reviewCount = () => tasks().filter((t) => t.status === "review").length;
  const completedCount = () => tasks().filter((t) => t.status === "completed").length;

  return (
    <SovereignShellLayout
      currentPath="/workboard"
      onNavigate={handleNavigate}
      title="Prism Workboard"
      subtitle="Autonomous Task Matrix"
      activeModel="Gemini 2.5 Pro Sovereign"
      onNewSession={() => handleOpenAddModal("backlog")}
    >
      <div class="sv-workboard-page">
        {/* Metric Cards Grid */}
        <div class="sv-metrics-row">
          <div class="sv-metric-card">
            <div class="sv-metric-icon-box" style={{ background: "rgba(255,255,255,0.04)", color: "#cbd5e1" }}>
              <SovereignIcon name="workboard" size={18} />
            </div>
            <div>
              <div class="sv-metric-label">Total Tasks</div>
              <div class="sv-metric-val">{totalCount()}</div>
            </div>
          </div>

          <div class="sv-metric-card">
            <div class="sv-metric-icon-box" style={{ background: "rgba(20,184,166,0.15)", color: "#2dd4bf" }}>
              <SovereignIcon name="zap" size={18} />
            </div>
            <div>
              <div class="sv-metric-label" style={{ color: "#2dd4bf" }}>In Flight</div>
              <div class="sv-metric-val">{inFlightCount()}</div>
            </div>
          </div>

          <div class="sv-metric-card">
            <div class="sv-metric-icon-box" style={{ background: "rgba(245,158,11,0.15)", color: "#fbbf24" }}>
              <SovereignIcon name="shield" size={18} />
            </div>
            <div>
              <div class="sv-metric-label" style={{ color: "#fbbf24" }}>Verification</div>
              <div class="sv-metric-val">{reviewCount()}</div>
            </div>
          </div>

          <div class="sv-metric-card">
            <div class="sv-metric-icon-box" style={{ background: "rgba(16,185,129,0.15)", color: "#34d399" }}>
              <SovereignIcon name="check" size={18} />
            </div>
            <div>
              <div class="sv-metric-label" style={{ color: "#34d399" }}>Completed</div>
              <div class="sv-metric-val" style={{ color: "#34d399" }}>{completedCount()}</div>
            </div>
          </div>

          <div class="sv-metric-card">
            <div class="sv-metric-icon-box" style={{ background: "rgba(99,102,241,0.15)", color: "#818cf8" }}>
              <SovereignIcon name="pulse" size={18} />
            </div>
            <div>
              <div class="sv-metric-label" style={{ color: "#818cf8" }}>Velocity</div>
              <div class="sv-metric-val">94.8%</div>
            </div>
          </div>
        </div>

        {/* Toolbar */}
        <div class="sv-workboard-toolbar">
          <div style={{ width: "320px", position: "relative" }}>
            <input
              type="text"
              value={searchQuery()}
              onInput={(e) => setSearchQuery(e.currentTarget.value)}
              placeholder="Filter tasks by name, tag, or keyword..."
              style={{ width: "100%", padding: "8px 12px", "padding-left": "32px", "border-radius": "10px", background: "rgba(15,23,36,0.7)", border: "1px solid rgba(255,255,255,0.08)", color: "#ffffff", "font-size": "13px", outline: "none", "box-sizing": "border-box" }}
            />
            <div style={{ position: "absolute", left: "10px", top: "10px", color: "#64748b" }}>
              <SovereignIcon name="search" size={14} />
            </div>
          </div>

          <div style={{ display: "flex", gap: "8px" }}>
            <SovereignButton variant="glass" size="md" icon="filter">
              Filter
            </SovereignButton>
            <SovereignButton variant="emerald" size="md" icon="plus" onClick={() => handleOpenAddModal("backlog")}>
              New Task
            </SovereignButton>
          </div>
        </div>

        {/* Kanban Board */}
        <div class="sv-kanban-board">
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
