import * as _ActionsDomain from "../../domains/agents/identity/AgentIdentityActionsService.ts";
import type * as _Contracts from "../../domains/agents/identity/AgentIdentityContracts.ts";

export type AgentIdentityDraft = _Contracts.AgentIdentityDraft;
export type AgentIdentityOutcome = _Contracts.AgentIdentityOutcome;

export const identityDraftStatus = _ActionsDomain.identityDraftStatus;
export const resetIdentityDraft = _ActionsDomain.resetIdentityDraft;
export const setIdentityDraftField = _ActionsDomain.setIdentityDraftField;
export const selectIdentityAvatar = _ActionsDomain.selectIdentityAvatar;
export const setIdentityAvatar = _ActionsDomain.setIdentityAvatar;
export const saveIdentityDraft = _ActionsDomain.saveIdentityDraft;
