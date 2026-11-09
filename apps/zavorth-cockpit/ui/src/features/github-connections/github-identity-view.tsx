import * as SovereignGitHubViewComponents from "../../domains/integrations/github/ui/GitHubIdentityViewComponent.tsx";

export const GitHubUnloadedStatus = (viewProps: Parameters<typeof SovereignGitHubViewComponents.GitHubUnloadedStatus>[0]) =>
  SovereignGitHubViewComponents.GitHubUnloadedStatus(viewProps);

export const GitHubHealth = (viewProps: Parameters<typeof SovereignGitHubViewComponents.GitHubHealth>[0]) =>
  SovereignGitHubViewComponents.GitHubHealth(viewProps);

export const GitHubDetails = (viewProps: Parameters<typeof SovereignGitHubViewComponents.GitHubDetails>[0]) =>
  SovereignGitHubViewComponents.GitHubDetails(viewProps);

export const GitHubConnectionError = (viewProps: Parameters<typeof SovereignGitHubViewComponents.GitHubConnectionError>[0]) =>
  SovereignGitHubViewComponents.GitHubConnectionError(viewProps);

export const GitHubConnectionSetup = (viewProps: Parameters<typeof SovereignGitHubViewComponents.GitHubConnectionSetup>[0]) =>
  SovereignGitHubViewComponents.GitHubConnectionSetup(viewProps);

export const GitHubIdentity = (viewProps: Parameters<typeof SovereignGitHubViewComponents.GitHubIdentity>[0]) =>
  SovereignGitHubViewComponents.GitHubIdentity(viewProps);
