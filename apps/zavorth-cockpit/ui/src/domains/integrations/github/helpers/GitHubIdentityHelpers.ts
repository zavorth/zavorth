import { isRecord } from "@zavorth/normalization-core/record-coerce";
import type {
  AuthorizationOperation,
  GitHubConnectionTarget,
  GitHubIdentityDraft,
  RequestOwner,
} from "../contracts/GitHubIntegrationsContract.ts";

export function readGitHubIdentityDraft(candidateRecord: unknown): GitHubIdentityDraft {
  const parsedRecord = isRecord(candidateRecord) ? candidateRecord : undefined;
  const parsedGitAuthor = isRecord(parsedRecord?.gitAuthor) ? parsedRecord.gitAuthor : undefined;

  return {
    token: "",
    name: typeof parsedGitAuthor?.name === "string" ? parsedGitAuthor.name : "",
    email: typeof parsedGitAuthor?.email === "string" ? parsedGitAuthor.email : "",
  };
}

export function githubConnectionOwnerKey(connectionTarget: GitHubConnectionTarget | null): string {
  return JSON.stringify(
    connectionTarget?.kind === "shared"
      ? {
          kind: connectionTarget.kind,
          agentId: connectionTarget.agentId,
          profileId: connectionTarget.profileId,
        }
      : connectionTarget,
  );
}

export function githubAuthorizationMethod(
  requestOwner: RequestOwner,
  actionType: "start" | "poll" | "cancel",
): string {
  const methodPrefix = requestOwner.target.kind === "personal" ? "users" : "tools";
  return `${methodPrefix}.github.authorize.${actionType}`;
}

export function cancelAuthorizationRequest(activeOperation: AuthorizationOperation): void {
  if (!activeOperation.start?.requestId) {
    return;
  }
  const targetCancelMethod = githubAuthorizationMethod(activeOperation.owner, "cancel");
  void activeOperation.owner.client
    .request(targetCancelMethod, {
      requestId: activeOperation.start.requestId,
    })
    .catch(() => undefined);
}
