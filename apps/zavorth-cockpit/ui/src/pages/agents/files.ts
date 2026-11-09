import type * as _Contracts from "../../domains/agents/files/AgentFilesContracts.ts";
import * as _Service from "../../domains/agents/files/AgentFilesService.ts";

export type AgentFileVersion = _Contracts.AgentFileVersion;
export type AgentFileOutcome = _Contracts.AgentFileOutcome;
export type AgentFileEditor = _Contracts.AgentFileEditor;
export type AgentFilesState = _Contracts.AgentFilesState;
export type AgentFilesViewState = _Contracts.AgentFilesViewState;
export type RetainedAgentFileDrafts = _Contracts.RetainedAgentFileDrafts;

export const hasAgentFileContent = _Service.hasAgentFileContent;
export const isAgentFileDirty = _Service.isAgentFileDirty;
export const retainAgentFileDrafts = _Service.retainAgentFileDrafts;
export const requestAgentFile = _Service.requestAgentFile;
export const createAgentFilePanel = _Service.createAgentFilePanel;
