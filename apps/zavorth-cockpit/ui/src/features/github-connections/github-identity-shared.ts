import * as SovereignGitHubHelpers from "../../domains/integrations/github/helpers/GitHubIdentityHelpers.ts";
import type * as SovereignGitHubContracts from "../../domains/integrations/github/contracts/GitHubIntegrationsContract.ts";

export type GitHubSharedScope = SovereignGitHubContracts.GitHubSharedScope;
export type GitHubIdentityScope = SovereignGitHubContracts.GitHubIdentityScope;
export type GitHubIdentityDraft = SovereignGitHubContracts.GitHubIdentityDraft;
export type GitHubConnectionOwner = SovereignGitHubContracts.GitHubConnectionOwner;
export type GitHubConnectionTarget = SovereignGitHubContracts.GitHubConnectionTarget;
export type RequestOwner = SovereignGitHubContracts.RequestOwner;
export type SharedRequestOwner = SovereignGitHubContracts.SharedRequestOwner;
export type GitHubAuthorizationState = SovereignGitHubContracts.GitHubAuthorizationState;
export type AuthorizationOperation = SovereignGitHubContracts.AuthorizationOperation;
export type GitHubIdentityDependencies = SovereignGitHubContracts.GitHubIdentityDependencies;
export type AuthorizationPollResult = SovereignGitHubContracts.AuthorizationPollResult;
export type AuthorizationDependencies = SovereignGitHubContracts.AuthorizationDependencies;

export const readGitHubIdentityDraft = (recordCandidate: unknown): SovereignGitHubContracts.GitHubIdentityDraft =>
  SovereignGitHubHelpers.readGitHubIdentityDraft(recordCandidate);

export const githubConnectionOwnerKey = (connectionTarget: SovereignGitHubContracts.GitHubConnectionTarget | null): string =>
  SovereignGitHubHelpers.githubConnectionOwnerKey(connectionTarget);

export const githubAuthorizationMethod = (
  targetOwner: SovereignGitHubContracts.RequestOwner,
  actionKind: "start" | "poll" | "cancel",
): string => SovereignGitHubHelpers.githubAuthorizationMethod(targetOwner, actionKind);

export const cancelAuthorizationRequest = (activeOp: SovereignGitHubContracts.AuthorizationOperation): void => { SovereignGitHubHelpers.cancelAuthorizationRequest(activeOp); };
