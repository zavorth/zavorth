import * as SovereignGitHubHarness from "../../domains/integrations/github/testing/GitHubIdentityHarnessTestSupport.ts";

export const authorizationCode = SovereignGitHubHarness.authorizationCode;
export const availableIdentity = SovereignGitHubHarness.availableIdentity;
export const availableStatus = (scopeParam?: "system" | "agent") => SovereignGitHubHarness.availableStatus(scopeParam);
export const sharedTarget = (profileIdParam?: string, configParam?: Record<string, unknown>) =>
  SovereignGitHubHarness.sharedTarget(profileIdParam, configParam);
export const createIdentityFixture = (
  clientParam: Parameters<typeof SovereignGitHubHarness.createIdentityFixture>[0],
  depsParam?: Parameters<typeof SovereignGitHubHarness.createIdentityFixture>[1],
  defaultsParam?: Parameters<typeof SovereignGitHubHarness.createIdentityFixture>[2],
) => SovereignGitHubHarness.createIdentityFixture(clientParam, depsParam, defaultsParam);
export const setupRequest = (
  respondParam: Parameters<typeof SovereignGitHubHarness.setupRequest>[0],
  optionsParam?: Parameters<typeof SovereignGitHubHarness.setupRequest>[1],
) => SovereignGitHubHarness.setupRequest(respondParam, optionsParam);
export const createMutationRunner = (
  clientParam: Parameters<typeof SovereignGitHubHarness.createMutationRunner>[0],
  behaviorParam?: Parameters<typeof SovereignGitHubHarness.createMutationRunner>[1],
) => SovereignGitHubHarness.createMutationRunner(clientParam, behaviorParam);
export const forbidSharedMutation = () => SovereignGitHubHarness.forbidSharedMutation();
