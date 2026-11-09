import * as SovereignGitHubTestSupport from "../../domains/integrations/github/testing/GitHubIdentityTestSupport.ts";

export type TestGitHubIdentity = SovereignGitHubTestSupport.TestGitHubIdentity;

export const createGitHubIdentityForTest = (
  supportDeps: Parameters<typeof SovereignGitHubTestSupport.createGitHubIdentityForTest>[0] = {},
) => SovereignGitHubTestSupport.createGitHubIdentityForTest(supportDeps);

export const githubIdentityViewFixture = (
  overridesState: Parameters<typeof SovereignGitHubTestSupport.githubIdentityViewFixture>[0] = {},
) => SovereignGitHubTestSupport.githubIdentityViewFixture(overridesState);
