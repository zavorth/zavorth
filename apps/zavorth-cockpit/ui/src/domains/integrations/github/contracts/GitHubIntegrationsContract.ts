import type { GitHubIdentityFacts } from "../../../../../../packages/gateway-protocol/src/schema/agents-models-skills.ts";
import type {
  PersonalGitHubStatus,
  UsersGitHubStatusResult,
  UsersGitHubStatusResult as GatewayUsersGitHubStatusResult,
} from "../../../../../../packages/gateway-protocol/src/schema/users.ts";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import type {
  ToolsGitHubAuthorizePollResult,
  ToolsGitHubAuthorizeStartResult,
  ToolsGitHubStatusResult,
} from "../../../../api/types.ts";
import type { RuntimeConfigCapability } from "../../../../lib/config/runtime-config-capability.ts";

export type {
  GitHubIdentityFacts,
  PersonalGitHubStatus,
  UsersGitHubStatusResult,
  GatewayUsersGitHubStatusResult,
  ToolsGitHubAuthorizePollResult,
  ToolsGitHubAuthorizeStartResult,
  ToolsGitHubStatusResult,
};

export type GitHubSharedScope = "system" | "agent";
export type GitHubIdentityScope = "personal" | GitHubSharedScope;
export type GitHubIdentityDraft = { token: string; name: string; email: string };

export type GitHubConnectionOwner =
  | { kind: "personal"; profileId: string }
  | { kind: "shared"; scope: GitHubSharedScope; agentId: string };

export type GitHubConnectionTarget =
  | Extract<GitHubConnectionOwner, { kind: "personal" }>
  | (Extract<GitHubConnectionOwner, { kind: "shared" }> & {
      config: Record<string, unknown> | null;
      profileId: string | null;
    });

export type RequestOwner = {
  client: GatewayBrowserClient;
  target: GitHubConnectionOwner;
  clientRevision: number;
  requestRevision: number;
};

export type SharedRequestOwner = RequestOwner & {
  target: Extract<GitHubConnectionOwner, { kind: "shared" }>;
};

export type GitHubAuthorizationState =
  | { phase: "idle" }
  | { phase: "starting" | "cancelling" }
  | (ToolsGitHubAuthorizeStartResult & {
      phase: "code" | "pending" | "network_error" | "cancelling" | "finishing" | "cancel_error";
      displayExpiresAtMs: number;
      slowedDown?: boolean;
      message?: string;
    })
  | {
      phase: "access_denied" | "expired" | "incorrect_device_code" | "failed";
      message?: string;
    };

export type AuthorizationOperation = {
  owner: RequestOwner;
  controller: AbortController;
  start?: ToolsGitHubAuthorizeStartResult;
  displayExpiresAtMs?: number;
  timer?: ReturnType<typeof setTimeout>;
  cancelRequested?: boolean;
  cancelInFlight?: boolean;
  pollInFlight?: boolean;
  cancelTooLate?: boolean;
  cancelError?: string;
};

export type GitHubIdentityDependencies = {
  authorizationSucceeded?: () => void;
  runExternalMutation?: RuntimeConfigCapability["runExternalMutation"];
};

export type AuthorizationPollResult =
  | ToolsGitHubAuthorizePollResult
  | { status: "success"; personal: PersonalGitHubStatus }
  | { status: "pending" | "slow_down" | "network_error"; retryAfterMs: number }
  | { status: "access_denied" | "expired" | "incorrect_device_code" | "failed" };

export type AuthorizationDependencies = GitHubIdentityDependencies & {
  publish: () => void;
  isCurrent: (owner: RequestOwner) => boolean;
  begin: (owner: RequestOwner) => void;
  finish: (owner: RequestOwner, succeeded: boolean) => void;
  applySuccess: (
    owner: RequestOwner,
    result: Extract<AuthorizationPollResult, { status: "success" }>,
    refreshError: string | null,
  ) => void;
};
