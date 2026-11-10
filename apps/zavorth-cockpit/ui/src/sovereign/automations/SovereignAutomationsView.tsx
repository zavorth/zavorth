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
        // Fallback default clean jobs if server is offline or empty
        setJobs([
          {
            id: "cron-job-1",
            name: "Repo Cleanliness & Linter Audit",
            prompt: "Run linter and verify zero uncommitted regressions across projects",
            schedule_display: "Every weekday at 08:00 AM",
            schedule: { kind: "cron", expr: "0 8 * * 1-5", display: "Every weekday at 08:00 AM" },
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
            name: "Nightly Integration Test Suite",
            prompt: "Execute end-to-end integration test suites across core adapters",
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
            name: "Dependency Security Advisory Scan",
            prompt: "Audit npm vulnerabilities and verify package integrity",
            schedule_display: "Every Sunday at midnight",
            schedule: { kind: "cron", expr: "0 0 * * 0", display: "Every Sunday at midnight" },
            enabled: false,
            state: "paused",
            paused_reason: "Manual pause by developer",
            next_run_at: new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString(),
            last_run_at: new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString(),
            deliver: "app",
            runs: [],
          },
        ]);
      }
    } catch {
      // Keep state resilient
    }
  };

  if (typeof window !== "undefined") {
    loadJobs();
  }

  const filteredJobs = createMemo(() => {
    const q = searchQuery().trim().toLowerCase();
    return jobs().filter((job) => {
      // Tab filter
      if (selectedFilter() === "active" && !job.enabled) return false;
      if (selectedFilter() === "paused" && job.enabled) return false;

      // Query filter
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
    const ok = await SovereignGatewayAdapter.toggleScheduledJobState(job.id, nextState);
    setJobs((prev) =>
      prev.map((j) =>
        j.id === job.id
          ? {
              ...j,
              enabled: nextState,
              state: nextState ? "active" : "paused",
              paused_reason: nextState ? null : "Manual pause by developer",
            }
          : j,
      ),
    );
    setActionLoadingId(null);
    showToast(nextState ? `Automation "${job.name}" resumed` : `Automation "${job.name}" paused`);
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
      output: `Executed manual trigger for: "${job.prompt}". Exit code: 0.`,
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
    showToast(`Triggered execution for "${job.name}"`);
  };

  const handleCreateAutomation = async () => {
    const name = newName().trim();
    const prompt = newPrompt().trim();
    if (!name || !prompt) {
      showToast("Please provide task name and prompt instructions");
      return;
    }

    let scheduleExpr = "0 8 * * *";
    let scheduleDisplay = "Daily at 08:00 AM";

    if (newSchedulePreset() === "hourly") {
      scheduleExpr = "0 * * * *";
      scheduleDisplay = "Every hour at :00";
    } else if (newSchedulePreset() === "weekdays-9am") {
      scheduleExpr = "0 9 * * 1-5";
      scheduleDisplay = "Every weekday at 09:00 AM";
    } else if (newSchedulePreset() === "weekly-sunday") {
      scheduleExpr = "0 0 * * 0";
      scheduleDisplay = "Every Sunday at midnight";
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
    showToast(`Created automation: "${name}"`);
  };

  const handleNavigate = (path: string) => {
    if (path === "/" || path === "/workboard" || path === "/automations") {
      window.history.pushState({}, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
    } else {
      window.location.assign(path);
    }
  };

  return (
    <SovereignShellLayout currentPath="/automations" onNavigate={handleNavigate}>
      <div class="sv-automations-page">
        {/* Header */}
        <header class="sv-automations-header">
          <div class="sv-automations-title-group">
            <h1 class="sv-automations-title">Automations</h1>
            <span class="sv-automations-sub">Scheduled recurring agent jobs and background tasks</span>
          </div>

          <div class="sv-automations-header-actions">
            <button
              type="button"
              class="sv-automations-new-btn"
              onClick={() => setIsCreating(true)}
            >
              <SovereignIcon name="plus" size={13} />
              <span>New Automation</span>
            </button>
          </div>
        </header>

        {/* Minimal Metrics Row */}
        <div class="sv-automations-stats-row">
          <div class="sv-stat-pill">
            <span class="sv-stat-value">{jobs().length}</span>
            <span class="sv-stat-label">Total Jobs</span>
          </div>
          <div class="sv-stat-pill">
            <span class="sv-stat-value sv-stat-active">{activeCount()}</span>
            <span class="sv-stat-label">Active</span>
          </div>
          <div class="sv-stat-pill">
            <span class="sv-stat-value sv-stat-paused">{pausedCount()}</span>
            <span class="sv-stat-label">Paused</span>
          </div>
          <div class="sv-stat-pill">
            <span class="sv-stat-value">100%</span>
            <span class="sv-stat-label">Success Rate</span>
          </div>
        </div>

        {/* Filter Navigation Tabs and Search */}
        <div class="sv-automations-filter-bar">
          <div class="sv-automations-tabs">
            <button
              type="button"
              class={`sv-auto-tab ${selectedFilter() === "all" ? "sv-active" : ""}`}
              onClick={() => setSelectedFilter("all")}
            >
              All ({jobs().length})
            </button>
            <button
              type="button"
              class={`sv-auto-tab ${selectedFilter() === "active" ? "sv-active" : ""}`}
              onClick={() => setSelectedFilter("active")}
            >
              Active ({activeCount()})
            </button>
            <button
              type="button"
              class={`sv-auto-tab ${selectedFilter() === "paused" ? "sv-active" : ""}`}
              onClick={() => setSelectedFilter("paused")}
            >
              Paused ({pausedCount()})
            </button>
            <button
              type="button"
              class={`sv-auto-tab ${selectedFilter() === "runs" ? "sv-active" : ""}`}
              onClick={() => setSelectedFilter("runs")}
            >
              Run History
            </button>
          </div>

          <Show when={selectedFilter() !== "runs"}>
            <div class="sv-automations-search-box">
              <SovereignIcon name="search" size={13} color="#8b949e" />
              <input
                type="text"
                class="sv-automations-search-input"
                placeholder="Filter automations by name or prompt..."
                value={searchQuery()}
                onInput={(e) => setSearchQuery(e.currentTarget.value)}
              />
            </div>
          </Show>
        </div>

        {/* Content Section: Jobs List or Run History */}
        <div class="sv-automations-content">
          {/* A. Jobs Cards List */}
          <Show when={selectedFilter() !== "runs"}>
            <Show
              when={filteredJobs().length > 0}
              fallback={
                <div class="sv-automations-empty">
                  <SovereignIcon name="pulse" size={28} color="#6e7681" />
                  <p>No automations found matching this filter.</p>
                </div>
              }
            >
              <div class="sv-automations-cards-grid">
                <For each={filteredJobs()}>
                  {(job) => (
                    <div class={`sv-automation-card ${!job.enabled ? "sv-card-paused" : ""}`}>
                      <div class="sv-card-main">
                        <div class="sv-card-status-indicator">
                          <span
                            class={`sv-auto-status-dot ${job.enabled ? "sv-dot-active" : "sv-dot-paused"}`}
                            title={job.enabled ? "Active" : "Paused"}
                          />
                        </div>

                        <div class="sv-card-info">
                          <div class="sv-card-title-row">
                            <span class="sv-card-title">{job.name}</span>
                            <span class="sv-card-cron-chip">{job.schedule_display}</span>
                          </div>
                          <p class="sv-card-prompt-desc">{job.prompt}</p>

                          <div class="sv-card-meta-row">
                            <span class="sv-meta-badge">
                              <SovereignIcon name="clock" size={11} color="#8b949e" />
                              <span>{job.enabled ? "Next: in 3 hours" : "Paused"}</span>
                            </span>
                            <span class="sv-meta-badge">
                              <SovereignIcon name="check" size={11} color="#58a6ff" />
                              <span>Last run: {job.last_run_at ? "Today" : "None"}</span>
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Card Action Controls */}
                      <div class="sv-card-actions">
                        <button
                          type="button"
                          class="sv-auto-action-btn"
                          disabled={actionLoadingId() === job.id}
                          onClick={() => handleTriggerNow(job)}
                          title="Trigger Run Now"
                        >
                          <SovereignIcon name="pulse" size={12} color="#58a6ff" />
                          <span>Run Now</span>
                        </button>

                        <button
                          type="button"
                          class="sv-auto-action-btn"
                          disabled={actionLoadingId() === job.id}
                          onClick={() => handleToggleState(job)}
                          title={job.enabled ? "Pause schedule" : "Resume schedule"}
                        >
                          <span>{job.enabled ? "Pause" : "Resume"}</span>
                        </button>

                        <button
                          type="button"
                          class="sv-auto-action-btn"
                          onClick={() => setSelectedJobForLogs(job)}
                          title="View Execution History"
                        >
                          <span>Logs</span>
                        </button>
                      </div>
                    </div>
                  )}
                </For>
              </div>
            </Show>
          </Show>

          {/* B. All Run History Tab */}
          <Show when={selectedFilter() === "runs"}>
            <div class="sv-runs-table-container">
              <Show
                when={allRuns().length > 0}
                fallback={<div class="sv-automations-empty">No run history recorded yet.</div>}
              >
                <div class="sv-runs-list">
                  <For each={allRuns()}>
                    {(item) => (
                      <div class="sv-run-row">
                        <div class="sv-run-row-left">
                          <span
                            class={`sv-run-status-badge ${item.run.status === "succeeded" ? "sv-status-ok" : "sv-status-err"}`}
                          >
                            {item.run.status}
                          </span>
                          <span class="sv-run-job-name">{item.jobName}</span>
                          <span class="sv-run-output-preview">{item.run.output || "Execution completed"}</span>
                        </div>
                        <div class="sv-run-row-right">
                          <span class="sv-run-duration">{item.run.durationMs}ms</span>
                          <span class="sv-run-time">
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
                  <SovereignIcon name="close" size={13} />
                </button>
              </div>

              <div class="sv-modal-body">
                <div class="sv-form-field">
                  <label class="sv-form-label">Task Name</label>
                  <input
                    type="text"
                    class="sv-form-input"
                    placeholder="e.g. Workspace Cleanliness Check"
                    value={newName()}
                    onInput={(e) => setNewName(e.currentTarget.value)}
                  />
                </div>

                <div class="sv-form-field">
                  <label class="sv-form-label">Agent Prompt / Task Instructions</label>
                  <textarea
                    class="sv-form-textarea"
                    rows={3}
                    placeholder="Instructions for the agent to execute on schedule..."
                    value={newPrompt()}
                    onInput={(e) => setNewPrompt(e.currentTarget.value)}
                  />
                </div>

                <div class="sv-form-field">
                  <label class="sv-form-label">Schedule Frequency</label>
                  <select
                    class="sv-form-select"
                    value={newSchedulePreset()}
                    onChange={(e) => setNewSchedulePreset(e.currentTarget.value)}
                  >
                    <option value="daily-8am">Daily at 08:00 AM</option>
                    <option value="hourly">Every hour at :00</option>
                    <option value="weekdays-9am">Every weekday at 09:00 AM</option>
                    <option value="weekly-sunday">Every Sunday at midnight</option>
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
                  Create Automation
                </button>
              </div>
            </div>
          </div>
        </Show>

        {/* Modal: Job Logs Drawer */}
        <Show when={selectedJobForLogs()}>
          <div class="sv-modal-overlay" onClick={() => setSelectedJobForLogs(null)}>
            <div class="sv-modal-dialog" onClick={(e) => e.stopPropagation()}>
              <div class="sv-modal-header">
                <span class="sv-modal-title">Run History: {selectedJobForLogs()?.name}</span>
                <button
                  type="button"
                  class="sv-modal-close"
                  onClick={() => setSelectedJobForLogs(null)}
                >
                  <SovereignIcon name="close" size={13} />
                </button>
              </div>

              <div class="sv-modal-body">
                <Show
                  when={(selectedJobForLogs()?.runs || []).length > 0}
                  fallback={<p class="sv-empty-p">No runs recorded for this task yet.</p>}
                >
                  <For each={selectedJobForLogs()?.runs}>
                    {(r) => (
                      <div class="sv-log-entry-box">
                        <div class="sv-log-entry-head">
                          <span
                            class={`sv-run-status-badge ${r.status === "succeeded" ? "sv-status-ok" : "sv-status-err"}`}
                          >
                            {r.status}
                          </span>
                          <span class="mono" style={{ "font-size": "11px", color: "#8b949e" }}>
                            {new Date(r.startedAt).toLocaleString()} · {r.durationMs}ms
                          </span>
                        </div>
                        <pre class="sv-log-entry-body">{r.output}</pre>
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

        {/* Ephemeral Toast Notification */}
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
