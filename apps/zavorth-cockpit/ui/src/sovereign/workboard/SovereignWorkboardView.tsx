import type { JSX } from "solid-js";
import { createSignal, For } from "solid-js";
import { SovereignShellLayout } from "../shell/SovereignShellLayout.tsx";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignButton } from "../ui/SovereignButton.tsx";
import { SovereignBadge } from "../ui/SovereignBadge.tsx";
import { SovereignInput } from "../ui/SovereignInput.tsx";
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

  // Metric computations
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
      <div class="flex-1 flex flex-col h-full overflow-hidden p-6 md:p-8">
        {/* Top Metric Stats Summary Chips */}
        <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3.5 mb-6 select-none">
          <div class="sovereign-glass-panel p-3.5 flex items-center gap-3">
            <div class="p-2.5 rounded-xl bg-white/[0.04] text-slate-300">
              <SovereignIcon name="workboard" size={18} />
            </div>
            <div>
              <span class="text-[11px] uppercase tracking-wider text-slate-400 font-semibold block">Total Tasks</span>
              <span class="text-lg font-bold text-white font-mono">{totalCount()}</span>
            </div>
          </div>

          <div class="sovereign-glass-panel p-3.5 flex items-center gap-3">
            <div class="p-2.5 rounded-xl bg-teal-500/15 text-teal-400 border border-teal-500/20">
              <SovereignIcon name="zap" size={18} />
            </div>
            <div>
              <span class="text-[11px] uppercase tracking-wider text-teal-400 font-semibold block">In Flight</span>
              <span class="text-lg font-bold text-white font-mono">{inFlightCount()}</span>
            </div>
          </div>

          <div class="sovereign-glass-panel p-3.5 flex items-center gap-3">
            <div class="p-2.5 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/20">
              <SovereignIcon name="shield" size={18} />
            </div>
            <div>
              <span class="text-[11px] uppercase tracking-wider text-amber-400 font-semibold block">Verification</span>
              <span class="text-lg font-bold text-white font-mono">{reviewCount()}</span>
            </div>
          </div>

          <div class="sovereign-glass-panel p-3.5 flex items-center gap-3">
            <div class="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">
              <SovereignIcon name="check" size={18} />
            </div>
            <div>
              <span class="text-[11px] uppercase tracking-wider text-emerald-400 font-semibold block">Completed</span>
              <span class="text-lg font-bold text-emerald-400 font-mono">{completedCount()}</span>
            </div>
          </div>

          <div class="hidden lg:flex sovereign-glass-panel p-3.5 items-center gap-3">
            <div class="p-2.5 rounded-xl bg-indigo-500/15 text-indigo-400 border border-indigo-500/20">
              <SovereignIcon name="pulse" size={18} />
            </div>
            <div>
              <span class="text-[11px] uppercase tracking-wider text-indigo-400 font-semibold block">Velocity</span>
              <span class="text-lg font-bold text-white font-mono">94.8%</span>
            </div>
          </div>
        </div>

        {/* Toolbar & Filter Bar */}
        <div class="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 mb-6 select-none">
          <div class="w-full sm:w-80">
            <SovereignInput
              value={searchQuery()}
              onInput={setSearchQuery}
              placeholder="Filter tasks by name, tag, or keyword..."
              icon="search"
              clearable={true}
            />
          </div>

          <div class="flex items-center gap-2">
            <SovereignButton variant="glass" size="md" icon="filter">
              Filter
            </SovereignButton>
            <SovereignButton variant="emerald" size="md" icon="plus" onClick={() => handleOpenAddModal("backlog")}>
              New Task
            </SovereignButton>
          </div>
        </div>

        {/* Kanban Matrix Layout */}
        <div class="flex-1 overflow-x-auto pb-4 flex gap-4 items-stretch">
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

      {/* Task Creation Modal */}
      <SovereignTaskModal
        isOpen={modalOpen()}
        onClose={() => setModalOpen(false)}
        onSubmit={handleCreateTask}
        initialStatus={selectedColumnForAdd()}
      />
    </SovereignShellLayout>
  );
}
