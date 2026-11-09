import {
  action,
  affects,
  createMemo,
  createOptimistic,
  createOptimisticStore,
  refresh,
} from "solid-js";
import { formatUiError } from "../../../lib/format-error.ts";
import { t } from "../../../lib/reactive/i18n.ts";
import type { ModelAccountsState } from "./ModelAccountsStateModel.ts";

export interface SovereignAccountLinkAssociation {
  readonly provider: string;
  readonly authProfileId: string;
}

export type SovereignExpectedLinkMutation =
  | { readonly kind: "select"; readonly link: SovereignAccountLinkAssociation }
  | { readonly kind: "unlink"; readonly provider: string };

export function createModelAccountsActions(readState: () => ModelAccountsState) {
  const targetScope = createMemo(
    () => {
      const activeState = readState();
      return { target: activeState.target, connected: activeState.connected, hello: activeState.hello };
    },
    {
      equals: (prev, next) =>
        prev.target === next.target &&
        prev.connected === next.connected &&
        prev.hello === next.hello,
    },
  );

  const presentationModel = createMemo(() => {
    const currentScope = targetScope();
    const liveLinks = createMemo(() => readState().links);
    const [links, setLinks] = createOptimisticStore<SovereignAccountLinkAssociation[]>(
      () => liveLinks().map(({ provider, authProfileId }) => ({ provider, authProfileId })),
      [],
      { key: "provider" },
    );
    const activeConnectFlow = createMemo(() => readState().connectFlow);
    const [saving, setSaving] = createOptimistic(false);

    return { ...currentScope, links, setLinks, flow: activeConnectFlow, saving, setSaving };
  });

  const present = action(function* (
    viewProjection: ReturnType<typeof presentationModel>,
    pendingRpc: Promise<unknown>,
    retiredLifecycle: Promise<void>,
    executionGeneration: number,
    expectedLink?: SovereignExpectedLinkMutation,
  ) {
    const isExecutionCurrent = () => {
      const currentState = readState();
      return (
        currentState.target === viewProjection.target &&
        currentState.connected === viewProjection.connected &&
        currentState.hello === viewProjection.hello &&
        currentState.generation === executionGeneration &&
        currentState.actionRetired === retiredLifecycle
      );
    };

    try {
      if (isExecutionCurrent()) {
        viewProjection.setSaving(true);
        if (expectedLink) {
          viewProjection.setLinks((mutableLinks) => {
            const targetProvider =
              expectedLink.kind === "select" ? expectedLink.link.provider : expectedLink.provider;
            const existingIndex = mutableLinks.findIndex((entry) => entry.provider === targetProvider);
            const existingLink = mutableLinks[existingIndex];

            if (expectedLink.kind === "unlink") {
              if (existingIndex !== -1) {
                mutableLinks.splice(existingIndex, 1);
              }
            } else if (!existingLink) {
              mutableLinks.push(expectedLink.link);
            } else {
              existingLink.authProfileId = expectedLink.link.authProfileId;
            }
          });
        }
        affects(viewProjection.links);
        affects(viewProjection.flow);
      }

      yield Promise.race([pendingRpc, retiredLifecycle]);

      if (isExecutionCurrent()) {
        yield Promise.all([refresh(viewProjection.links), refresh(viewProjection.flow)]);
      }
    } catch (failure) {
      if (isExecutionCurrent()) {
        const errorState = readState();
        errorState.error = [t("profilePage.modelAccounts.actionFailed"), formatUiError(failure)]
          .filter(Boolean)
          .join(" ");
        errorState.publish();
      }
    }
  });

  async function executeAction(
    actionCommand: (state: ModelAccountsState) => Promise<unknown> | undefined,
    expectedMutation?: SovereignExpectedLinkMutation,
  ) {
    const currentState = readState();
    const activePresentation = presentationModel();
    const previousGeneration = currentState.generation;
    const pendingPromise = actionCommand(currentState);

    if (!pendingPromise || currentState.generation === previousGeneration) {
      return pendingPromise;
    }

    const currentGeneration = currentState.generation;
    const retiredSignal = currentState.actionRetired;

    await Promise.resolve();
    return present(activePresentation, pendingPromise, retiredSignal, currentGeneration, expectedMutation);
  }

  return {
    links: () => presentationModel().links,
    flow: () => presentationModel().flow(),
    saving: () => presentationModel().saving(),
    updateAccount(kind: "link" | "unlink" | "select", authProfileOrProvider: string) {
      const matchedAccount = readState().accounts.find(
        (candidate) => candidate.authProfileId === authProfileOrProvider,
      );
      return executeAction(
        (state) => state.updateAccount(kind, authProfileOrProvider),
        kind === "unlink"
          ? { kind, provider: authProfileOrProvider }
          : kind === "select" && matchedAccount
            ? { kind, link: { provider: matchedAccount.provider, authProfileId: authProfileOrProvider } }
            : undefined,
      );
    },
    startConnect: () => executeAction((state) => state.startConnect()),
    answerStep: (stepId: string, answerPayload: unknown) =>
      executeAction((state) => state.answerStep(stepId, answerPayload)),
    cancel: () => executeAction((state) => state.connectStatus("cancel")),
  };
}

export type ModelAccountsActions = ReturnType<typeof createModelAccountsActions>;
