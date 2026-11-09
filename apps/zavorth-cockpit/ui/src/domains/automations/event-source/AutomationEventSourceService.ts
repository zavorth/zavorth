import {
  isJsonSchemaValueValid,
  type JsonSchemaValue,
} from "@zavorth/normalization-core/json-schema";
import type { GatewayBrowserClient } from "../../../api/gateway.ts";
import { t } from "../../../i18n/index.ts";
import type { CronFieldErrors, CronFormState } from "../../../lib/cron/types.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import type {
  AutomationEventDefinition,
  AutomationEventSubscription,
  AutomationEventSourceView,
} from "../contracts/AutomationContracts.ts";

export type McpEventDefinition = AutomationEventDefinition;
export type McpEventSubscription = AutomationEventSubscription;
export type CronEventSourceView = AutomationEventSourceView;

type EventSourceScope = {
  client: GatewayBrowserClient;
  agentId: string;
  serverName: string;
  jobId?: string;
  sourceIdentity?: string;
  isCurrent: () => boolean;
};

export class AutomationEventSourceManager {
  public static create(notify: () => void) {
    const state: Pick<
      AutomationEventSourceView,
      "loading" | "error" | "events" | "subscriptions" | "statusError"
    > = {
      loading: false,
      error: null,
      events: [],
      subscriptions: [],
      statusError: null,
    };
    let sequence = 0;

    const reset = () => {
      sequence += 1;
      state.loading = false;
      state.error = null;
      state.events = [];
      state.subscriptions = [];
      state.statusError = null;
    };

    const load = async (scope: EventSourceScope) => {
      reset();
      const currentRequestId = sequence;
      const isStillCurrent = () => sequence === currentRequestId && scope.isCurrent();

      state.loading = true;
      notify();

      const fetchCatalog = async () => {
        if (!scope.serverName) {
          return;
        }
        let currentCursor: string | undefined;
        const recordedCursors = new Set<string>();
        const collectedEvents: AutomationEventDefinition[] = [];

        do {
          const response = await scope.client.request<{
            serverName: string;
            events: AutomationEventDefinition[];
            nextCursor?: string;
          }>("mcp.events.list", {
            agentId: scope.agentId,
            serverName: scope.serverName,
            ...(currentCursor ? { cursor: currentCursor } : {}),
          });

          if (!isStillCurrent()) {
            return;
          }
          if (response.serverName !== scope.serverName) {
            throw new Error(t("cron.events.catalogMismatch"));
          }
          if (recordedCursors.size >= 100 || collectedEvents.length + response.events.length > 10_000) {
            throw new Error(t("cron.events.catalogLimit"));
          }

          collectedEvents.push(...response.events);
          currentCursor = response.nextCursor;

          if (currentCursor && recordedCursors.has(currentCursor)) {
            throw new Error(t("cron.events.catalogCursor"));
          }
          if (currentCursor) {
            recordedCursors.add(currentCursor);
          }
        } while (currentCursor);

        state.events = collectedEvents;
      };

      const executeCatalogRead = async () => {
        try {
          await fetchCatalog();
        } catch (err) {
          if (isStillCurrent()) {
            state.error = formatUiError(err);
          }
        }
      };

      const fetchDiagnostics = async () => {
        if (!scope.jobId) {
          return;
        }
        try {
          const response = await scope.client.request<{ subscriptions: AutomationEventSubscription[] }>(
            "mcp-events.status",
            {},
          );
          if (isStillCurrent()) {
            state.subscriptions = response.subscriptions.filter(
              (sub) => sub.jobId === scope.jobId && sub.sourceIdentity === scope.sourceIdentity,
            );
          }
        } catch (err) {
          if (isStillCurrent()) {
            state.statusError = formatUiError(err);
          }
        }
      };

      try {
        await Promise.all([executeCatalogRead(), fetchDiagnostics()]);
      } finally {
        if (isStillCurrent()) {
          state.loading = false;
          notify();
        }
      }
    };

    return Object.assign(state, { reset, load });
  }

  public static resolvePatch(
    current: CronFormState,
    patch: Partial<CronFormState>,
  ): Partial<CronFormState> {
    if (patch.eventServer !== undefined && patch.eventServer !== current.eventServer) {
      return { ...patch, eventName: "", eventArguments: "{}" };
    }
    if (patch.eventName !== undefined && patch.eventName !== current.eventName) {
      return { ...patch, eventArguments: "{}" };
    }
    return patch;
  }

  public static validateSelection(
    form: CronFormState,
    view: Pick<AutomationEventSourceView, "available" | "loading" | "events" | "error">,
  ): CronFieldErrors {
    if (form.scheduleKind !== "event" || form.eventSource !== "mcp-events") {
      return {};
    }
    if (!view.available) {
      return { eventName: "cron.events.unavailable" };
    }
    if (view.loading) {
      return { eventName: "cron.events.loading" };
    }
    if (view.error) {
      return { eventName: "cron.events.discoveryFailed" };
    }

    const definition = view.events.find((evt) => evt.name === form.eventName);
    if (!definition) {
      return { eventName: "cron.events.eventNameRequired" };
    }

    try {
      const parsedArgs = JSON.parse(form.eventArguments);
      if (!isJsonSchemaValueValid(definition.inputSchema, parsedArgs)) {
        return { eventArguments: "cron.events.eventArgumentsSchema" };
      }
    } catch {
      return { eventArguments: "cron.events.eventArgumentsInvalid" };
    }

    return {};
  }
}

export const createCronEventSource = AutomationEventSourceManager.create;
export const resolveCronEventPatch = AutomationEventSourceManager.resolvePatch;
export const validateCronEventSelection = AutomationEventSourceManager.validateSelection;
