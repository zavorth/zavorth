import type { JSX } from "solid-js";
import { createSignal, Show } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignButton } from "../ui/SovereignButton.tsx";
import { SovereignInput } from "../ui/SovereignInput.tsx";
import type { TaskPriority, WorkboardTask } from "./SovereignTaskCard.tsx";

export interface SovereignTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (task: Omit<WorkboardTask, "id">) => void;
  initialStatus?: WorkboardTask["status"];
}

export function SovereignTaskModal(props: SovereignTaskModalProps): JSX.Element {
  const [title, setTitle] = createSignal("");
  const [description, setDescription] = createSignal("");
  const [priority, setPriority] = createSignal<TaskPriority>("high");
  const [assignedAgent, setAssignedAgent] = createSignal("Zavorth Sovereign Arch");

  const handleSubmit = (e: Event) => {
    e.preventDefault();
    if (!title().trim()) return;

    props.onSubmit({
      title: title().trim(),
      description: description().trim() || "No description provided.",
      priority: priority(),
      status: props.initialStatus ?? "backlog",
      assignedAgent: assignedAgent(),
      agentAvatarTone: "emerald",
      progressPercent: 0,
      subtasksCompleted: 0,
      subtasksTotal: 1,
      tags: ["#mission", "#sovereign"],
    });

    setTitle("");
    setDescription("");
    props.onClose();
  };

  return (
    <Show when={props.isOpen}>
      <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md select-none sovereign-animate-fade-in">
        <div class="w-full max-w-lg rounded-3xl bg-[rgba(15,23,36,0.92)] backdrop-blur-2xl border border-[rgba(255,255,255,0.12)] p-6 shadow-[0_24px_48px_rgba(0,0,0,0.6)]">
          {/* Header */}
          <div class="flex items-center justify-between pb-4 mb-4 border-b border-white/5">
            <div class="flex items-center gap-2.5">
              <div class="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                <SovereignIcon name="plus" size={18} />
              </div>
              <div>
                <h3 class="text-base font-bold text-white tracking-tight">Create Sovereign Mission Task</h3>
                <p class="text-xs text-slate-400">Dispatch an autonomous work item to the Prism Board</p>
              </div>
            </div>

            <button
              type="button"
              onClick={props.onClose}
              class="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
            >
              <SovereignIcon name="trash" size={16} />
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} class="space-y-4">
            <div>
              <label class="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                Task Title
              </label>
              <SovereignInput
                value={title()}
                onInput={setTitle}
                placeholder="e.g. Audit WebSocket reconnect backoff policy"
              />
            </div>

            <div>
              <label class="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                Description / Mission Objective
              </label>
              <textarea
                rows={3}
                value={description()}
                onInput={(e) => setDescription(e.currentTarget.value)}
                placeholder="Specify execution goals, invariants, and acceptance criteria..."
                class="w-full bg-[rgba(15,23,36,0.7)] text-sm text-slate-100 placeholder:text-slate-500 rounded-xl border border-[rgba(255,255,255,0.08)] p-3 outline-none focus:border-emerald-500/45 focus:ring-2 focus:ring-emerald-500/20 resize-none"
              />
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                  Priority
                </label>
                <select
                  value={priority()}
                  onChange={(e) => setPriority(e.currentTarget.value as TaskPriority)}
                  class="w-full bg-[rgba(15,23,36,0.7)] text-sm text-slate-200 rounded-xl border border-[rgba(255,255,255,0.08)] p-2.5 outline-none focus:border-emerald-500/40"
                >
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>

              <div>
                <label class="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                  Assigned Agent
                </label>
                <select
                  value={assignedAgent()}
                  onChange={(e) => setAssignedAgent(e.currentTarget.value)}
                  class="w-full bg-[rgba(15,23,36,0.7)] text-sm text-slate-200 rounded-xl border border-[rgba(255,255,255,0.08)] p-2.5 outline-none focus:border-emerald-500/40"
                >
                  <option value="Zavorth Sovereign Arch">Zavorth Sovereign Arch</option>
                  <option value="Clean-Room Refactor Bot">Clean-Room Refactor Bot</option>
                  <option value="Playwright Verifier">Playwright Verifier</option>
                </select>
              </div>
            </div>

            {/* Actions */}
            <div class="flex items-center justify-end gap-2 pt-4 border-t border-white/5">
              <SovereignButton variant="glass" size="md" onClick={props.onClose}>
                Cancel
              </SovereignButton>
              <SovereignButton variant="emerald" size="md" icon="check" type="submit">
                Create Task
              </SovereignButton>
            </div>
          </form>
        </div>
      </div>
    </Show>
  );
}
