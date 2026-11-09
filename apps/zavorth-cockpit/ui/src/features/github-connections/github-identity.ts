import * as SovereignGitHubIdentityDomain from "../../domains/integrations/github/identity/GitHubIdentityManager.ts";
import type * as SovereignGitHubTypes from "../../domains/integrations/github/contracts/GitHubIntegrationsContract.ts";

export const createGitHubIdentity = (identityDependencies: SovereignGitHubTypes.GitHubIdentityDependencies = {}) =>
  SovereignGitHubIdentityDomain.createGitHubIdentity(identityDependencies);
