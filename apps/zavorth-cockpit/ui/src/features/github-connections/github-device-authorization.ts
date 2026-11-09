import * as SovereignGitHubAuthCoordinator from "../../domains/integrations/github/auth/GitHubDeviceAuthorizationCoordinator.ts";
import type * as SovereignGitHubTypes from "../../domains/integrations/github/contracts/GitHubIntegrationsContract.ts";

export const createGitHubDeviceAuthorization = (coordinatorDeps: SovereignGitHubTypes.AuthorizationDependencies) =>
  SovereignGitHubAuthCoordinator.createGitHubDeviceAuthorization(coordinatorDeps);
