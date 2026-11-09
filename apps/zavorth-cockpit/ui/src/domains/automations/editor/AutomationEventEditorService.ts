import type { ApplicationContext } from "../../../app/context.ts";
import { summarizeMcpServers } from "../../../lib/config/mcp-servers.ts";
import { validateCronForm } from "../../../lib/cron/form.ts";
import type { CronState } from "../../../lib/cron/types.ts";
import type { GatewayConnectionScope } from "../../../lib/gateway-connection-lifecycle.ts";
import { canCallGatewayMethod } from "../../../lib/gateway-methods.ts";
import type { AutomationEventSourceView } from "../contracts/AutomationContracts.ts";
import { AutomationEventSourceManager } from "../event-source/AutomationEventSourceService.ts";

export type CronEventEditorDependencies = {
  currentCronState: () => CronState;
  context: () => ApplicationContext;
  canManage: () => boolean;
  isConnected: () => boolean;
  captureConnection: () => GatewayConnectionScope | null;
  isCurrentConnection: (scope: GatewayConnectionScope) => boolean;
  notify: () => void;
};

export class AutomationEventEditorCoordinator {
  public static createEventEditor(deps: CronEventEditorDependencies) {
    const source = AutomationEventSourceManager.create(() => deps.notify());
    let activeScopeKey = "";

    const reset = () => {
      source.reset();
      activeScopeKey = "";
    };

    const isDiscoveryAvailable = () => {
      const snapshot = deps.context().gateway.snapshot;
      return (
        canCallGatewayMethod(snapshot, "mcp.events.list", "operator.admin") &&
        canCallGatewayMethod(snapshot, "mcp-events.status", "operator.admin")
      );
    };

    const sync = (force = false) => {
      const cron = deps.currentCronState();
      const form = cron.cronForm;
      const connection = deps.captureConnection();
      const isActive =
        (cron.cronCreateOpen || cron.cronEditingJob) &&
        form.scheduleKind === "event" &&
        form.eventSource === "mcp-events";

      if (!isActive || !deps.isConnected() || !connection || !isDiscoveryAvailable()) {
        if (force || activeScopeKey) {
          reset();
        }
        return;
      }

      const agentId = form.agentId.trim() || deps.context().agentSelection.state.selectedId || "main";
      const serverName = form.eventServer;
      const editingJob = cron.cronEditingJob;
      const sourceIdentity = editingJob?.state.sourceIdentity;
      const jobRevision = editingJob?.configRevision;
      const isJobEnabled = editingJob?.enabled;

      const currentKey = JSON.stringify([
        agentId,
        serverName,
        editingJob?.id,
        jobRevision,
        sourceIdentity,
        isJobEnabled,
      ]);

      if (!force && currentKey === activeScopeKey) {
        return;
      }
      activeScopeKey = currentKey;

      if (deps.canManage()) {
        void deps.context().runtimeConfig.ensureLoaded();
      }

      void source.load({
        client: connection.client,
        agentId,
        serverName,
        jobId: editingJob?.id,
        sourceIdentity,
        isCurrent: () =>
          (cron.cronForm.agentId.trim() ||
            deps.context().agentSelection.state.selectedId ||
            "main") === agentId &&
          cron.cronEditingJob?.id === editingJob?.id &&
          cron.cronEditingJob?.configRevision === jobRevision &&
          cron.cronEditingJob?.enabled === isJobEnabled &&
          cron.cronEditingJob?.state.sourceIdentity === sourceIdentity &&
          cron.cronForm.eventServer === serverName &&
          cron.cronForm.scheduleKind === "event" &&
          cron.cronForm.eventSource === "mcp-events" &&
          (cron.cronCreateOpen || Boolean(cron.cronEditingJob)) &&
          deps.isConnected() &&
          deps.currentCronState() === cron &&
          activeScopeKey === currentKey &&
          deps.isCurrentConnection(connection) &&
          isDiscoveryAvailable(),
      });
    };

    return {
      reset,
      sync,
      get view(): AutomationEventSourceView {
        const cron = deps.currentCronState();
        const canDiscover = isDiscoveryAvailable();
        const isActive =
          Boolean(cron.cronCreateOpen || cron.cronEditingJob) &&
          cron.cronForm.scheduleKind === "event" &&
          cron.cronForm.eventSource === "mcp-events" &&
          deps.isConnected() &&
          canDiscover;

        return {
          available: canDiscover,
          servers: isActive
            ? (
                summarizeMcpServers(
                  deps.context().runtimeConfig.state.configSnapshot?.config ?? null,
                ) ?? []
              )
                .filter((srv) => srv.enabled)
                .map((srv) => srv.name)
            : [],
          loading: source.loading,
          error: source.error,
          events: source.events,
          subscriptions: source.subscriptions,
          statusError: source.statusError,
          onRefresh: () => {
            deps.currentCronState().cronFieldErrors = validateCronForm(
              deps.currentCronState().cronForm,
            );
            sync(true);
          },
        };
      },
    };
  }
}

export const createCronEventEditor = AutomationEventEditorCoordinator.createEventEditor;
