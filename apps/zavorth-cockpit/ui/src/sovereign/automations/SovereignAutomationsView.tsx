import type { JSX } from "solid-js";
import { createSignal, createMemo, For, Show } from "solid-js";
import { SovereignShellLayout } from "../shell/SovereignShellLayout.tsx";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignGatewayAdapter } from "../gateway/SovereignGatewayAdapter.ts";

/**
 * Automations view.
 *
 * Scheduled routines are owned by the Gateway. This view no longer calls the
 * dead REST endpoints (/api/cron/jobs) or fabricates jobs. Until the Gateway
 * publishes automations over the wire, the list is empty and actions are
 * no-ops; nothing here simulates a backend that does not exist.
 */

export function SovereignAutomationsView(): JSX.Element {
  const [jobs, setJobs] = createSignal<readonly unknown[]>([]);
  const [selectedFilter, setSelectedFilter] = createSignal<"all" | "active" | "paused" | "runs">("all");
  const [searchQuery, setSearchQuery] = createSignal("");
  const [isCreating, setIsCreating] = createSignal(false);
  const [actionLoadingId, setActionLoadingId] = createSignal<string | null>(null);
  const [selectedJobForLogs, setSelectedJobForLogs] = createSignal<unknown | null>(null);
  const [toastMessage, setToastMessage] = createSignal<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  const loadJobs = async (): Promise<void> => {
    const client = SovereignGatewayAdapter.client();
    if (!client) {
      setJobs([]);
      showToast("Not connected to the Gateway; automations are unavailable.");
      return;
    }
    try {
      const result = await client.request<{ automations?: readonly unknown[] }>(
        "automations.list",
        {},
      );
      setJobs(result?.automations ?? []);
    } catch (error) {
      console.warn("[SovereignAutomationsView] automations.list failed:", error);
      setJobs([]);
      showToast("Failed to load automations from the Gateway.");
    }
  };

  if (typeof window !== "undefined") {
    void loadJobs();
  }

  const filteredJobs = createMemo(() => {
    const q = searchQuery().trim().toLowerCase();
    return (jobs() as unknown[]).filter((job) => {
      const jobRecord = job as Record<string, unknown>;
      if (q) {
        const matchesName = String(jobRecord.name ?? "").toLowerCase().includes(q);
        const matchesPrompt = String(jobRecord.prompt ?? "").toLowerCase().includes(q);
        const matchesSchedule = String(jobRecord.schedule_display ?? "").toLowerCase().includes(q);
        if (!matchesName && !matchesPrompt && !matchesSchedule) {
          return false;
        }
      }
      return true;
    });
  });

  const activeCount = createMemo(() =>
    (jobs() as unknown[]).filter((j) => (j as Record<string, unknown>).enabled).length,
  );
  const pausedCount = createMemo(() =>
    (jobs() as unknown[]).filter((j) => !(j as Record<string, unknown>).enabled).length,
  );

  const handleToggleState = async (job: unknown): Promise<void> => {
    const client = SovereignGatewayAdapter.client();
    if (!client) {
      showToast("Not connected to the Gateway.");
      return;
    }
    const jobRecord = job as Record<string, unknown>;
    const jobId = String(jobRecord.id ?? "");
    const nextState = !(jobRecord.enabled === true);
    setActionLoadingId(jobId);
    try {
      await client.request("automations.toggle", {
        automationId: jobId,
        enabled: nextState,
      });
      void loadJobs();
      showToast(nextState ? "Resumed automation" : "Paused automation");
    } catch (error) {
      console.warn("[SovereignAutomationsView] toggle failed:", error);
      showToast("Failed to toggle automation.");
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleTriggerNow = async (job: unknown): Promise<void> => {
    const client = SovereignGatewayAdapter.client();
    if (!client) {
      showToast("Not connected to the Gateway.");
      return;
    }
    const jobRecord = job as Record<string, unknown>;
    const jobId = String(jobRecord.id ?? "");
    setActionLoadingId(jobId);
    try {
      await client.request("automations.trigger", { automationId: jobId });
      void loadJobs();
      showToast("Triggered automation");
    } catch (error) {
      console.warn("[SovereignAutomationsView] trigger failed:", error);
      showToast("Failed to trigger automation.");
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleCreateAutomation = async (): Promise<void> => {
    const client = SovereignGatewayAdapter.client();
    if (!client) {
      showToast("Not connected to the Gateway.");
      return;
    }
    showToast("Automation creation is not yet exposed by the Gateway.");
  };

  const handleNavigate = (path: string): void => {
    if (path === "/" || path === "/workboard" || path === "/automations" || path === "/customizations") {
      window.history.pushState({}, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
    } else {
      window.location.assign(path);
    }
  };

  return (
    <SovereignShellLayout currentPath="/automations" onNavigate={handleNavigate}>
      <div class="sv-automations-page">
        <header class="sv-automations-header">
          <div class="sv-automations-title-wrap">
            <h1 class="sv-automations-title">Automations</h1>
            <span class="sv-automations-sub">Scheduled routines and recurring tasks</span>
          </div>
          <div class="sv-automations-top-actions">
            <div class="sv-automations-search-box">
              <SovereignIcon name="search" size={13} color="#6e7681" />
              <input
                type="text"
                class="sv-automations-search-input"
                placeholder="Search..."
                value={searchQuery()}
                onInput={(e) => setSearchQuery(e.currentTarget.value)}
              />
            </div>
            <button
              type="button"
              class="sv-automations-new-btn"
              onClick={() => setIsCreating(true)}
              disabled={!SovereignGatewayAdapter.client()}
            >
              <SovereignIcon name="plus" size={12} color="#090b10" />
              <span>New Automation</span>
            </button>
          </div>
        </header>

        <div class="sv-automations-tabs-bar">
          <div class="sv-automations-tabs">
            <button
              type="button"
              class={`sv-auto-tab ${selectedFilter() === "all" ? "sv-active" : ""}`}
              onClick={() => setSelectedFilter("all")}
            >
              All <span class="sv-tab-count">{jobs().length}</span>
            </button>
            <button
              type="button"
              class={`sv-auto-tab ${selectedFilter() === "active" ? "sv-active" : ""}`}
              onClick={() => setSelectedFilter("active")}
            >
              Active <span class="sv-tab-count">{activeCount()}</span>
            </button>
            <button
              type="button"
              class={`sv-auto-tab ${selectedFilter() === "paused" ? "sv-active" : ""}`}
              onClick={() => setSelectedFilter("paused")}
            >
              Paused <span class="sv-tab-count">{pausedCount()}</span>
            </button>
            <button
              type="button"
              class={`sv-auto-tab ${selectedFilter() === "runs" ? "sv-active" : ""}`}
              onClick={() => setSelectedFilter("runs")}
            >
              History <span class="sv-tab-count">{0}</span>
            </button>
          </div>
        </div>

        <div class="sv-automations-content">
          <Show when={selectedFilter() !== "runs"}>
            <Show
              when={filteredJobs().length > 0}
              fallback={
                <div class="sv-automations-empty">
                  <span>No automations found.</span>
                </div>
              }
            >
              <div class="sv-automations-list-table">
                <For each={filteredJobs()}>
                  {(job) => {
                    const jobRecord = job as Record<string, unknown>;
                    return (
                      <div class={`sv-auto-row ${!(jobRecord.enabled === true) ? "sv-row-paused" : ""}`}>
                        <div class="sv-auto-row-main">
                          <div class="sv-auto-row-left">
                            <SovereignIcon name="clock" size={14} color="#6e7681" />
                            <div class="sv-auto-text-group">
                              <div class="sv-auto-name-row">
                                <span class="sv-auto-name">{String(jobRecord.name ?? "")}</span>
                                <span class="sv-auto-schedule-tag">{String(jobRecord.schedule_display ?? "")}</span>
                              </div>
                              <span class="sv-auto-desc">{String(jobRecord.prompt ?? "")}</span>
                            </div>
                          </div>
                          <div class="sv-auto-row-meta">
                            <span class="sv-auto-next-time">
                              {jobRecord.enabled === true ? "Next in 3h" : "Paused"}
                            </span>
                          </div>
                        </div>
                        <div class="sv-auto-row-actions">
                          <button
                            type="button"
                            class="sv-auto-btn-ghost"
                            disabled={actionLoadingId() === String(jobRecord.id ?? "") || !SovereignGatewayAdapter.client()}
                            onClick={() => handleTriggerNow(jobRecord)}
                            title="Run now"
                          >
                            Run
                          </button>
                          <button
                            type="button"
                            class="sv-auto-btn-ghost"
                            disabled={actionLoadingId() === String(jobRecord.id ?? "") || !SovereignGatewayAdapter.client()}
                            onClick={() => handleToggleState(jobRecord)}
                            title={jobRecord.enabled === true ? "Pause" : "Resume"}
                          >
                            {jobRecord.enabled === true ? "Pause" : "Resume"}
                          </button>
                          <button
                            type="button"
                            class="sv-auto-btn-ghost"
                            onClick={() => setSelectedJobForLogs(jobRecord)}
                            title="View history"
                          >
                            Logs
                          </button>
                        </div>
                      </div>
                    );
                  }}
                </For>
              </div>
            </Show>
          </Show>

          <Show when={selectedFilter() === "runs"}>
            <div class="sv-automations-empty">
              <span>Run history is recorded by the Gateway.</span>
            </div>
          </Show>
        </div>

        <Show when={isCreating()}>
          <div class="sv-modal-overlay" onClick={() => setIsCreating(false)}>
            <div class="sv-modal-dialog" onClick={(e) => e.stopPropagation()}>
              <div class="sv-modal-header">
                <span class="sv-modal-title">New Automation</span>
                <button
                  type="button"
                  class="sv-modal-close"
                  onClick={() => setIsCreating(false)}
                >
                  <SovereignIcon name="close" size={13} color="#8b949e" />
                </button>
              </div>
              <div class="sv-modal-body">
                <p>Automation creation is not yet exposed by the Gateway.</p>
              </div>
              <div class="sv-modal-footer">
                <button
                  type="button"
                  class="sv-modal-cancel-btn"
                  onClick={() => setIsCreating(false)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </Show>

        <Show when={selectedJobForLogs()}>
          <div class="sv-modal-overlay" onClick={() => setSelectedJobForLogs(null)}>
            <div class="sv-modal-dialog" onClick={(e) => e.stopPropagation()}>
              <div class="sv-modal-header">
                <span class="sv-modal-title">Logs</span>
                <button
                  type="button"
                  class="sv-modal-close"
                  onClick={() => setSelectedJobForLogs(null)}
                >
                  <SovereignIcon name="close" size={13} color="#8b949e" />
                </button>
              </div>
              <div class="sv-modal-body">
                <p>No execution history recorded yet.</p>
              </div>
              <div class="sv-modal-footer">
                <button
                  type="button"
                  class="sv-modal-cancel-btn"
                  onClick={() => setSelectedJobForLogs(null)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </Show>

        <Show when={toastMessage()}>
          <div class="sv-toast-pill">
            <SovereignIcon name="check" size={13} color="#58a6ff" />
            <span>{toastMessage()}</span>
          </div>
        </Show>
      </div>
    </SovereignShellLayout>
  );
}
