import type { JSX } from "solid-js";
import { createSignal, Show } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignButton } from "../ui/SovereignButton.tsx";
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
      <div class="sv-modal-backdrop">
        <div class="sv-modal-box">
          <div style={{ display: "flex", "align-items": "center", "justify-content": "space-between", "border-bottom": "1px solid rgba(255,255,255,0.06)", "padding-bottom": "12px" }}>
            <div style={{ display: "flex", "align-items": "center", gap: "10px" }}>
              <div style={{ padding: "8px", "border-radius": "10px", background: "rgba(16,185,129,0.15)", color: "#34d399" }}>
                <SovereignIcon name="plus" size={16} />
              </div>
              <div>
                <h3 style={{ margin: 0, "font-size": "15px", "font-weight": "700", color: "#ffffff" }}>Create Sovereign Task</h3>
                <span style={{ "font-size": "12px", color: "#64748b" }}>Dispatch an autonomous work item to the Prism Board</span>
              </div>
            </div>

            <button
              type="button"
              onClick={props.onClose}
              style={{ background: "transparent", border: "none", color: "#64748b", cursor: "pointer", padding: "4px" }}
            >
              <SovereignIcon name="trash" size={16} />
            </button>
          </div>

          <form onSubmit={handleSubmit} style={{ display: "flex", "flex-direction": "column", gap: "12px" }}>
            <div>
              <label style={{ display: "block", "font-size": "11px", "font-weight": "600", "text-transform": "uppercase", color: "#94a3b8", "margin-bottom": "6px" }}>
                Task Title
              </label>
              <input
                type="text"
                value={title()}
                onInput={(e) => setTitle(e.currentTarget.value)}
                placeholder="e.g. Audit WebSocket reconnect backoff policy"
                style={{ width: "100%", padding: "10px 12px", "border-radius": "10px", background: "rgba(0,0,0,0.4)", border: "1px solid rgba(255,255,255,0.1)", color: "#ffffff", "font-size": "13px", outline: "none", "box-sizing": "border-box" }}
              />
            </div>

            <div>
              <label style={{ display: "block", "font-size": "11px", "font-weight": "600", "text-transform": "uppercase", color: "#94a3b8", "margin-bottom": "6px" }}>
                Description
              </label>
              <textarea
                rows={3}
                value={description()}
                onInput={(e) => setDescription(e.currentTarget.value)}
                placeholder="Specify execution goals and acceptance criteria..."
                style={{ width: "100%", padding: "10px 12px", "border-radius": "10px", background: "rgba(0,0,0,0.4)", border: "1px solid rgba(255,255,255,0.1)", color: "#ffffff", "font-size": "13px", outline: "none", resize: "none", "box-sizing": "border-box" }}
              />
            </div>

            <div style={{ display: "grid", "grid-template-columns": "1fr 1fr", gap: "12px" }}>
              <div>
                <label style={{ display: "block", "font-size": "11px", "font-weight": "600", "text-transform": "uppercase", color: "#94a3b8", "margin-bottom": "6px" }}>
                  Priority
                </label>
                <select
                  value={priority()}
                  onChange={(e) => setPriority(e.currentTarget.value as TaskPriority)}
                  style={{ width: "100%", padding: "8px 10px", "border-radius": "8px", background: "rgba(0,0,0,0.4)", border: "1px solid rgba(255,255,255,0.1)", color: "#ffffff", "font-size": "12px" }}
                >
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", "font-size": "11px", "font-weight": "600", "text-transform": "uppercase", color: "#94a3b8", "margin-bottom": "6px" }}>
                  Assigned Agent
                </label>
                <select
                  value={assignedAgent()}
                  onChange={(e) => setAssignedAgent(e.currentTarget.value)}
                  style={{ width: "100%", padding: "8px 10px", "border-radius": "8px", background: "rgba(0,0,0,0.4)", border: "1px solid rgba(255,255,255,0.1)", color: "#ffffff", "font-size": "12px" }}
                >
                  <option value="Zavorth Sovereign Arch">Zavorth Sovereign Arch</option>
                  <option value="Clean-Room Refactor Bot">Clean-Room Refactor Bot</option>
                  <option value="Playwright Verifier">Playwright Verifier</option>
                </select>
              </div>
            </div>

            <div style={{ display: "flex", "justify-content": "flex-end", gap: "10px", "margin-top": "8px", "padding-top": "12px", "border-top": "1px solid rgba(255,255,255,0.06)" }}>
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
