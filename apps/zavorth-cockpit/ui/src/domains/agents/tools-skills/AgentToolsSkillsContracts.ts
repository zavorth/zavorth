import type { GatewayBrowserClient } from "../../../api/gateway.ts";
import type { SkillStatusReport, ToolsCatalogResult, ToolsEffectiveResult } from "../../../api/types.ts";

export type AgentSkillsReadRecord = {
  agentId: string;
  result: Promise<SkillStatusReport | undefined>;
};

export type AgentSkillsState = {
  client: GatewayBrowserClient | null;
  connected: boolean;
  requestGeneration: number;
  agentSkillsRead: AgentSkillsReadRecord | null;
  agentSkillsReport: SkillStatusReport | null;
  agentSkillsAgentId: string | null;
};

export type ToolAccessDiagnosticsData = NonNullable<ToolsEffectiveResult["toolAccess"]>;
export type ToolAccessEntryData = ToolAccessDiagnosticsData["tools"][number];

export type EffectivePreviewFactSet = {
  active: Map<string, ToolsEffectiveResult["groups"][number]["tools"][number]>;
  available: Map<string, ToolsEffectiveResult["groups"][number]["tools"][number]>;
  diagnostics: Map<string, ToolAccessEntryData>;
};

export type EffectivePreviewState = {
  status: "otherAgent" | "previewLoading" | "previewUnavailable" | "previewNotLoaded" | null;
  empty: "switchAgent" | "loadingPreview" | "previewError" | "previewNotLoaded" | null;
  result: ToolsEffectiveResult | null;
  facts?: EffectivePreviewFactSet;
};

export type AgentToolReadOptions = {
  canRead: () => boolean;
  scope: () => {
    client: GatewayBrowserClient | null;
    connected: boolean;
    requestGeneration: number;
  };
  isCurrent: (client: GatewayBrowserClient, generation: number, agentId: string) => boolean;
};

export type CatalogRequestState = {
  client: GatewayBrowserClient;
  generation: number;
  agentId: string;
};

export type EffectiveRequestState = CatalogRequestState & {
  sessionKey: string;
  key: string;
};
