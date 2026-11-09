import {
  loadCronJobsPage,
  loadCronScopeStats,
  loadCronStatus,
  runCronJob,
} from "../../../lib/cron/index.ts";
import type { CronState } from "../../../lib/cron/types.ts";
import type { GatewayMethodOperatorScope } from "../../../lib/gateway-methods.ts";

export interface AgentCronRead {
  scope: CronState;
  completion: Promise<string | void>;
  append?: boolean;
}

export interface AgentCronPresenterDependencies {
  currentState: () => CronState;
  readState: () => CronState;
  canCall: (method: string, scope: GatewayMethodOperatorScope) => boolean;
  publish: () => void;
}

export class SovereignAgentCronPresenterEngine {
  private cancellationResolver = Promise.withResolvers<void>();
  private activeSummaryRead: AgentCronRead | null = null;
  private activeJobsRead: AgentCronRead | null = null;
  private activeRefreshRead: AgentCronRead | null = null;
  private activeCommandRead: AgentCronRead | null = null;

  public constructor(private readonly runtimeDependencies: AgentCronPresenterDependencies) {}

  private async executeIsolatedTask<T>(
    scopeSnapshot: CronState,
    taskFn: (state: CronState) => Promise<T>,
  ): Promise<T> {
    try {
      const pendingTask = taskFn(scopeSnapshot);
      if (this.runtimeDependencies.currentState() === scopeSnapshot) {
        this.runtimeDependencies.publish();
      }
      return await pendingTask;
    } finally {
      if (this.runtimeDependencies.currentState() === scopeSnapshot) {
        this.runtimeDependencies.publish();
      }
    }
  }

  private dispatchAdmittedRead(
    operation: (scope: CronState) => Promise<string | null | void>,
    isAppend = false,
  ): AgentCronRead {
    const targetScope = this.runtimeDependencies.currentState();
    targetScope.canRefresh = () =>
      this.runtimeDependencies.currentState() === targetScope &&
      this.runtimeDependencies.canCall("cron.list", "operator.read");

    const terminalPromise = Promise.race([
      this.executeIsolatedTask(targetScope, operation).then((possibleFault) => {
        if (possibleFault) {
          throw new Error(possibleFault);
        }
      }),
      this.cancellationResolver.promise,
    ]);

    void terminalPromise.catch(() => undefined);
    return { scope: targetScope, completion: terminalPromise, append: isAppend };
  }

  private async fetchJobsPage(scope: CronState, isAppend = false, forceRefresh = false): Promise<string | null> {
    await loadCronJobsPage(scope, { append: isAppend, tableFilters: true, refresh: forceRefresh });
    return scope.cronJobsError;
  }

  public readonly onRefresh = (force = true): void => {
    const scope = this.runtimeDependencies.currentState();
    const isClientReady = scope.connected && Boolean(scope.client);
    const hasReadPermission = this.runtimeDependencies.canCall("cron.list", "operator.read");

    if (!isClientReady || scope.cronLoading || !hasReadPermission) {
      return;
    }

    this.activeSummaryRead = this.dispatchAdmittedRead(async (currentScope) => {
      const [statusFailure] = await Promise.all([
        loadCronStatus(currentScope),
        loadCronScopeStats(currentScope, { refresh: force }),
      ]);
      return statusFailure;
    });

    if (scope.cronJobsLoadingMore) {
      void this.executeIsolatedTask(scope, (curr) =>
        loadCronJobsPage(curr, { tableFilters: true }),
      );
    } else {
      this.activeJobsRead = this.dispatchAdmittedRead((curr) => this.fetchJobsPage(curr, false, force));
    }

    this.activeRefreshRead = {
      scope,
      completion: Promise.allSettled([
        this.activeSummaryRead.completion,
        this.activeJobsRead?.completion,
      ]).then((settledBatch) => {
        for (const outcome of settledBatch) {
          if (outcome.status === "rejected") {
            throw outcome.reason;
          }
        }
      }),
    };

    void this.activeRefreshRead.completion.catch(() => undefined);
    this.runtimeDependencies.publish();
  };

  public readonly onLoadMore = (): void => {
    const scope = this.runtimeDependencies.currentState();
    const canQuery = this.runtimeDependencies.canCall("cron.list", "operator.read");

    if (scope.cronLoading || scope.cronJobsLoadingMore || !scope.cronJobsHasMore || !canQuery) {
      return;
    }

    this.activeJobsRead = this.dispatchAdmittedRead(
      (currentScope) => this.fetchJobsPage(currentScope, true),
      true,
    );
    this.runtimeDependencies.publish();
  };

  public readonly onRuntime = (eventPayload: unknown): void => {
    const scope = this.runtimeDependencies.currentState();
    if (!scope.connected || !scope.client || !this.runtimeDependencies.canCall("cron.list", "operator.read")) {
      return;
    }

    this.activeJobsRead = this.dispatchAdmittedRead(async (currentScope) => {
      await loadCronJobsPage(currentScope, { tableFilters: true, event: eventPayload });
      return currentScope.cronJobsError;
    });
    this.runtimeDependencies.publish();
  };

  public readonly onRunNow = (jobId: string): AgentCronRead | undefined => {
    const scope = this.runtimeDependencies.currentState();
    const hasAdminPerm = this.runtimeDependencies.canCall("cron.run", "operator.admin");
    const jobExists = scope.cronJobs.some((candidate) => candidate.id === jobId);

    if (!hasAdminPerm || scope.cronBusy || !jobExists) {
      return undefined;
    }

    this.activeCommandRead = null;
    this.activeSummaryRead = null;

    const admittedOperation = this.dispatchAdmittedRead((current) =>
      runCronJob(current, jobId, "force"),
    );

    const commandReceipt: AgentCronRead = {
      ...admittedOperation,
      completion: admittedOperation.completion.then(() => scope.cronError ?? undefined),
    };

    const synchronizeSettled = () => {
      if (this.runtimeDependencies.currentState() === scope) {
        this.activeCommandRead = commandReceipt;
        this.runtimeDependencies.publish();
      }
    };

    void commandReceipt.completion.then(synchronizeSettled, synchronizeSettled);
    this.runtimeDependencies.publish();
    return commandReceipt;
  };

  public readonly read = (): {
    summary: AgentCronRead | null;
    jobs: AgentCronRead | null;
    refresh: AgentCronRead | null;
    command: AgentCronRead | null;
  } => {
    const targetScope = this.runtimeDependencies.readState();
    return {
      summary: this.activeSummaryRead?.scope === targetScope ? this.activeSummaryRead : null,
      jobs: this.activeJobsRead?.scope === targetScope ? this.activeJobsRead : null,
      refresh: this.activeRefreshRead?.scope === targetScope ? this.activeRefreshRead : null,
      command: this.activeCommandRead?.scope === targetScope ? this.activeCommandRead : null,
    };
  };

  public readonly retire = (): void => {
    this.cancellationResolver.resolve();
    this.cancellationResolver = Promise.withResolvers<void>();
    this.activeSummaryRead = null;
    this.activeJobsRead = null;
    this.activeRefreshRead = null;
    this.activeCommandRead = null;
  };
}

export function createAgentCronPresenter(
  deps: AgentCronPresenterDependencies,
): SovereignAgentCronPresenterEngine {
  return new SovereignAgentCronPresenterEngine(deps);
}
