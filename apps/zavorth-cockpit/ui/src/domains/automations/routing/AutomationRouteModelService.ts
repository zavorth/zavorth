import { createCronExecutionId } from "../../../../../src/cron/run-id.js";
import type { CronJob } from "../../../api/types.ts";
import { gatewayPresentationScope } from "../../../app/gateway-presentation-scope.ts";
import type { ApplicationGateway } from "../../../app/gateway.ts";
import { isCronJobActiveFailure } from "../../../lib/cron-status.ts";
import { updateCronRunsFilter } from "../../../lib/cron/runs.ts";
import type { CronState } from "../../../lib/cron/types.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import type {
  AutomationDetailTab,
  AutomationRouteData,
} from "../contracts/AutomationContracts.ts";

export class AutomationRouteModelCoordinator {
  public static resolveRouteData(searchQuery: string): AutomationRouteData {
    const searchParams = new URLSearchParams(searchQuery);
    const jobId = searchParams.get("job")?.trim() || null;
    const sessionKey = searchParams.get("session")?.trim();
    const agentId = searchParams.get("agent")?.trim();

    return {
      jobId,
      runId: jobId ? searchParams.get("run")?.trim() || null : null,
      ...(!jobId && sessionKey && agentId
        ? { session: { sessionKey, sessionAgentId: agentId } }
        : {}),
    };
  }

  public static createRouteSelection() {
    const selectionState: { target: AutomationRouteData | null; requested: boolean } = {
      target: null,
      requested: false,
    };
    let boundPresentationScope: ReturnType<typeof gatewayPresentationScope> | undefined;

    const bind = (gateway: ApplicationGateway): boolean => {
      const nextScope = gatewayPresentationScope(gateway);
      const isScopeChanged =
        boundPresentationScope !== undefined && boundPresentationScope !== nextScope;
      boundPresentationScope = nextScope;
      if (isScopeChanged) {
        selectionState.target = null;
      }
      return isScopeChanged;
    };

    const resolve = async (
      state: CronState,
      isCurrent: () => boolean,
      applySelection: (job: CronJob, runId: string | null) => void,
    ) => {
      const activeTarget = selectionState.target;
      if (!activeTarget?.jobId || !state.client || !state.connected || selectionState.requested) {
        return;
      }
      selectionState.requested = true;
      const ownsSelection = () => isCurrent() && selectionState.target === activeTarget;

      try {
        const job = await state.client.request<CronJob>("cron.get", { id: activeTarget.jobId });
        if (ownsSelection()) {
          applySelection(job, activeTarget.runId);
        }
      } catch (err) {
        if (ownsSelection()) {
          selectionState.target = null;
          state.cronError = formatUiError(err);
        }
      }
    };

    const select = (jobId: string, runId: string | null) => {
      selectionState.target = { jobId, runId };
      selectionState.requested = true;
    };

    const resolveLoadedSession = (state: CronState, applySelection: (job: CronJob) => void) => {
      if (selectionState.target?.session && state.cronJobsSnapshotRevision && !state.cronLoading) {
        selectionState.target = null;
        const [firstJob] = state.cronJobs;
        if (state.cronJobsTotal === 1 && firstJob) {
          applySelection(firstJob);
        }
      }
    };

    return Object.assign(selectionState, { bind, resolve, resolveLoadedSession, select });
  }

  public static resolveDetailTab(
    job: CronJob | null,
    runId: string | null | undefined,
  ): AutomationDetailTab {
    return job && (runId || isCronJobActiveFailure(job)) ? "history" : "settings";
  }

  public static resolveDetailSelection(
    state: CronState,
    job: CronJob,
    runId: string | null,
  ): { runId: string | null; tab: AutomationDetailTab } {
    const isFailurePending = isCronJobActiveFailure(job);
    const selectedRunId =
      runId ??
      (isFailurePending && typeof job.state.lastRunAtMs === "number"
        ? createCronExecutionId(job.id, job.state.lastRunAtMs)
        : null);

    if (isFailurePending && !selectedRunId) {
      updateCronRunsFilter(state, {
        cronRunsQuery: "",
        cronRunsStatuses: [],
        cronRunsDeliveryStatuses: [],
      });
    }

    return {
      runId: selectedRunId,
      tab: AutomationRouteModelCoordinator.resolveDetailTab(job, selectedRunId),
    };
  }
}

export const resolveCronRouteData = AutomationRouteModelCoordinator.resolveRouteData;
export const createCronRouteSelection = AutomationRouteModelCoordinator.createRouteSelection;
export const resolveCronDetailTab = AutomationRouteModelCoordinator.resolveDetailTab;
export const resolveCronDetailSelection = AutomationRouteModelCoordinator.resolveDetailSelection;
