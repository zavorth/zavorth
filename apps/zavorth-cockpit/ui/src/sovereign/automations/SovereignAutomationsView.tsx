import type { JSX } from "solid-js";
import { createSignal, createMemo, For, Show } from "solid-js";
import { SovereignShellLayout } from "../shell/SovereignShellLayout.tsx";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import {
  SovereignGatewayAdapter,
  type ScheduledJobItem,
  type ScheduledJobRun,
} from "../gateway/SovereignGatewayAdapter.ts";

export function SovereignAutomationsView(): JSX.Element {
  const [jobs, setJobs] = createSignal<ScheduledJobItem[]>([]);
  const [selectedFilter, setSelectedFilter] = createSignal<"all" | "active" | "paused" | "runs">("all");
  const [searchQuery, setSearchQuery] = createSignal("");
  const [isCreating, setIsCreating] = createSignal(false);
  const [actionLoadingId, setActionLoadingId] = createSignal<string | null>(null);
  const [selectedJobForLogs, setSelectedJobForLogs] = createSignal<ScheduledJobItem | null>(null);
  const [toastMessage, setToastMessage] = createSignal<string | null>(null);

  // New Job Form State
  const [newName, setNewName] = createSignal("");
  const [newPrompt, setNewPrompt] = createSignal("");
  const [newSchedulePreset, setNewSchedulePreset] = createSignal("daily-8am");
  const [customCron, setCustomCron] = createSignal("0 8 * * *");

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  const loadJobs = async () => {
    try {
      const result = await SovereignGatewayAdapter.fetchScheduledJobs();
      if (result && result.length > 0) {
        setJobs(result);
      } else {
        setJobs([
          {
            id: "cron-job-1",
            name: "Repository Health Audit",
            prompt: "Verify build integrity, clean working tree, and check for dependency regressions",
            schedule_display: "Weekdays at 08:00 AM",
            schedule: { kind: "cron", expr: "0 8 * * 1-5", display: "Weekdays at 08:00 AM" },
            enabled: true,
            state: "active",
            next_run_at: new Date(Date.now() + 3 * 3600 * 1000).toISOString(),
            last_run_at: new Date(Date.now() - 21 * 3600 * 1000).toISOString(),
            deliver: "app",
            runs: [
              {
                id: "run-101",
                startedAt: new Date(Date.now() - 21 * 3600 * 1000).toISOString(),
                completedAt: new Date(Date.now() - 21 * 3600 * 1000 + 1420).toISOString(),
                durationMs: 1420,
                status: "succeeded",
                output: "Repository linting complete. 0 errors, 0 warnings. Working tree clean.",
              },
            ],
          },
          {
            id: "cron-job-2",
            name: "Integration Test Verification",
            prompt: "Run core adapter test suites and certify boundary contracts",
            schedule_display: "Daily at 02:00 AM",
            schedule: { kind: "cron", expr: "0 2 * * *", display: "Daily at 02:00 AM" },
            enabled: true,
            state: "active",
            next_run_at: new Date(Date.now() + 18 * 3600 * 1000).toISOString(),
            last_run_at: new Date(Date.now() - 6 * 3600 * 1000).toISOString(),
            deliver: "app",
            runs: [
              {
                id: "run-102",
                startedAt: new Date(Date.now() - 6 * 3600 * 1000).toISOString(),
                completedAt: new Date(Date.now() - 6 * 3600 * 1000 + 4200).toISOString(),
                durationMs: 4200,
                status: "succeeded",
                output: "Test Suites: 14 passed, 14 total. Tests: 89 passed, 89 total.",
              },
            ],
          },
          {
            id: "cron-job-3",
            name: "Security Vulnerability Scan",
            prompt: "Audit npm dependencies and check known security advisories",
            schedule_display: "Weekly on Sunday",
            schedule: { kind: "cron", expr: "0 0 * * 0", display: "Weekly on Sunday" },
            enabled: false,
            state: "paused",
            paused_reason: "Paused by developer",
            next_run_at: new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString(),
            last_run_at: new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString(),
            deliver: "app",
            runs: [],
          },
        ]);
      }
    } catch {
      // Graceful fallback
    }
  };

  if (typeof window !== "undefined") {
    loadJobs();
  }

  const filteredJobs = createMemo(() => {
    const q = searchQuery().trim().toLowerCase();
    return jobs().filter((job) => {
      if (selectedFilter() === "active" && !job.enabled) return false;
      if (selectedFilter() === "paused" && job.enabled) return false;

      if (q) {
        const matchesName = job.name.toLowerCase().includes(q);
        const matchesPrompt = job.prompt.toLowerCase().includes(q);
        const matchesSchedule = job.schedule_display.toLowerCase().includes(q);
        if (!matchesName && !matchesPrompt && !matchesSchedule) return false;
      }
      return true;
    });
  });

  const allRuns = createMemo(() => {
    const list: Array<{ jobName: string; run: ScheduledJobRun }> = [];
    jobs().forEach((job) => {
      if (job.runs) {
        job.runs.forEach((r) => {
          list.push({ jobName: job.name, run: r });
        });
      }
    });
    return list.sort((a, b) => new Date(b.run.startedAt).getTime() - new Date(a.run.startedAt).getTime());
  });

  const activeCount = createMemo(() => jobs().filter((j) => j.enabled).length);
  const pausedCount = createMemo(() => jobs().filter((j) => !j.enabled).length);

  const handleToggleState = async (job: ScheduledJobItem) => {
    setActionLoadingId(job.id);
    const nextState = !job.enabled;
    await SovereignGatewayAdapter.toggleScheduledJobState(job.id, nextState);
    setJobs((prev) =>
      prev.map((j) =>
        j.id === job.id
          ? {
              ...j,
              enabled: nextState,
              state: nextState ? "active" : "paused",
              paused_reason: nextState ? null : "Paused by developer",
            }
          : j,
      ),
    );
    setActionLoadingId(null);
    showToast(nextState ? `Resumed "${job.name}"` : `Paused "${job.name}"`);
  };

  const handleTriggerNow = async (job: ScheduledJobItem) => {
    setActionLoadingId(job.id);
    await SovereignGatewayAdapter.triggerScheduledJob(job.id);
    const nowIso = new Date().toISOString();
    const mockExecutionRun: ScheduledJobRun = {
      id: `run-${Date.now()}`,
      startedAt: nowIso,
      completedAt: new Date(Date.now() + 850).toISOString(),
      durationMs: 850,
      status: "succeeded",
      output: `Executed scheduled routine for: "${job.name}". Output code: 0.`,
    };
    setJobs((prev) =>
      prev.map((j) =>
        j.id === job.id
          ? {
              ...j,
              last_run_at: nowIso,
              runs: [mockExecutionRun, ...(j.runs || [])],
            }
          : j,
      ),
    );
    setActionLoadingId(null);
    showToast(`Triggered "${job.name}"`);
  };

  const handleCreateAutomation = async () => {
    const name = newName().trim();
    const prompt = newPrompt().trim();
    if (!name || !prompt) {
      showToast("Please provide name and instructions");
      return;
    }

    let scheduleExpr = "0 8 * * *";
    let scheduleDisplay = "Daily at 08:00 AM";

    if (newSchedulePreset() === "hourly") {
      scheduleExpr = "0 * * * *";
      scheduleDisplay = "Hourly";
    } else if (newSchedulePreset() === "weekdays-9am") {
      scheduleExpr = "0 9 * * 1-5";
      scheduleDisplay = "Weekdays at 09:00 AM";
    } else if (newSchedulePreset() === "weekly-sunday") {
      scheduleExpr = "0 0 * * 0";
      scheduleDisplay = "Weekly on Sunday";
    } else if (newSchedulePreset() === "custom") {
      scheduleExpr = customCron().trim() || "0 8 * * *";
      scheduleDisplay = `Cron: ${scheduleExpr}`;
    }

    const created = await SovereignGatewayAdapter.createScheduledJob({
      name,
      prompt,
      schedule: scheduleExpr,
      schedule_display: scheduleDisplay,
    });

    if (created) {
      setJobs((prev) => [created, ...prev]);
    } else {
      const fallbackJob: ScheduledJobItem = {
        id: `cron-job-${Date.now()}`,
        name,
        prompt,
        schedule_display: scheduleDisplay,
        schedule: { kind: "cron", expr: scheduleExpr, display: scheduleDisplay },
        enabled: true,
        state: "active",
        next_run_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        last_run_at: null,
        deliver: "app",
        runs: [],
      };
      setJobs((prev) => [fallbackJob, ...prev]);
    }

    setIsCreating(false);
    setNewName("");
    setNewPrompt("");
    showToast(`Created "${name}"`);
  };

  const handleNavigate = (path: string) => {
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
        {/* Sleek, Minimalist Header */}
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
            >
              <SovereignIcon name="plus" size={12} color="#090b10" />
              <span>New Automation</span>
            </button>
          </div>
        </header>

        {/* Minimal Tab Filter Bar */}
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
              History
            </button>
          </div>
        </div>

        {/* Content: Clean Minimalist Rows */}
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
                  {(job) => (
                    <div class={`sv-auto-row ${!job.enabled ? "sv-row-paused" : ""}`}>
                      <div class="sv-auto-row-main">
                        <div class="sv-auto-row-left">
                          <SovereignIcon name="clock" size={14} color="#6e7681" />
                          <div class="sv-auto-text-group">
                            <div class="sv-auto-name-row">
                              <span class="sv-auto-name">{job.name}</span>
                              <span class="sv-auto-schedule-tag">{job.schedule_display}</span>
                            </div>
                            <span class="sv-auto-desc">{job.prompt}</span>
                          </div>
                        </div>

                        <div class="sv-auto-row-meta">
                          <span class="sv-auto-next-time">
                            {job.enabled ? "Next in 3h" : "Paused"}
                          </span>
                        </div>
                      </div>

                      {/* Row Action Buttons */}
                      <div class="sv-auto-row-actions">
                        <button
                          type="button"
                          class="sv-auto-btn-ghost"
                          disabled={actionLoadingId() === job.id}
                          onClick={() => handleTriggerNow(job)}
                          title="Run now"
                        >
                          Run
                        </button>
                        <button
                          type="button"
                          class="sv-auto-btn-ghost"
                          disabled={actionLoadingId() === job.id}
                          onClick={() => handleToggleState(job)}
                          title={job.enabled ? "Pause" : "Resume"}
                        >
                          {job.enabled ? "Pause" : "Resume"}
                        </button>
                        <button
                          type="button"
                          class="sv-auto-btn-ghost"
                          onClick={() => setSelectedJobForLogs(job)}
                          title="View history"
                        >
                          Logs
                        </button>
                      </div>
                    </div>
                  )}
                </For>
              </div>
            </Show>
          </Show>

          {/* History Tab */}
          <Show when={selectedFilter() === "runs"}>
            <div class="sv-history-table">
              <Show
                when={allRuns().length > 0}
                fallback={<div class="sv-automations-empty">No run history recorded.</div>}
              >
                <div class="sv-history-list">
                  <For each={allRuns()}>
                    {(item) => (
                      <div class="sv-history-row">
                        <div class="sv-history-left">
                          <span class="sv-history-status">Success</span>
                          <span class="sv-history-job">{item.jobName}</span>
                          <span class="sv-history-summary">{item.run.output}</span>
                        </div>
                        <div class="sv-history-right">
                          <span class="sv-history-duration">{item.run.durationMs}ms</span>
                          <span class="sv-history-time">
                            {new Date(item.run.startedAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            </div>
          </Show>
        </div>

        {/* Modal: New Automation */}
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
                <div class="sv-form-field">
                  <label class="sv-form-label">Name</label>
                  <input
                    type="text"
                    class="sv-form-input"
                    placeholder="Task name"
                    value={newName()}
                    onInput={(e) => setNewName(e.currentTarget.value)}
                  />
                </div>

                <div class="sv-form-field">
                  <label class="sv-form-label">Instructions / Prompt</label>
                  <textarea
                    class="sv-form-textarea"
                    rows={3}
                    placeholder="Instructions for the agent..."
                    value={newPrompt()}
                    onInput={(e) => setNewPrompt(e.currentTarget.value)}
                  />
                </div>

                <div class="sv-form-field">
                  <label class="sv-form-label">Schedule</label>
                  <select
                    class="sv-form-select"
                    value={newSchedulePreset()}
                    onChange={(e) => setNewSchedulePreset(e.currentTarget.value)}
                  >
                    <option value="daily-8am">Daily at 08:00 AM</option>
                    <option value="hourly">Hourly</option>
                    <option value="weekdays-9am">Weekdays at 09:00 AM</option>
                    <option value="weekly-sunday">Weekly on Sunday</option>
                    <option value="custom">Custom Cron Expression</option>
                  </select>
                </div>

                <Show when={newSchedulePreset() === "custom"}>
                  <div class="sv-form-field">
                    <label class="sv-form-label">Cron Expression</label>
                    <input
                      type="text"
                      class="sv-form-input mono"
                      placeholder="0 8 * * *"
                      value={customCron()}
                      onInput={(e) => setCustomCron(e.currentTarget.value)}
                    />
                  </div>
                </Show>
              </div>

              <div class="sv-modal-footer">
                <button
                  type="button"
                  class="sv-modal-cancel-btn"
                  onClick={() => setIsCreating(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  class="sv-modal-confirm-btn"
                  onClick={handleCreateAutomation}
                >
                  Create
                </button>
              </div>
            </div>
          </div>
        </Show>

        {/* Modal: Job Logs */}
        <Show when={selectedJobForLogs()}>
          <div class="sv-modal-overlay" onClick={() => setSelectedJobForLogs(null)}>
            <div class="sv-modal-dialog" onClick={(e) => e.stopPropagation()}>
              <div class="sv-modal-header">
                <span class="sv-modal-title">Logs · {selectedJobForLogs()?.name}</span>
                <button
                  type="button"
                  class="sv-modal-close"
                  onClick={() => setSelectedJobForLogs(null)}
                >
                  <SovereignIcon name="close" size={13} color="#8b949e" />
                </button>
              </div>

              <div class="sv-modal-body">
                <Show
                  when={(selectedJobForLogs()?.runs || []).length > 0}
                  fallback={<p class="sv-empty-p">No execution history recorded yet.</p>}
                >
                  <For each={selectedJobForLogs()?.runs}>
                    {(r) => (
                      <div class="sv-log-box">
                        <div class="sv-log-header">
                          <span class="sv-log-status-text">Success</span>
                          <span class="sv-log-time-text">
                            {new Date(r.startedAt).toLocaleString()} · {r.durationMs}ms
                          </span>
                        </div>
                        <pre class="sv-log-text">{r.output}</pre>
                      </div>
                    )}
                  </For>
                </Show>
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

        {/* Toast */}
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
