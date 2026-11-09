import type { GatewayBrowserClient } from "../../../api/gateway.ts";
import type { AgentsFilesListResult } from "../../../api/types.ts";
import type { AgentCapability } from "../../../lib/agents/index.ts";

export type AgentFileVersion = { hash: string } | { missing: true };

export type AgentFileOutcome =
  | { result: boolean; error?: never }
  | { error: string; result?: never };

export type AgentFileEditor = {
  workspace?: string;
  baseWorkspace?: string;
  content?: string;
  draft?: string;
  baseVersion?: AgentFileVersion;
  version?: AgentFileVersion;
};

export type AgentFilesState = {
  client: GatewayBrowserClient | null;
  connected: boolean;
  requestGeneration: number;
  agents: Pick<AgentCapability, "recordFile" | "files" | "ensureFiles" | "refreshFiles">;
  agentFilesLoading: boolean;
  agentFileRead: Promise<AgentFileOutcome> | null;
  agentFileOutcome: Promise<AgentFileOutcome> | null;
  agentFileEditors: Record<string, AgentFileEditor>;
  agentFileConflict: string | null;
  agentFileSaving: boolean;
  agentFileWriteRevisions: Map<string, number>;
};

export type AgentFilesViewState = Pick<
  AgentFilesState,
  | "agentFilesLoading"
  | "agentFileRead"
  | "agentFileOutcome"
  | "agentFileEditors"
  | "agentFileSaving"
  | "agentFileConflict"
> & {
  agentFilesList: AgentsFilesListResult | null;
  agentFileActive: string | null;
};

export type RetainedAgentFileDrafts = {
  editors: Record<string, Pick<AgentFileEditor, "draft" | "version" | "workspace">>;
  active: string | null;
  conflict: string | null;
};

export type AgentFileOperationDescriptor =
  | { kind: "read"; force?: boolean; resolution?: "draft" | "hash" }
  | { kind: "write"; content: string };

export type AgentFilePreviewScope = readonly [agentId: string, fileName: string, loaded: boolean];
