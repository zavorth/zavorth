import { resolveSafeTimeoutDelayMs } from "@zavorth/gateway-client/browser";
import type {
  AuthorizationDependencies,
  AuthorizationOperation,
  AuthorizationPollResult,
  GitHubAuthorizationState,
  RequestOwner,
  ToolsGitHubAuthorizeStartResult,
} from "../contracts/GitHubIntegrationsContract.ts";
import {
  cancelAuthorizationRequest,
  githubAuthorizationMethod,
} from "../helpers/GitHubIdentityHelpers.ts";
import { formatUiError } from "../../../../lib/format-error.ts";

export function createGitHubDeviceAuthorization(deps: AuthorizationDependencies) {
  let authorizationState: GitHubAuthorizationState = { phase: "idle" };
  let currentActiveOperation: AuthorizationOperation | null = null;

  function isCurrent(candidateOp: AuthorizationOperation): boolean {
    return currentActiveOperation === candidateOp && deps.isCurrent(candidateOp.owner);
  }

  function retire(notifyServer: boolean): void {
    const opSnapshot = currentActiveOperation;
    currentActiveOperation = null;
    authorizationState = { phase: "idle" };

    if (!opSnapshot) {
      return;
    }
    if (opSnapshot.timer !== undefined) {
      clearTimeout(opSnapshot.timer);
    }
    opSnapshot.controller.abort();
    if (notifyServer) {
      cancelAuthorizationRequest(opSnapshot);
    }
  }

  function restore(targetOwner: RequestOwner, pendingStart: ToolsGitHubAuthorizeStartResult): void {
    if (currentActiveOperation !== null || !deps.isCurrent(targetOwner)) {
      return;
    }
    const restoredOp: AuthorizationOperation = {
      owner: targetOwner,
      controller: new AbortController(),
      start: pendingStart,
      displayExpiresAtMs: Date.now() + pendingStart.expiresInMs,
    };
    currentActiveOperation = restoredOp;
    present(restoredOp, "code");
    schedule(restoredOp, pendingStart.pollAfterMs);
  }

  function present(
    activeOp: AuthorizationOperation,
    displayPhase: "code" | "pending" | "network_error" | "cancelling" | "finishing" | "cancel_error",
    isSlowedDown?: boolean,
  ): void {
    if (!activeOp.start) {
      return;
    }
    authorizationState = {
      ...activeOp.start,
      displayExpiresAtMs: activeOp.displayExpiresAtMs ?? Date.now(),
      phase: displayPhase,
      ...(activeOp.cancelError ? { message: activeOp.cancelError } : {}),
      ...(isSlowedDown ? { slowedDown: true } : {}),
    };
    deps.publish();
  }

  async function start(targetOwner: RequestOwner): Promise<void> {
    const newlyCreatedOp: AuthorizationOperation = {
      owner: targetOwner,
      controller: new AbortController(),
    };
    currentActiveOperation = newlyCreatedOp;
    authorizationState = { phase: "starting" };
    deps.publish();

    try {
      const targetEntity = targetOwner.target;
      const startResult = await targetOwner.client.request<ToolsGitHubAuthorizeStartResult>(
        githubAuthorizationMethod(targetOwner, "start"),
        targetEntity.kind === "personal"
          ? {}
          : { scope: targetEntity.scope, agentId: targetEntity.agentId },
        { signal: newlyCreatedOp.controller.signal },
      );

      newlyCreatedOp.start = startResult;
      newlyCreatedOp.displayExpiresAtMs = Date.now() + startResult.expiresInMs;

      if (!isCurrent(newlyCreatedOp)) {
        cancelAuthorizationRequest(newlyCreatedOp);
        return;
      }
      if (newlyCreatedOp.cancelRequested) {
        await finishCancellation(newlyCreatedOp);
        return;
      }

      present(newlyCreatedOp, "code");
      schedule(newlyCreatedOp, startResult.pollAfterMs);
    } catch (startError) {
      if (!isCurrent(newlyCreatedOp)) {
        return;
      }
      currentActiveOperation = null;
      authorizationState = { phase: "failed", message: formatUiError(startError) };
      deps.publish();
    }
  }

  async function cancel(): Promise<void> {
    const opToCancel = currentActiveOperation;
    if (!opToCancel || opToCancel.cancelRequested || opToCancel.cancelInFlight) {
      return;
    }
    opToCancel.cancelRequested = true;
    opToCancel.cancelError = undefined;

    if (opToCancel.start) {
      present(opToCancel, "cancelling");
    } else {
      authorizationState = { phase: "cancelling" };
      deps.publish();
    }

    if (opToCancel.start?.requestId) {
      await finishCancellation(opToCancel);
    }
  }

  async function finishCancellation(activeOp: AuthorizationOperation): Promise<void> {
    if (!activeOp.start?.requestId || activeOp.cancelInFlight || !isCurrent(activeOp)) {
      return;
    }
    activeOp.cancelInFlight = true;

    try {
      const cancelOutcome = await activeOp.owner.client.request<{ cancelled: boolean }>(
        githubAuthorizationMethod(activeOp.owner, "cancel"),
        { requestId: activeOp.start.requestId },
      );

      if (!isCurrent(activeOp)) {
        return;
      }
      if (cancelOutcome.cancelled) {
        retire(false);
        deps.finish(activeOp.owner, false);
        deps.publish();
        return;
      }

      activeOp.cancelTooLate = true;
      present(activeOp, "finishing");
    } catch (cancelError) {
      if (!isCurrent(activeOp)) {
        return;
      }
      activeOp.cancelRequested = false;
      activeOp.cancelError = formatUiError(cancelError);
      present(activeOp, "cancel_error");
    } finally {
      activeOp.cancelInFlight = false;
    }

    if (activeOp.timer === undefined && !activeOp.pollInFlight) {
      schedule(activeOp, activeOp.start!.pollAfterMs);
    }
  }

  function schedule(activeOp: AuthorizationOperation, delayIntervalMs: number): void {
    if (!isCurrent(activeOp) || !activeOp.start) {
      return;
    }
    if (activeOp.timer !== undefined) {
      clearTimeout(activeOp.timer);
    }
    activeOp.timer = setTimeout(
      () => {
        activeOp.timer = undefined;
        if (isCurrent(activeOp)) {
          void poll(activeOp);
        }
      },
      resolveSafeTimeoutDelayMs(delayIntervalMs, { minMs: 0 }),
    );
  }

  async function requestPoll(activeOp: AuthorizationOperation): Promise<{
    result: AuthorizationPollResult;
    refreshError: string | null;
  }> {
    const performRpcPoll = () =>
      activeOp.owner.client.request<AuthorizationPollResult>(
        githubAuthorizationMethod(activeOp.owner, "poll"),
        { requestId: activeOp.start?.requestId },
        { signal: activeOp.controller.signal },
      );

    if (activeOp.owner.target.kind === "personal") {
      return { result: await performRpcPoll(), refreshError: null };
    }
    if (!deps.runExternalMutation) {
      throw new Error("Shared GitHub configuration is unavailable.");
    }

    const mutationExecution = await deps.runExternalMutation(
      (activeClient) => {
        if (activeClient !== activeOp.owner.client) {
          throw new Error("Connection changed before GitHub authorization was checked.");
        }
        return performRpcPoll();
      },
      {
        canDispatch: () => isCurrent(activeOp),
        dispatchError: "Access changed before GitHub authorization was checked.",
        shouldRefresh: (pollOutcome) => (pollOutcome as any).status === "success",
      },
    );

    if (!mutationExecution.ok) {
      throw new Error(mutationExecution.error);
    }

    return {
      result: mutationExecution.value as AuthorizationPollResult,
      refreshError: mutationExecution.refresh.ok ? null : mutationExecution.refresh.error,
    };
  }

  async function poll(activeOp: AuthorizationOperation): Promise<void> {
    if (!activeOp.start?.requestId || !isCurrent(activeOp)) {
      return;
    }

    present(
      activeOp,
      activeOp.cancelTooLate
        ? "finishing"
        : activeOp.cancelError
          ? "cancel_error"
          : "pending",
    );
    activeOp.pollInFlight = true;
    deps.begin(activeOp.owner);
    let operationSucceeded = false;

    try {
      const { result: pollResponse, refreshError } = await requestPoll(activeOp);
      if (!isCurrent(activeOp)) {
        return;
      }

      if (
        pollResponse.status === "pending" ||
        pollResponse.status === "slow_down" ||
        pollResponse.status === "network_error"
      ) {
        const nextPhase = activeOp.cancelTooLate
          ? "finishing"
          : activeOp.cancelError
            ? "cancel_error"
            : pollResponse.status === "network_error"
              ? "network_error"
              : "pending";

        present(activeOp, nextPhase, pollResponse.status === "slow_down");
        schedule(activeOp, pollResponse.retryAfterMs);
        return;
      }

      if (pollResponse.status === "success") {
        deps.applySuccess(activeOp.owner, pollResponse as any, refreshError);
        deps.authorizationSucceeded?.();
        authorizationState = { phase: "idle" };
        operationSucceeded = true;
      } else {
        authorizationState = { phase: pollResponse.status };
      }
      currentActiveOperation = null;
    } catch (pollException) {
      if (isCurrent(activeOp)) {
        currentActiveOperation = null;
        authorizationState = { phase: "failed", message: formatUiError(pollException) };
      }
    } finally {
      activeOp.pollInFlight = false;
      deps.finish(activeOp.owner, operationSucceeded);
    }
  }

  return {
    state: () => authorizationState,
    active: () => currentActiveOperation !== null,
    retire,
    restore,
    start,
    cancel,
  };
}
