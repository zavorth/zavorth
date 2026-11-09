import type { JsonSchemaValue } from "@zavorth/normalization-core/json-schema";
import type { ConversationListItem } from "@zavorth/gateway-protocol";
import type { CronFieldErrors, CronFormState, CronState } from "../../../lib/cron/types.ts";
import type { CronJob, CronRunLogEntry } from "../../../api/types.ts";

export type AutomationEventDefinition = {
  name: string;
  description?: string;
  delivery?: string[];
  inputSchema: JsonSchemaValue;
  payloadSchema: JsonSchemaValue;
};

export type AutomationEventSubscription = {
  jobId: string;
  sourceIdentity: string;
  serverName: string;
  name: string;
  status: string;
  truncated: boolean;
  lastError?: string;
  nextAttemptAt?: number;
};

export type AutomationEventSourceView = {
  available: boolean;
  servers: string[];
  loading: boolean;
  error: string | null;
  events: AutomationEventDefinition[];
  subscriptions: AutomationEventSubscription[];
  statusError: string | null;
  onRefresh: () => void;
};

export type AutomationDirectoryRoute = {
  mode: string;
  target: string;
  channel: string;
  agentId: string;
};

export type AutomationSuggestion = {
  id: string;
  emoji: string;
  nameKey: string;
  taglineKey: string;
  promptKey: string;
  scheduleKey: string;
  schedule: Partial<CronFormState>;
};

export type AutomationRouteData = {
  jobId: string | null;
  runId: string | null;
  session?: { sessionKey: string; sessionAgentId: string };
};

export type AutomationListTab = "tasks" | "activity";
export type AutomationDetailTab = "settings" | "history";
