import { definePage } from "@zavorth/uirouter";
import { routePageSpec } from "../../../app-route-paths.ts";
import type { ApplicationContext } from "../../../app/context.ts";
import { hasOperatorReadAccess } from "../../../app/operator-access.ts";
import { usesCronInventoryEvents } from "../../../lib/cron/inventory-connection.ts";
import { readCronInventory } from "../../../lib/cron/inventory.ts";
import { buildCronJobsListParams } from "../../../lib/cron/jobs.ts";
import { DEFAULT_CRON_JOBS_FILTERS } from "../../../lib/cron/state.ts";
import { isGatewayAvailable } from "../../../lib/gateway-availability.ts";

export type CronRouteContext = Pick<ApplicationContext, "gateway"> & {
  agentSelection: Pick<ApplicationContext["agentSelection"], "state">;
};

export class AutomationRouteEngine {
  public static createDefinition() {
    return definePage({
      ...routePageSpec("cron"),
      loaderDeps: (_context: CronRouteContext, { search }) => search,
      loader: (context: CronRouteContext, { deps, cause, signal, shouldRun }) => {
        const client = context.gateway.snapshot.client;
        const scopeId = context.agentSelection.state.scopeId;

        const checkReadEligibility = () => {
          const snapshot = context.gateway.snapshot;
          return (
            shouldRun() &&
            !signal.aborted &&
            snapshot.client === client &&
            isGatewayAvailable(snapshot) &&
            hasOperatorReadAccess(snapshot.hello?.auth ?? null) &&
            context.agentSelection.state.scopeId === scopeId &&
            globalThis.document?.visibilityState !== "hidden"
          );
        };

        if (
          cause === "navigation" &&
          !deps &&
          client &&
          usesCronInventoryEvents(client) &&
          checkReadEligibility()
        ) {
          const queryParams = buildCronJobsListParams(
            { ...DEFAULT_CRON_JOBS_FILTERS, cronAgentId: scopeId },
            { tableFilters: true },
          );
          void readCronInventory(client, queryParams, { signal, canRead: checkReadEligibility }).catch(
            () => {},
          );
        }

        return deps;
      },
      component: () => import("../orchestration/AutomationPageComponent.tsx"),
    });
  }
}

export const page = AutomationRouteEngine.createDefinition();
